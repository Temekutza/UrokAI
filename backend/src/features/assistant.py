from __future__ import annotations

import os

import httpx


def complete(
    prompt: str,
    context: str | None = None,
    provider: str | None = None,
    image_base64: str | None = None,
    image_mime: str | None = None,
    criterion: str | None = None,
    examples: list[str] | None = None,
    exercises: list[str] | None = None,
) -> dict[str, object]:
    base = os.environ.get("AI_BASE_URL", "http://127.0.0.1:8100").rstrip("/")
    payload = {
        "prompt": prompt,
        "context": context,
        "provider": provider,
        "image_base64": image_base64,
        "image_mime": image_mime,
        "criterion": criterion,
        "examples": examples,
        "exercises": exercises,
    }
    with httpx.Client(timeout=300) as client:
        response = client.post(f"{base}/v1/assist", json=payload)
        response.raise_for_status()
        body = response.json()
    result = {
        "title": body["title"],
        "items": body["items"],
        "provider": body.get("provider", "ai"),
    }
    if body.get("steps"):
        result["steps"] = body["steps"]
    return result
