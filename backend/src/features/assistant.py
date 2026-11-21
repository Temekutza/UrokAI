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
    tool: str | None = None,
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
        "tool": tool,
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
    if isinstance(body.get("text"), str):
        result["text"] = body["text"]
    if isinstance(body.get("tool"), str):
        result["tool"] = body["tool"]
    if isinstance(body.get("sections"), list):
        result["sections"] = body["sections"]
    if isinstance(body.get("slides"), list):
        result["slides"] = body["slides"]
    if isinstance(body.get("notice"), str) and body["notice"].strip():
        result["notice"] = body["notice"].strip()
    return result


def draw_picture(prompt: str, provider: str | None = None) -> dict[str, str]:
    base = os.environ.get("AI_BASE_URL", "http://127.0.0.1:8100").rstrip("/")
    payload = {"prompt": prompt}
    if provider:
        payload["provider"] = provider
    with httpx.Client(timeout=300) as client:
        response = client.post(f"{base}/v1/draw", json=payload)
        response.raise_for_status()
        body = response.json()
    title = str(body.get("title") or "").strip() or "Иллюстрация"
    image = str(body.get("image") or "").strip()
    if not image:
        raise RuntimeError("Картинка не получилась")
    return {"title": title[:80], "image": image}
