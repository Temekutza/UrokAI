from __future__ import annotations

import os
import struct

import httpx

MAX_BYTES = 10 * 1024 * 1024


def pcm_to_wav(payload: bytes, sample_rate: int = 16000) -> bytes:
    if payload[:4] == b"RIFF":
        return payload
    size = len(payload)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        sample_rate,
        sample_rate * 2,
        2,
        16,
        b"data",
        size,
    )
    return header + payload


def transcribe(payload: bytes) -> str:
    if not payload:
        raise ValueError("Пустой аудиофайл")
    if len(payload) > MAX_BYTES:
        raise ValueError("Аудиофайл больше 10 МБ")
    key = os.environ.get("STT_API_KEY", "local").strip()
    if not key:
        raise RuntimeError("Распознавание не настроено")
    base = os.environ.get("STT_BASE_URL", "http://127.0.0.1:9000/v1").rstrip("/")
    model = os.environ.get("STT_MODEL", "gigaam")
    wav = pcm_to_wav(payload)
    try:
        with httpx.Client(timeout=60) as client:
            response = client.post(
                f"{base}/audio/transcriptions",
                headers={"Authorization": f"Bearer {key}"},
                data={"model": model},
                files={"file": ("speech.wav", wav, "audio/wav")},
            )
            response.raise_for_status()
            body = response.json()
    except httpx.HTTPError as error:
        raise RuntimeError("Сервис распознавания не ответил") from error
    text = body.get("text") if isinstance(body, dict) else None
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Не расслышала. Скажите ещё раз или напишите.")
    return text.strip()
