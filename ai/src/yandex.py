from __future__ import annotations

import os
from typing import Any

import httpx

RESPONSES_URL = "https://ai.api.cloud.yandex.net/v1/responses"
EMBEDDINGS_URL = "https://ai.api.cloud.yandex.net/v1/embeddings"
OCR_URL = "https://ocr.api.cloud.yandex.net/ocr/v1/recognizeText"


def folder_id() -> str:
    return os.environ.get("YANDEX_FOLDER_ID", "b1ggocd7p4eto03lqija")


def api_key() -> str:
    key = os.environ.get("YANDEX_API_KEY", "").strip()
    if not key:
        raise RuntimeError("Задайте YANDEX_API_KEY в ai/.env")
    return key


def model_uri(kind: str, name: str) -> str:
    return f"{kind}://{folder_id()}/{name}/latest"


def headers() -> dict[str, str]:
    return {
        "Authorization": f"Api-Key {api_key()}",
        "OpenAI-Project": folder_id(),
        "Content-Type": "application/json",
    }


def extract_text(payload: dict[str, Any]) -> str:
    direct = payload.get("output_text")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()
    output = payload.get("output")
    texts: list[str] = []
    if isinstance(output, str):
        return output.strip()
    if isinstance(output, list):
        for item in output:
            if isinstance(item, str):
                texts.append(item)
            elif isinstance(item, dict):
                if item.get("text"):
                    texts.append(str(item["text"]))
                for part in item.get("content") or []:
                    if isinstance(part, dict) and part.get("text"):
                        texts.append(str(part["text"]))
                    elif isinstance(part, str):
                        texts.append(part)
    if texts:
        return "\n".join(part.strip() for part in texts if part.strip())
    choices = payload.get("choices") or []
    if choices:
        message = choices[0].get("message") or {}
        content = message.get("content")
        if isinstance(content, str):
            return content.strip()
    raise RuntimeError("Яндекс вернул пустой ответ")


def lines(text: str) -> list[str]:
    items = [line.lstrip("-•0123456789. ").strip() for line in text.splitlines() if line.strip()]
    return items or [text.strip()]


def complete_model(name: str, instructions: str, user_text: str, max_tokens: int) -> str:
    payload = {
        "model": model_uri("gpt", name),
        "instructions": instructions,
        "input": user_text,
        "temperature": 0.3,
        "max_output_tokens": max_tokens,
        "reasoning": {"effort": "none"},
    }
    with httpx.Client(timeout=120) as client:
        response = client.post(RESPONSES_URL, headers=headers(), json=payload)
        response.raise_for_status()
        return extract_text(response.json())


def embed(text: str, kind: str) -> list[float]:
    model = "text-embeddings-v2-doc" if kind == "doc" else "text-embeddings-v2-query"
    payload = {"model": model_uri("emb", model), "input": text}
    with httpx.Client(timeout=60) as client:
        response = client.post(EMBEDDINGS_URL, headers=headers(), json=payload)
        response.raise_for_status()
        body = response.json()
    data = body.get("data") or []
    if data and isinstance(data[0], dict) and data[0].get("embedding"):
        return [float(value) for value in data[0]["embedding"]]
    if body.get("embedding"):
        return [float(value) for value in body["embedding"]]
    raise RuntimeError("Яндекс не вернул эмбеддинг")


def cosine(left: list[float], right: list[float]) -> float:
    pairs = zip(left, right, strict=False)
    dot = 0.0
    left_norm = 0.0
    right_norm = 0.0
    for a, b in pairs:
        dot += a * b
        left_norm += a * a
        right_norm += b * b
    if left_norm == 0 or right_norm == 0:
        return 0.0
    return dot / ((left_norm ** 0.5) * (right_norm ** 0.5))


def nearest(query: str, documents: list[str], limit: int) -> list[str]:
    if not documents:
        return []
    query_vector = embed(query, "query")
    scored = [(cosine(query_vector, embed(document, "doc")), document) for document in documents]
    scored.sort(key=lambda item: item[0], reverse=True)
    return [document for score, document in scored[:limit] if score > 0]


def recognize(image_base64: str, mime: str) -> str:
    payload = {
        "mimeType": "PNG" if mime.lower() == "png" else "JPEG",
        "languageCodes": ["ru"],
        "model": "handwritten",
        "content": image_base64,
    }
    with httpx.Client(timeout=60) as client:
        response = client.post(OCR_URL, headers=headers(), json=payload)
        response.raise_for_status()
        body = response.json()
    annotation = (body.get("result") or {}).get("textAnnotation") or {}
    full = annotation.get("fullText")
    if isinstance(full, str) and full.strip():
        return full.strip()
    rows: list[str] = []
    for block in annotation.get("blocks") or []:
        for line in block.get("lines") or []:
            words = [word.get("text", "") for word in line.get("words") or []]
            text = line.get("text") or " ".join(word for word in words if word)
            if text.strip():
                rows.append(text.strip())
    if not rows:
        raise RuntimeError("OCR не прочитал текст")
    return "\n".join(rows)


def yandex_assist(
    prompt: str,
    context: str | None = None,
    image_base64: str | None = None,
    image_mime: str | None = None,
    criterion: str | None = None,
    examples: list[str] | None = None,
    exercises: list[str] | None = None,
) -> dict[str, object]:
    steps: list[str] = []
    source = prompt if not context else f"{prompt}\n\nКонтекст: {context}"
    if image_base64:
        source = recognize(image_base64, image_mime or "jpeg")
        steps.append("ocr:handwritten")
        source = complete_model(
            "qwen3.6-35b-a3b",
            "Верни только JSON с полями номер_задания, условие, ответ_ученика, "
            "флаг_неразборчиво, что_именно_неразборчиво. Без критерия и без оценки. "
            "Неразборчивое не додумывай.",
            source,
            1500,
        )
        steps.append("qwen3.6-35b")
    found: list[str] = []
    if examples:
        found = nearest(source, examples, 2)
        steps.append("text-embeddings-v2")
    if criterion or image_base64:
        review_input = source
        if criterion:
            review_input += f"\n\nКритерий:\n{criterion}"
        if found:
            review_input += "\n\nПохожие примеры:\n" + "\n".join(found)
        review = complete_model(
            "deepseek-v4.1-flash",
            "Сверь ответ с критерием. По каждому пункту напиши, что верно и что нет, "
            "объясни ошибку и предложи балл. Ответ ученика не переписывай.",
            review_input,
            1500,
        )
        steps.append("deepseek-v4.1-flash")
        items = lines(review)
        title = "Разбор работы"
    else:
        answer = complete_model(
            "qwen3.6-35b-a3b",
            "Ты помощник учителя. Отвечай по-русски, коротко, списком из 3–5 пунктов. "
            "Без вступления и без markdown-заголовков.",
            source,
            1500,
        )
        steps.append("qwen3.6-35b")
        items = lines(answer)
        title = "Ответ помощника"
    if exercises:
        picked = complete_model(
            "aliceai-llm-flash",
            "Выбери 2–3 упражнения из списка и коротко объясни, зачем каждое. Не придумывай новые.",
            f"{source}\n\nУпражнения:\n" + "\n".join(exercises),
            800,
        )
        steps.append("aliceai-llm-flash")
        items = [*items, *lines(picked)]
    return {"title": title, "items": items, "provider": "yandex", "steps": steps}
