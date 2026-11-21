from __future__ import annotations

import base64
import os
import re
from typing import Any

import httpx

from plain import plain_lines, plain_text
from prompt_catalog import prompt as load_prompt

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


def complete_json(
    name: str,
    instructions: str,
    user_text: str,
    max_tokens: int,
    reasoning: str = "none",
    temperature: float = 0.3,
) -> dict[str, Any]:
    """JSON-ответ облачной модели. Невалидный JSON — ошибка, как у локального ollama_json."""
    payload = {
        "model": model_uri("gpt", name),
        "instructions": instructions,
        "input": user_text,
        "temperature": temperature,
        "max_output_tokens": max_tokens,
        "reasoning": {"effort": reasoning},
    }
    with httpx.Client(timeout=180) as client:
        response = client.post(RESPONSES_URL, headers=headers(), json=payload)
        response.raise_for_status()
    body = response.json()
    if not isinstance(body, dict) or body.get("status") == "failed":
        raise RuntimeError("Модель не ответила")
    return _json_object(extract_text(body), "Модель")


VISION_MODEL = "qwen3.6-35b-a3b"
TASK_MODEL = VISION_MODEL
DRILL_MODEL = "aliceai-llm-flash"
ART_MODEL = "aliceai-image-art-3.0"
VISION_MAX_SIDE = 2048


def _vision_image(image_base64: str) -> str:
    from io import BytesIO

    from PIL import Image

    with Image.open(BytesIO(base64.b64decode(image_base64))) as source:
        image = source.convert("RGB")
    image.thumbnail((VISION_MAX_SIDE, VISION_MAX_SIDE))
    output = BytesIO()
    image.save(output, format="JPEG", quality=90)
    return base64.b64encode(output.getvalue()).decode("ascii")


def _json_object(text: str, who: str = "Модель распознавания") -> dict[str, Any]:
    import json

    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise RuntimeError(f"{who} не вернула JSON")
    try:
        body = json.loads(text[start : end + 1])
    except ValueError as error:
        raise RuntimeError(f"{who} вернула невалидный JSON") from error
    if not isinstance(body, dict):
        raise RuntimeError(f"{who} вернула не JSON-объект")
    return body


def _vision_call(image_base64: str, instructions: str, user_text: str, max_tokens: int) -> dict[str, Any]:
    payload = {
        "model": model_uri("gpt", VISION_MODEL),
        "instructions": instructions,
        "input": [
            {
                "role": "user",
                "content": [
                    {"type": "input_text", "text": user_text},
                    {
                        "type": "input_image",
                        "image_url": f"data:image/jpeg;base64,{_vision_image(image_base64)}",
                    },
                ],
            }
        ],
        "temperature": 0,
        "max_output_tokens": max_tokens,
        "reasoning": {"effort": "none"},
    }
    with httpx.Client(timeout=180) as client:
        response = client.post(RESPONSES_URL, headers=headers(), json=payload)
        response.raise_for_status()
    body = response.json()
    if not isinstance(body, dict) or body.get("status") == "failed":
        raise RuntimeError("Модель распознавания Яндекса не ответила")
    return _json_object(extract_text(body))


def recognize_vision(image_base64: str, prompt: str) -> dict[str, Any]:
    """Read a page with the multimodal Qwen in AI Studio.

    The model reads handwriting well but invents evenly spaced boxes, so only
    the text is kept; the page is not marked up from these blocks.
    """
    parsed = _vision_call(
        image_base64,
        prompt,
        "Распознай страницу. Одна строка тетради — один блок. Ответ только JSON.",
        4000,
    )
    raw_blocks = parsed.get("blocks")
    blocks = [
        {
            "text": str(item.get("text") or "").strip(),
            "confidence": item.get("confidence"),
            "alternatives": item.get("alternatives") or [],
        }
        for item in (raw_blocks if isinstance(raw_blocks, list) else [])
        if isinstance(item, dict)
        and str(item.get("text") or "").strip()
        and str(item.get("text")).strip().upper() not in {"UNCERTAIN", "UNREADABLE"}
    ]
    return {
        "blocks": blocks,
        "unreadable": parsed.get("unreadable") is True,
        "_source_engine": f"{VISION_MODEL}-ai-studio",
        "steps": [f"vision:{VISION_MODEL}"],
    }


def vision_json(image_base64: str, instructions: str, user_text: str, max_tokens: int = 4000) -> dict[str, Any]:
    """Qwen 3.6 читает фото страницы и возвращает JSON задач."""
    return _vision_call(image_base64, instructions, user_text, max_tokens)


def cloud_page_text(image_base64: str) -> str:
    body = recognize_vision(image_base64, load_prompt("documents.verbatim"))
    rows = [
        str(block.get("text") or "").strip()
        for block in body.get("blocks") or []
        if isinstance(block, dict)
    ]
    text = "\n".join(row for row in rows if row)
    if not text.strip():
        raise RuntimeError("Модель не прочитала фото")
    return text.strip()


