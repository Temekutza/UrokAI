from __future__ import annotations

import os
import socket
from typing import Any
from urllib.parse import urlparse

import httpx

from ollama import ollama_text
from prompt_catalog import prompt as load_prompt
from review_models import ReviewStatus


class VisionError(RuntimeError):
    def __init__(self, status: ReviewStatus, message: str, retryable: bool) -> None:
        super().__init__(message)
        self.status = status
        self.retryable = retryable


def _url(name: str) -> str:
    return os.environ.get(name, "").strip().rstrip("/")


def _key(name: str) -> str:
    return os.environ.get(name, "").strip()


def _tcp_ready(url: str) -> bool:
    parsed = urlparse(url)
    if not parsed.hostname:
        return False
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        with socket.create_connection((parsed.hostname, port), timeout=0.25):
            return True
    except OSError:
        return False


def node_status() -> dict[str, object]:
    vision_url = _url("VISION_BASE_URL")
    vision_configured = bool(vision_url and _key("VISION_API_KEY"))
    vision_ready = vision_configured and _tcp_ready(vision_url)
    fallback_configured = bool(_key("YANDEX_API_KEY"))
    recommend_url = _url("RECOMMEND_BASE_URL")
    recommend_configured = bool(recommend_url and _key("RECOMMEND_API_KEY"))
    return {
        "grade": {
            "gpu": "RTX 4090",
            "where": "local",
            "model": os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest"),
            "ready": True,
        },
        "vision": {
            "gpu": "RTX 5070 Ti",
            "where": "remote",
            "model": "qwen3-vl:8b-instruct-q4_K_M",
            "configured": vision_configured,
            "ready": vision_ready,
            "operational": vision_ready or fallback_configured,
            "fallback": {
                "provider": "yandex-ocr",
                "configured": fallback_configured,
            },
        },
        "recommend": {
            "gpu": "RTX 4070 Ti",
            "where": "remote",
            "models": ["qwen3-embedding:0.6b", "qwen3:4b-instruct-2507-q4_K_M"],
            "embedding_dim": 1024,
            "configured": recommend_configured,
            "ready": recommend_configured and _tcp_ready(recommend_url),
        },
    }


def _remote(base_var: str, key_var: str, path: str, payload: dict[str, Any]) -> dict[str, Any]:
    base = _url(base_var)
    key = _key(key_var)
    if not base or not key:
        raise RuntimeError(f"Не задан адрес узла {base_var}")
    with httpx.Client(timeout=httpx.Timeout(300, connect=5)) as client:
        response = client.post(
            f"{base}{path}",
            json=payload,
            headers={"Authorization": f"Bearer {key}"},
        )
        response.raise_for_status()
        body = response.json()
    if not isinstance(body, dict):
        raise RuntimeError("Узел вернул не объект JSON")
    return body


