from __future__ import annotations

import os

import httpx


def ollama_text(instructions: str, user: str, max_tokens: int = 400) -> str:
    base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11435").rstrip("/")
    model = os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")
    payload = {
        "model": model,
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "messages": [
            {"role": "system", "content": instructions},
            {"role": "user", "content": user},
        ],
        "options": {"num_ctx": 2048, "num_predict": max_tokens, "temperature": 0.4},
    }
    with httpx.Client(timeout=300) as client:
        response = client.post(f"{base}/api/chat", json=payload)
        response.raise_for_status()
        message = response.json()["message"]
        content = str(message.get("content") or "").strip()
    if content.startswith("<think>"):
        content = content.split("</think>", 1)[-1].strip()
    return content


def ollama_assist(prompt: str, context: str | None = None) -> dict[str, object]:
    user = prompt if not context else f"{prompt}\n\nКонтекст: {context}"
    content = ollama_text(
        "Ты помощник учителя. Отвечай по-русски, коротко, списком из 3–5 пунктов. "
        "Без вступления и без markdown-заголовков.",
        user,
    )
    items = [line.lstrip("-•0123456789. ").strip() for line in content.splitlines() if line.strip()]
    return {"title": "Ответ помощника", "items": items or [content], "provider": "ollama"}
