from __future__ import annotations

import json
import os

import httpx

from plain import plain_lines, plain_text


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


def ollama_json(instructions: str, user: str, max_tokens: int = 800) -> dict[str, object]:
    base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11435").rstrip("/")
    model = os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")
    payload = {
        "model": model,
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "format": "json",
        "messages": [
            {"role": "system", "content": instructions},
            {"role": "user", "content": user},
        ],
        "options": {"num_ctx": 4096, "num_predict": max_tokens, "temperature": 0},
    }
    with httpx.Client(timeout=300) as client:
        response = client.post(f"{base}/api/chat", json=payload)
        response.raise_for_status()
        content = str(response.json().get("message", {}).get("content") or "").strip()
    try:
        body = json.loads(content)
    except json.JSONDecodeError as error:
        raise RuntimeError("Локальная модель вернула невалидный JSON") from error
    if not isinstance(body, dict):
        raise RuntimeError("Локальная модель вернула не JSON-объект")
    return body


def ollama_assist(prompt: str, context: str | None = None) -> dict[str, object]:
    user = prompt if not context else f"{prompt}\n\nКонтекст: {context}"
    grade = "только цифра" in prompt
    instructions = (
        "Ответь ровно двумя строками. Первая строка — одна цифра от 1 до 5, без точки и без слова «оценка». "
        "Вторая строка — одно предложение по-русски, почему. Других строк не пиши."
        if grade
        else "Ты помощник учителя. Отвечай по-русски и сразу делай то, что просят: "
        "урок, тест, лист, презентацию, проверку или ответ на вопрос. "
        "Если деталь не указана, выбери разумный школьный вариант, назови его одной фразой и всё равно сделай работу. "
        "Уточнение можно добавить только последней строкой, после готового результата. "
        "Формат: короткий заголовок и 3–5 пунктов. "
        "Пиши обычным русским текстом, как учитель в тетради: дроби через косую черту (1/2), "
        "варианты с букв а), б), в). Без markdown, звёздочек, решёток, долларов и LaTeX."
    )
    content = ollama_text(instructions, user, max_tokens=80 if grade else 400)
    if not content.strip():
        raise RuntimeError("Локальная модель вернула пустой ответ")
    items = plain_lines(content)
    content = plain_text(content) or content
    answer: dict[str, object] = {
        "title": "Ответ помощника",
        "items": items or [content],
        "provider": "ollama",
    }
    if grade:
        answer["text"] = content
    return answer
