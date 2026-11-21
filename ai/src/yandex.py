from __future__ import annotations

import os
import re
from typing import Any

import httpx

from plain import plain_lines, plain_text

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
    items = plain_lines(text)
    if items:
        return items
    fallback = plain_text(text)
    return [fallback] if fallback else []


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


def _ocr_response(image_base64: str, mime: str, model: str = "handwritten") -> dict[str, Any]:
    payload = {
        "mimeType": "PNG" if mime.lower() == "png" else "JPEG",
        "languageCodes": ["ru"],
        "model": model,
        "content": image_base64,
    }
    with httpx.Client(timeout=60) as client:
        response = client.post(OCR_URL, headers=headers(), json=payload)
        response.raise_for_status()
    body = response.json()
    if not isinstance(body, dict):
        raise RuntimeError("OCR вернул не JSON-объект")
    return body


def _annotation(body: dict[str, Any]) -> dict[str, Any]:
    annotation = (body.get("result") or {}).get("textAnnotation") or {}
    if not isinstance(annotation, dict):
        raise RuntimeError("OCR не вернул textAnnotation")
    return annotation


def recognize(image_base64: str, mime: str) -> str:
    annotation = _annotation(_ocr_response(image_base64, mime))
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


def _vertices_box(raw: object, width: float, height: float) -> list[float] | None:
    if not isinstance(raw, dict):
        return None
    vertices = raw.get("vertices")
    if not isinstance(vertices, list) or not vertices or width <= 0 or height <= 0:
        return None
    points: list[tuple[float, float]] = []
    for vertex in vertices:
        if not isinstance(vertex, dict):
            continue
        try:
            points.append((float(vertex.get("x", 0)), float(vertex.get("y", 0))))
        except (TypeError, ValueError):
            continue
    if not points:
        return None
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    return [
        max(0.0, min(xs) / width),
        max(0.0, min(ys) / height),
        min(1.0, max(xs) / width),
        min(1.0, max(ys) / height),
    ]