_HARD = re.compile(
    r"(?iu)(?<![а-яё])(?:повышен\w*|олимпиад\w*|докажи\w*|пошагов\w*|"
    r"математик\w*|уравнен\w*|дроб\w*|процент\w*|геометр\w*|алгебр\w*|арифмет\w*)(?![а-яё])"
)
_DRILL = re.compile(
    r"(?iu)(?:(?<![а-яё])(?:тренаж[её]р\w*|домашн\w*|вариант\w*)(?![а-яё])|"
    r"прост\w+\s+задач\w*|много\s+задач|\d+\s+задач)"
)
_PHOTO_TASKS = re.compile(r"(?iu)составь|параграф|в том же стиле")
_CHECK = re.compile(r"(?iu)проверь|проверк|оцени|ошибк")


def is_hard(prompt: str) -> bool:
    return bool(_HARD.search(prompt or ""))


def is_drill(prompt: str) -> bool:
    return bool(_DRILL.search(prompt or ""))


def cloud_job(
    prompt: str,
    tool: str | None = None,
    *,
    has_image: bool = False,
    criterion: str | None = None,
) -> str:
    """Куда вести облачный запрос: photo-tasks, photo-check, photo-read, hard, drill, tasks, check, text."""
    text = prompt or ""
    if has_image and _PHOTO_TASKS.search(text):
        return "photo-tasks"
    if tool in ("lesson", "presentation"):
        return "text"
    if tool in ("test", "worksheet"):
        if is_hard(text):
            return "hard"
        if is_drill(text):
            return "drill"
        return "tasks"
    if has_image and (criterion or _CHECK.search(text)):
        return "photo-check"
    if has_image:
        return "photo-read"
    if criterion or _CHECK.search(text):
        return "check"
    return "text"


def error_items(body: dict[str, Any]) -> list[str]:
    """Строки чата из вердикта: цитата, что не так, как должно быть."""
    items: list[str] = []
    grade = body.get("suggested_grade")
    if isinstance(grade, int) and not isinstance(grade, bool) and 1 <= grade <= 5:
        items.append(f"Оценка: {grade}")
    issues = body.get("issues")
    if isinstance(issues, list):
        for issue in issues:
            if not isinstance(issue, dict):
                continue
            quote = " ".join(str(issue.get("student_evidence") or "").split())
            explanation = " ".join(str(issue.get("explanation") or "").split())
            expected = " ".join(str(issue.get("expected_result") or "").split())
            parts = [part for part in (quote, explanation, expected) if part]
            if parts:
                items.append(" — ".join(parts))
    if items:
        return items
    raise RuntimeError("Модель не назвала ошибки")


def verify_tasks(generated: dict[str, Any]) -> dict[str, Any]:
    import json

    checked = complete_json(
        GRADING_MODEL,
        load_prompt("tools.verify"),
        json.dumps(generated, ensure_ascii=False),
        4000,
        reasoning="medium",
        temperature=0,
    )
    original = [item for item in generated.get("tasks") or [] if isinstance(item, dict)]
    updates = [item for item in checked.get("tasks") or [] if isinstance(item, dict)]
    if not original and not updates:
        raise RuntimeError("Проверка не вернула задачи")
    if not updates:
        raise RuntimeError("Проверка не вернула задачи")
    if len(updates) == len(original) and original:
        tasks = updates
    elif original:
        tasks = []
        for index, item in enumerate(original):
            if index >= len(updates):
                tasks.append(item)
                continue
            patch = {
                key: value
                for key, value in updates[index].items()
                if value not in ("", None, [])
            }
            tasks.append({**item, **patch})
    else:
        tasks = updates
    title = checked.get("title") or generated.get("title") or ""
    return {"title": title, "tasks": tasks}


GRADING_MODEL = "deepseek-v4.1-flash"


def grade_json(instructions: str, user_text: str) -> dict[str, Any]:
    payload = {
        "model": model_uri("gpt", GRADING_MODEL),
        "instructions": instructions,
        "input": user_text,
        "temperature": 0,
        "max_output_tokens": 6000,
        "reasoning": {"effort": "medium"},
    }
    with httpx.Client(timeout=180) as client:
        response = client.post(RESPONSES_URL, headers=headers(), json=payload)
        response.raise_for_status()
    body = response.json()
    if not isinstance(body, dict) or body.get("status") == "failed":
        raise RuntimeError("Модель оценивания Яндекса не ответила")
    return _json_object(extract_text(body))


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


def art_image(body: dict[str, Any]) -> bytes | None:
    if not body.get("done"):
        return None
    error = body.get("error")
    if error:
        message = error.get("message") if isinstance(error, dict) else str(error)
        raise RuntimeError(str(message or "YandexART не нарисовал картинку"))
    response = body.get("response") if isinstance(body.get("response"), dict) else {}
    encoded = response.get("image") if isinstance(response, dict) else None
    if not isinstance(encoded, str) or not encoded.strip():
        raise RuntimeError("YandexART не вернул изображение")
    return base64.b64decode(encoded)


