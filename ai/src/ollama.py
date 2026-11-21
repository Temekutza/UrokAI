from __future__ import annotations

import base64
import json
import os
import time

import httpx

from plain import plain_lines, plain_text
from prompt_catalog import prompt as load_prompt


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


def ollama_phrase(instructions: str, user: str) -> str:
    base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11435").rstrip("/")
    model = os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")
    payload = {
        "model": model,
        "stream": False,
        "think": False,
        "keep_alive": 0,
        "messages": [
            {"role": "system", "content": instructions},
            {"role": "user", "content": user},
        ],
        "options": {"num_ctx": 1024, "num_predict": 40, "temperature": 0},
    }
    try:
        with httpx.Client(timeout=120) as client:
            response = client.post(f"{base}/api/chat", json=payload)
            response.raise_for_status()
            content = str(response.json().get("message", {}).get("content") or "").strip()
    except (httpx.HTTPError, ValueError):
        return ""
    if content.startswith("<think>"):
        content = content.split("</think>", 1)[-1].strip()
    return content


def ollama_lines(instructions: str, lines: list[str]) -> list[str]:
    numbered = [" ".join(line.split()) for line in lines]
    if not any(numbered):
        return numbered
    user = "\n".join(f"{index}. {line or 'illustration'}" for index, line in enumerate(numbered, start=1))
    base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11435").rstrip("/")
    model = os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")
    payload = {
        "model": model,
        "stream": False,
        "think": False,
        "keep_alive": 0,
        "messages": [
            {"role": "system", "content": instructions},
            {"role": "user", "content": user},
        ],
        "options": {"num_ctx": 2048, "num_predict": min(480, 48 * len(numbered)), "temperature": 0},
    }
    try:
        with httpx.Client(timeout=120) as client:
            response = client.post(f"{base}/api/chat", json=payload)
            response.raise_for_status()
            content = str(response.json().get("message", {}).get("content") or "").strip()
    except (httpx.HTTPError, ValueError):
        return numbered
    if content.startswith("<think>"):
        content = content.split("</think>", 1)[-1].strip()
    parsed: list[str] = []
    for row in content.splitlines():
        text = row.strip()
        if not text or not text[0].isdigit():
            continue
        phrase = text.lstrip("0123456789").lstrip(".) ").strip()
        if phrase:
            parsed.append(phrase)
    if len(parsed) != len(numbered):
        return numbered
    return parsed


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


def _ollama_base() -> str:
    return os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11435").rstrip("/")


def _loaded_models(client: httpx.Client, base: str) -> list[str]:
    try:
        response = client.get(f"{base}/api/ps")
    except httpx.HTTPError:
        return []
    if response.status_code != 200:
        return []
    body = response.json()
    models = body.get("models") if isinstance(body, dict) else None
    names: list[str] = []
    if isinstance(models, list):
        for item in models:
            if isinstance(item, dict):
                name = str(item.get("name") or item.get("model") or "").strip()
                if name:
                    names.append(name)
    return names


def release_loaded_models() -> None:
    base = _ollama_base()
    deadline = time.monotonic() + 20
    try:
        with httpx.Client(timeout=30) as client:
            while time.monotonic() < deadline:
                loaded = _loaded_models(client, base)
                if not loaded:
                    return
                for name in loaded:
                    _release_model(client, base, name)
                time.sleep(0.3)
    except httpx.HTTPError:
        return


def _release_model(client: httpx.Client, base: str, model: str) -> None:
    try:
        client.post(f"{base}/api/generate", json={"model": model, "keep_alive": 0})
    except httpx.HTTPError:
        return


def _ollama_draw_error(status: int, message: str, model: str) -> str:
    lowered = message.lower()
    if status == 404 or "not found" in lowered:
        return f"Локальная модель для картинок не установлена ({model})."
    if "insufficient memory" in lowered or "out of memory" in lowered:
        return "На видеокарте не хватило памяти для картинки."
    if "not supported" in lowered or "not currently" in lowered:
        return "Эта версия Ollama на Linux картинки не рисует."
    return "Локальная модель не смогла нарисовать картинку."


def _response_error(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return ""
    if isinstance(body, dict):
        return str(body.get("error") or "")
    return ""


def ollama_image(prompt: str) -> bytes:
    text = " ".join(prompt.split())[:500]
    if not text:
        raise RuntimeError("Пустой запрос на иллюстрацию")
    base = _ollama_base()
    model = os.environ.get("OLLAMA_IMAGE_MODEL", "x/flux2-klein:4b-bf16")
    with httpx.Client(timeout=240) as client:
        shown = client.post(f"{base}/api/show", json={"model": model})
        if shown.status_code >= 400:
            raise RuntimeError(_ollama_draw_error(shown.status_code, _response_error(shown), model))
        for loaded in _loaded_models(client, base):
            if loaded != model:
                _release_model(client, base, loaded)
        try:
            response = client.post(
                f"{base}/api/generate",
                json={"model": model, "prompt": text, "stream": False, "width": 768, "height": 768, "steps": 4},
            )
            if response.status_code >= 400:
                raise RuntimeError(_ollama_draw_error(response.status_code, _response_error(response), model))
            body = response.json()
            encoded = body.get("image") if isinstance(body, dict) else None
            if not isinstance(encoded, str) or not encoded.strip():
                images = body.get("images") if isinstance(body, dict) else None
                if isinstance(images, list) and images and isinstance(images[0], str):
                    encoded = images[0]
            if not isinstance(encoded, str) or not encoded.strip():
                raise RuntimeError("Локальная модель не вернула изображение")
            return base64.b64decode(encoded)
        finally:
            _release_model(client, base, model)


def ollama_assist(prompt: str, context: str | None = None) -> dict[str, object]:
    user = prompt if not context else f"{prompt}\n\nКонтекст: {context}"
    grade = "только цифра" in prompt
    instructions = load_prompt("assist.numeric-grade" if grade else "assist.teacher")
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