def grade(prompt: str, context: str | None, criterion: str | None) -> dict[str, object]:
    parts = [prompt]
    if context:
        parts.append(f"Ответ ученика, цитировать дословно: {context}")
    if criterion:
        parts.append(f"Критерий: {criterion}")
    user = "\n\n".join(parts)
    instructions = load_prompt("review.grade-list")
    try:
        content = ollama_text(instructions, user, max_tokens=500)
        provider = "ollama"
        steps: list[str] = ["rtx-4090", os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")]
    except (RuntimeError, httpx.HTTPError, OSError, TimeoutError):
        try:
            from yandex import GRADING_MODEL, complete_json, error_items

            verdict = complete_json(
                GRADING_MODEL,
                load_prompt("assist.criterion-review"),
                user,
                800,
                reasoning="medium",
                temperature=0,
            )
            content = "\n".join(error_items(verdict))
            provider = "yandex"
            steps = ["fallback:ollama->yandex", GRADING_MODEL]
        except (RuntimeError, httpx.HTTPError, OSError, TimeoutError):
            content = "\n".join([
                "Отметьте, что в работе совпало с условием, и процитируйте ответ ученика.",
                "Назовите одну ошибку и короткий шаг, как её исправить.",
                "Предложите оценку и одну фразу ученику.",
            ])
            provider = "local"
            steps = ["fallback:draft"]
    items = [line.lstrip("-•0123456789. ").strip() for line in content.splitlines() if line.strip()]
    return {
        "title": "Проверка по критериям",
        "items": items or [content],
        "provider": provider,
        "steps": steps,
    }


def _vision_url() -> str:
    raw = _url("VISION_BASE_URL")
    if not raw:
        return ""
    if raw.endswith("/v1/ocr"):
        return raw
    return f"{raw}/v1/ocr"


def recognize(image_base64: str, image_mime: str | None, prompt: str) -> dict[str, Any]:
    target = _vision_url()
    key = _key("VISION_API_KEY")
    if not target or not key:
        raise VisionError(
            ReviewStatus.VISION_SERVICE_UNAVAILABLE,
            "Сервис распознавания не настроен",
            retryable=False,
        )
    try:
        with httpx.Client(timeout=httpx.Timeout(300, connect=5)) as client:
            response = client.post(
                target,
                json={
                    "prompt": prompt,
                    "image_base64": image_base64,
                    "image_mime": image_mime or "jpeg",
                    "preserve_errors": True,
                },
                headers={"Authorization": f"Bearer {key}"},
            )
            response.raise_for_status()
    except httpx.ReadTimeout as error:
        raise VisionError(
            ReviewStatus.VISION_TIMEOUT,
            "Модель распознавания не ответила вовремя",
            retryable=True,
        ) from error
    except (httpx.ConnectTimeout, httpx.ConnectError) as error:
        raise VisionError(
            ReviewStatus.VISION_SERVICE_UNAVAILABLE,
            "Сервис распознавания временно недоступен",
            retryable=True,
        ) from error
    except httpx.HTTPStatusError as error:
        detail = error.response.text.lower()[:1000]
        missing_model = error.response.status_code in {404, 409} or any(
            marker in detail for marker in ("model not found", "not loaded", "no model")
        )
        raise VisionError(
            ReviewStatus.MODEL_NOT_LOADED if missing_model else ReviewStatus.VISION_SERVICE_UNAVAILABLE,
            "Модель распознавания не загружена" if missing_model else "Сервис распознавания отклонил запрос",
            retryable=error.response.status_code >= 500 or missing_model,
        ) from error
    try:
        body = response.json()
    except ValueError as error:
        raise VisionError(
            ReviewStatus.RECOGNITION_INVALID_OUTPUT,
            "Сервис распознавания вернул невалидный JSON",
            retryable=False,
        ) from error
    if not isinstance(body, dict):
        raise VisionError(
            ReviewStatus.RECOGNITION_INVALID_OUTPUT,
            "Сервис распознавания вернул не JSON-объект",
            retryable=False,
        )
    body["steps"] = ["rtx-5070-ti", "qwen3-vl:8b-instruct-q4_K_M", *body.get("steps", [])]
    return body


def embed(text: str) -> dict[str, Any]:
    body = _remote(
        "RECOMMEND_BASE_URL",
        "RECOMMEND_API_KEY",
        "/embeddings",
        {"texts": [text]},
    )
    vectors = body.get("embeddings")
    vector = vectors[0] if isinstance(vectors, list) and vectors else None
    if not isinstance(vector, list) or len(vector) != 1024:
        raise RuntimeError("Эмбеддинг должен быть списком из 1024 чисел")
    return {
        "embedding": vector,
        "dimension": body.get("dimension", 1024),
        "model": body.get("model", "qwen3-embedding:0.6b"),
        "elapsed_ms": body.get("elapsed_ms"),
    }


def recommend(prompt: str, context: str | None) -> dict[str, Any]:
    body = _remote(
        "RECOMMEND_BASE_URL",
        "RECOMMEND_API_KEY",
        "/v1/recommend",
        {"prompt": prompt, "context": context, "model": "qwen3:4b-instruct-2507-q4_K_M"},
    )
    body["steps"] = ["rtx-4070-ti", "qwen3:4b-instruct-2507-q4_K_M", *body.get("steps", [])]
    return body
