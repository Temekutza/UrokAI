from __future__ import annotations

import base64
import json
import os
import subprocess
import time
from pathlib import Path

from ollama import ollama_lines, ollama_phrase, release_loaded_models


def _gpu_used_mib() -> int | None:
    try:
        completed = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except OSError:
        return None
    if completed.returncode != 0 or not completed.stdout.strip():
        return None
    try:
        return int(completed.stdout.strip().splitlines()[0].split()[0])
    except ValueError:
        return None


def _wait_for_gpu() -> None:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        release_loaded_models()
        used = _gpu_used_mib()
        if used is None or used < 6000:
            return
        time.sleep(0.4)
    raise RuntimeError("На видеокарте не хватило памяти для картинки.")


def diffusion_image(prompt: str) -> bytes:
    text = " ".join(prompt.split())[:500]
    if not text:
        raise RuntimeError("Пустой запрос на иллюстрацию")
    script = Path(__file__).resolve().with_name("diffusion_draw.py")
    if not script.is_file():
        raise RuntimeError("Локальная модель для картинок не установлена (stabilityai/sd-turbo).")
    phrase = ollama_phrase(
        "Translate the illustration subject into one short English phrase. No quotes.",
        text,
    )
    subject = " ".join(phrase.split())[:240] or text
    _wait_for_gpu()
    completed = subprocess.run(
        ["/usr/bin/python3", str(script)],
        input=f"{subject}. Colored school textbook illustration, no letters, no numbers, no watermark.".encode(),
        capture_output=True,
        timeout=240,
        check=False,
        env={**os.environ, "LOCAL_IMAGE_MODEL": os.environ.get("LOCAL_IMAGE_MODEL", "stabilityai/sd-turbo")},
    )
    if completed.returncode != 0 or not completed.stdout.startswith(b"\xff\xd8"):
        raise RuntimeError(_diffusion_failure(completed))
    return completed.stdout


def diffusion_images(prompts: list[str]) -> list[bytes]:
    texts = [" ".join(prompt.split())[:500] for prompt in prompts]
    if not any(texts):
        raise RuntimeError("Пустой запрос на иллюстрацию")
    translated = ollama_lines(
        "Translate each illustration subject into one short English phrase. Keep the numbering. No quotes.",
        texts,
    )
    subjects = [
        f"{item}. Colored school textbook illustration, no letters, no numbers, no watermark."
        for item in translated
    ]
    script = Path(__file__).resolve().with_name("diffusion_draw.py")
    if not script.is_file():
        raise RuntimeError("Локальная модель для картинок не установлена (stabilityai/sd-turbo).")
    _wait_for_gpu()
    completed = subprocess.run(
        ["/usr/bin/python3", str(script)],
        input=json.dumps(subjects).encode(),
        capture_output=True,
        timeout=420,
        check=False,
        env={**os.environ, "LOCAL_IMAGE_MODEL": os.environ.get("LOCAL_IMAGE_MODEL", "stabilityai/sd-turbo")},
    )
    if completed.returncode != 0:
        raise RuntimeError(_diffusion_failure(completed))
    try:
        payload = json.loads(completed.stdout)
    except json.JSONDecodeError as error:
        raise RuntimeError("Локальная модель не вернула изображение") from error
    if not isinstance(payload, list) or len(payload) != len(subjects):
        raise RuntimeError("Локальная модель не вернула изображение")
    images: list[bytes] = []
    for item in payload:
        if not isinstance(item, str) or not item.strip():
            images.append(b"")
            continue
        images.append(base64.b64decode(item))
    return images


def _diffusion_failure(completed: subprocess.CompletedProcess[bytes]) -> str:
    detail = completed.stderr.decode("utf-8", errors="replace").lower()
    if "no module named" in detail or "not found" in detail or completed.returncode == 2:
        return "Локальная модель для картинок не установлена (stabilityai/sd-turbo)."
    if "out of memory" in detail:
        return "На видеокарте не хватило памяти для картинки."
    return "Локальная модель не смогла нарисовать картинку."