_PICTURE_COMMAND = re.compile(
    r"(?iu)^(?:пожалуйста[, ]+)?"
    r"(?:сгенерир\w*|нарисуй(?:те)?|создай(?:те)?|сделай(?:те)?|подготов\w*)"
    r"(?:\s+мне)?"
    r"(?:\s+(?:картинк\w*|изображени\w*|иллюстраци\w*|рисунок|фото\w*))?"
    r"[\s,:.—-]*"
)
_PICTURE_ABOUT = re.compile(r"(?iu)^(?:на|про|для|по)\s+")


def picture_subject(prompt: str) -> str:
    text = " ".join(prompt.split()).strip()
    rest = _PICTURE_COMMAND.sub("", text, count=1).strip()
    rest = _PICTURE_ABOUT.sub("", rest, count=1).strip(" .")
    return rest or text


def picture_title(prompt: str) -> str:
    subject = picture_subject(prompt)
    if not subject:
        return "Иллюстрация"
    return (subject[:1].upper() + subject[1:])[:80]


def picture_brief(prompt: str) -> str:
    subject = picture_subject(prompt)[:320]
    return load_prompt("images.school", subject=subject)[:500]


def _art_client() -> Any:
    """Клиент картинок Alice ART. Поднимается вместе с AI-сервисом, отдельный процесс не нужен."""
    from openai import OpenAI

    return OpenAI(
        api_key=api_key(),
        base_url="https://ai.api.cloud.yandex.net/v1",
        project=folder_id(),
        default_headers={"OpenAI-Project": folder_id()},
        timeout=120,
    )


def _image_bytes(result: Any) -> bytes:
    data = getattr(result, "data", None) or []
    if not data:
        raise RuntimeError("Alice ART не вернул изображение")
    first = data[0]
    encoded = getattr(first, "b64_json", None)
    if encoded is None and isinstance(first, dict):
        encoded = first.get("b64_json")
    if not isinstance(encoded, str) or not encoded.strip():
        raise RuntimeError("Alice ART не вернул изображение")
    return base64.b64decode(encoded)


def draw(prompt: str) -> bytes:
    text = " ".join(prompt.split())[:500]
    if not text:
        raise RuntimeError("Пустой запрос на иллюстрацию")
    try:
        result = _art_client().images.generate(
            model=model_uri("art", ART_MODEL),
            prompt=text,
            size="1024x1024",
            response_format="b64_json",
        )
    except Exception as error:
        status = getattr(error, "status_code", None)
        if isinstance(status, int):
            request = httpx.Request("POST", "https://ai.api.cloud.yandex.net/v1/images/generations")
            response = httpx.Response(status, request=request)
            raise httpx.HTTPStatusError(str(error), request=request, response=response) from error
        if isinstance(error, (RuntimeError, OSError, httpx.HTTPError)):
            raise
        raise RuntimeError("Alice ART не нарисовал картинку") from error
    return _image_bytes(result)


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
    job = cloud_job(prompt, has_image=bool(image_base64), criterion=criterion)
    source = prompt if not context else f"{prompt}\n\nКонтекст: {context}"
    if image_base64 and job != "photo-tasks":
        try:
            seen = cloud_page_text(image_base64)
            steps.append(f"vision:{VISION_MODEL}")
        except (RuntimeError, OSError, httpx.HTTPError, ValueError):
            seen = recognize(image_base64, image_mime or "jpeg")
            steps.append("ocr:handwritten")
        source = f"{source}\n\nТекст с фото:\n{seen}"
    found: list[str] = []
    if examples:
        found = nearest(source, examples, 2)
        steps.append("text-embeddings-v2")
    if job in ("check", "photo-check") or criterion:
        review_input = source
        if criterion:
            review_input += f"\n\nКритерий:\n{criterion}"
        if found:
            review_input += "\n\nПохожие примеры:\n" + "\n".join(found)
        verdict = complete_json(
            GRADING_MODEL,
            load_prompt("assist.criterion-review"),
            review_input,
            1500,
            reasoning="medium",
            temperature=0,
        )
        steps.append(GRADING_MODEL)
        items = error_items(verdict)
        title = "Разбор работы"
    else:
        answer = complete_model(
            TASK_MODEL,
            load_prompt("assist.teacher"),
            source,
            1500,
        )
        steps.append("qwen3.6-35b")
        items = lines(answer)
        title = "Ответ помощника"
    if exercises:
        picked = complete_model(
            DRILL_MODEL,
            load_prompt("assist.pick-exercises"),
            f"{source}\n\nУпражнения:\n" + "\n".join(exercises),
            800,
        )
        steps.append("aliceai-llm-flash")
        items = [*items, *lines(picked)]
    return {"title": title, "items": items, "provider": "yandex", "steps": steps}