def recognize_blocks(image_base64: str, mime: str) -> dict[str, Any]:
    """Return line geometry for the fail-safe OCR fallback.

    The handwriting model is the source of text. The page model is queried as
    well because it recognizes arithmetic operators more reliably. We never
    invent a missing operator; both raw texts remain available to grading.
    """
    handwritten = _annotation(_ocr_response(image_base64, mime, "handwritten"))
    page = _annotation(_ocr_response(image_base64, mime, "page"))
    width = float(handwritten.get("width") or page.get("width") or 1)
    height = float(handwritten.get("height") or page.get("height") or 1)
    blocks: list[dict[str, Any]] = []
    for engine, annotation in (("handwritten", handwritten), ("page", page)):
        for raw_block in annotation.get("blocks") or []:
            if not isinstance(raw_block, dict):
                continue
            for line in raw_block.get("lines") or []:
                if not isinstance(line, dict):
                    continue
                text = str(line.get("text") or "").strip()
                if not text:
                    continue
                bbox = _vertices_box(line.get("boundingBox"), width, height)
                normalized = re.sub(r"\s+", "", text).casefold()
                duplicate = next(
                    (
                        item
                        for item in blocks
                        if re.sub(r"\s+", "", str(item["text"])).casefold() == normalized
                        and bbox
                        and item.get("bbox")
                        and abs((bbox[0] + bbox[2]) - (item["bbox"][0] + item["bbox"][2])) < 0.04
                        and abs((bbox[1] + bbox[3]) - (item["bbox"][1] + item["bbox"][3])) < 0.025
                    ),
                    None,
                )
                if duplicate:
                    continue
                blocks.append(
                    {
                        "text": text,
                        "bbox": bbox,
                        "confidence": 0.65 if engine == "handwritten" else 0.55,
                        "alternatives": [],
                        "source_engine": f"yandex-{engine}",
                    }
                )
    headings = sorted(
        (
            item
            for item in blocks
            if re.match(r"^\d+\.", str(item["text"])) and re.search(r"[А-Яа-яA-Za-z]", str(item["text"]))
        ),
        key=lambda item: item["bbox"][1] if item.get("bbox") else 0,
    )
    words: list[dict[str, Any]] = []
    for engine, annotation in (("page", page), ("handwritten", handwritten)):
        for raw_block in annotation.get("blocks") or []:
            if not isinstance(raw_block, dict):
                continue
            for line in raw_block.get("lines") or []:
                if not isinstance(line, dict):
                    continue
                for word in line.get("words") or []:
                    if not isinstance(word, dict):
                        continue
                    text = str(word.get("text") or "").strip()
                    bbox = _vertices_box(word.get("boundingBox"), width, height)
                    if not text or not bbox:
                        continue
                    token = (
                        re.search(r"\d+", text).group(0)
                        if re.fullmatch(r"[\d.,_]+", text) and re.search(r"\d+", text)
                        else text
                    )
                    if not re.fullmatch(r"\d+|[+=×xX÷−-]", token):
                        continue
                    center_x = (bbox[0] + bbox[2]) / 2
                    center_y = (bbox[1] + bbox[3]) / 2
                    if any(
                        item["text"] == token
                        and abs(item["x"] - center_x) < 0.025
                        and abs(item["y"] - center_y) < 0.015
                        for item in words
                    ):
                        continue
                    words.append(
                        {
                            "text": "−" if token == "-" else token,
                            "x": center_x,
                            "y": center_y,
                            "bbox": bbox,
                            "engine": engine,
                        }
                    )

    equations: list[dict[str, Any]] = []
    for index, heading in enumerate(headings):
        if not heading.get("bbox"):
            continue
        start_y = heading["bbox"][3] + 0.01
        end_y = headings[index + 1]["bbox"][1] - 0.01 if index + 1 < len(headings) else 0.86
        region = [word for word in words if start_y <= word["y"] <= end_y]
        numbers = [word for word in region if word["text"].isdigit()]
        if len(numbers) < 4:
            continue
        sorted_y = sorted(word["y"] for word in numbers)
        gaps = [
            (sorted_y[position + 1] - sorted_y[position], position)
            for position in range(len(sorted_y) - 1)
        ]
        gap, gap_index = max(gaps, default=(0.0, 0))
        if gap < 0.015:
            continue
        split_y = (sorted_y[gap_index] + sorted_y[gap_index + 1]) / 2
        numerators = [word for word in numbers if word["y"] < split_y]
        denominators = [word for word in numbers if word["y"] >= split_y]
        operators = [word for word in region if not word["text"].isdigit()]
        unused_denominators = set(range(len(denominators)))
        elements: list[tuple[float, str, bool]] = []
        for numerator in numerators:
            candidates = sorted(
                (
                    (abs(numerator["x"] - denominator["x"]), denominator_index)
                    for denominator_index, denominator in enumerate(denominators)
                    if denominator_index in unused_denominators
                ),
                key=lambda item: item[0],
            )
            value = numerator["text"]
            if candidates and candidates[0][0] < 0.06:
                denominator_index = candidates[0][1]
                unused_denominators.remove(denominator_index)
                value = f"{value}/{denominators[denominator_index]['text']}"
            elements.append((numerator["x"], value, True))
        elements.extend((operator["x"], operator["text"], False) for operator in operators)
        elements.sort(key=lambda item: item[0])
        expression = " ".join(item[1] for item in elements)
        operand_flags = [item[2] for item in elements]
        missing_operator = any(
            left and right for left, right in zip(operand_flags, operand_flags[1:], strict=False)
        )
        used_boxes = [word["bbox"] for word in region]
        equations.append(
            {
                "text": expression,
                "bbox": [
                    min(box[0] for box in used_boxes),
                    min(box[1] for box in used_boxes),
                    max(box[2] for box in used_boxes),
                    max(box[3] for box in used_boxes),
                ],
                "confidence": 0.45 if missing_operator else 0.62,
                "alternatives": [],
                "source_engine": "yandex-layout-fusion",
            }
        )

    if equations:
        first_heading_y = headings[0]["bbox"][1] if headings and headings[0].get("bbox") else 1
        blocks = [
            item
            for item in blocks
            if re.search(r"[А-Яа-яA-Za-z]", str(item["text"]))
            or (item.get("bbox") and item["bbox"][1] < first_heading_y)
        ]
        blocks.extend(equations)
    blocks.sort(
        key=lambda item: (
            (item.get("bbox") or [0, 0])[1],
            (item.get("bbox") or [0, 0])[0],
        )
    )
    text = "\n".join(str(item["text"]) for item in blocks).strip()
    if not text and not blocks:
        raise RuntimeError("OCR не прочитал текст")
    return {
        "text": text,
        "blocks": blocks,
        "status": "FALLBACK",
        "_source_engine": "yandex-ocr",
        "steps": ["ocr:yandex-handwritten", "ocr:yandex-page"],
    }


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
            "Ты помощник учителя. Отвечай по-русски и сразу делай то, что просят: "
            "урок, тест, лист, презентацию, проверку или ответ на вопрос. "
            "Если деталь не указана, выбери разумный школьный вариант, назови его одной фразой и всё равно сделай работу. "
            "Уточнение можно добавить только последней строкой, после готового результата. "
            "Формат: короткий заголовок и 3–5 пунктов. "
            "Пиши обычным русским текстом, как учитель в тетради: дроби через косую черту (1/2), "
            "варианты с букв а), б), в). Без markdown, звёздочек, решёток, долларов и LaTeX.",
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
