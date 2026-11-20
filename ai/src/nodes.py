from __future__ import annotations

import os
from typing import Any

import httpx

from ollama import ollama_text

GRADE_INSTRUCTIONS = (
    "Ты проверяешь работу ученика начальной школы по критерию учителя. "
    "Цитируй ответ ученика дословно и не подменяй его верным. "
    "Если ответ неверный, так и напиши, рядом оставь исходную запись ученика. "
    "Отвечай по-русски, коротко, списком."
)


def _url(name: str) -> str:
    return os.environ.get(name, "").strip().rstrip("/")


def _key(name: str) -> str:
    return os.environ.get(name, "").strip()


def node_status() -> dict[str, object]:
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
            "ready": bool(_url("VISION_BASE_URL") and _key("VISION_API_KEY")),
        },
        "recommend": {
            "gpu": "RTX 4070 Ti",
            "where": "remote",
            "models": ["qwen3-embedding:0.6b", "qwen3:4b-instruct-2507-q4_K_M"],
            "embedding_dim": 1024,
            "ready": bool(_url("RECOMMEND_BASE_URL") and _key("RECOMMEND_API_KEY")),
        },
    }


def _remote(base_var: str, key_var: str, path: str, payload: dict[str, Any]) -> dict[str, Any]:
    base = _url(base_var)
    key = _key(key_var)
    if not base or not key:
        raise RuntimeError(f"Не задан адрес узла {base_var}")
    with httpx.Client(timeout=300) as client:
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
    content = ollama_text(GRADE_INSTRUCTIONS, "\n\n".join(parts), max_tokens=500)
    items = [line.lstrip("-•0123456789. ").strip() for line in content.splitlines() if line.strip()]
    return {
        "title": "Проверка по критериям",
        "items": items or [content],
        "provider": "ollama",
        "steps": ["rtx-4090", os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")],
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
        raise RuntimeError("Не задан адрес узла VISION_BASE_URL")
    with httpx.Client(timeout=300) as client:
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
        body = response.json()
    if not isinstance(body, dict):
        raise RuntimeError("Узел вернул не объект JSON")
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
