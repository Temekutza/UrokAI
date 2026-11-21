from __future__ import annotations

import base64
from io import BytesIO
from pathlib import Path

from docx import Document
from PIL import Image
from pptx import Presentation
from pypdf import PdfReader

from prompt_catalog import prompt as load_prompt
from yandex import cloud_page_text, recognize

MAX_BYTES = 20 * 1024 * 1024
MAX_OCR_IMAGES = 8

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}
TEXT_SUFFIXES = {".txt", ".md", ".csv"}


def read_document(filename: str, data: bytes, prefer: str = "yandex") -> dict[str, object]:
    if not data:
        raise ValueError("Файл пустой")
    if len(data) > MAX_BYTES:
        raise ValueError("Файл больше 20 МБ")
    suffix = Path(filename or "").suffix.lower()
    if suffix == ".pdf":
        return _pdf(data, prefer)
    if suffix == ".docx":
        return _docx(data)
    if suffix == ".pptx":
        return _pptx(data)
    if suffix in TEXT_SUFFIXES:
        return {"kind": "text", "text": _decode(data), "steps": ["text"]}
    if suffix in IMAGE_SUFFIXES:
        try:
            text, step = _ocr_image(data, suffix, prefer)
        except Exception:
            return {"kind": "image", "text": "", "steps": ["ocr:failed"]}
        return {"kind": "image", "text": text, "steps": [step]}
    raise ValueError("Нужен PDF, PPTX, DOCX, TXT или изображение JPEG, PNG, WEBP, GIF, BMP, TIFF")


def _decode(data: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1251"):
        try:
            text = data.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
        if text:
            return text
    raise ValueError("Текстовый файл пустой или в неизвестной кодировке")


def _docx(data: bytes) -> dict[str, object]:
    document = Document(BytesIO(data))
    parts = [paragraph.text.strip() for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))
    if not parts:
        raise ValueError("В DOCX нет текста")
    return {"kind": "docx", "text": "\n".join(parts), "steps": ["docx"]}


def _pptx(data: bytes) -> dict[str, object]:
    presentation = Presentation(BytesIO(data))
    parts: list[str] = []
    for number, slide in enumerate(presentation.slides, start=1):
        lines: list[str] = []
        for shape in slide.shapes:
            if not getattr(shape, "has_text_frame", False):
                continue
            text = shape.text_frame.text.strip()
            if text:
                lines.append(text)
        if lines:
            parts.append(f"Слайд {number}\n" + "\n".join(lines))
    if not parts:
        raise ValueError("В презентации нет текста")
    return {"kind": "pptx", "text": "\n\n".join(parts), "steps": ["pptx"]}


def _pdf(data: bytes, prefer: str = "yandex") -> dict[str, object]:
    reader = PdfReader(BytesIO(data))
    pages: list[str] = []
    images: list[bytes] = []
    for page in reader.pages:
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(text)
        if len(images) >= MAX_OCR_IMAGES:
            continue
        for image in getattr(page, "images", []):
            if len(images) >= MAX_OCR_IMAGES:
                break
            blob = getattr(image, "data", None)
            if blob:
                images.append(blob)
    steps = ["pdf"]
    chunks = pages
    if images and len("\n".join(pages)) < 40:
        for blob in images:
            try:
                recognized, step = _ocr_image(blob, ".jpg", prefer)
            except Exception:
                steps.append("ocr:failed")
                continue
            chunks.append(recognized)
            if step not in steps:
                steps.append(step)
    text = "\n\n".join(part for part in chunks if part.strip())
    if not text:
        return {"kind": "pdf", "text": "", "steps": [*steps, "ocr:failed"]}
    return {"kind": "pdf", "text": text, "steps": steps}


def photo_text(data: bytes, mime: str, prefer: str = "yandex") -> str:
    text, _step = _ocr_image(data, ".png" if mime.lower() == "png" else ".jpg", prefer)
    return text


def _ocr_image(data: bytes, suffix: str, prefer: str = "yandex") -> tuple[str, str]:
    mime, payload = _png_or_jpeg(data, suffix)
    encoded = base64.b64encode(payload).decode("ascii")
    if prefer == "ollama":
        order = ("vision", "yandex")
    elif prefer == "yandex":
        order = ("cloud", "yandex", "vision")
    else:
        order = ("yandex", "vision")
    last: Exception | None = None
    for name in order:
        try:
            if name == "cloud":
                text = cloud_page_text(encoded)
            elif name == "vision":
                text = _vision_text(encoded, mime)
            else:
                text = recognize(encoded, mime)
        except Exception as error:
            last = error
            continue
        if text.strip():
            if name == "cloud":
                step = "vision:qwen3.6-35b-a3b"
            elif name == "vision":
                step = "ocr:vision"
            else:
                step = "ocr:handwritten"
            return text.strip(), step
    raise RuntimeError(str(last) if last else "Фото не прочиталось")


def _vision_text(encoded: str, mime: str) -> str:
    from nodes import recognize as vision

    body = vision(encoded, mime, load_prompt("documents.verbatim"))
    chunks: list[str] = []
    direct = body.get("text")
    if isinstance(direct, str):
        chunks.append(direct)
    tasks = body.get("tasks")
    if isinstance(tasks, list):
        for task in tasks:
            if not isinstance(task, dict):
                continue
            for key in ("recognized_text", "text"):
                value = task.get(key)
                if isinstance(value, str) and value.strip():
                    chunks.append(value.strip())
    text = "\n".join(dict.fromkeys(part.strip() for part in chunks if part.strip()))
    if not text:
        raise RuntimeError("Узел зрения не прочитал текст")
    return text


def _png_or_jpeg(data: bytes, suffix: str) -> tuple[str, bytes]:
    if suffix in {".jpg", ".jpeg"}:
        return "jpeg", data
    if suffix == ".png":
        return "png", data
    image = Image.open(BytesIO(data))
    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    output = BytesIO()
    image.save(output, format="PNG")
    return "png", output.getvalue()
