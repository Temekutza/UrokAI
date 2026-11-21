from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path

from docx import Document
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE
from pptx.util import Emu, Inches, Pt
from pypdf import PdfReader

from fallback import chain
from ollama import ollama_text
from yandex import complete_model

INK = RGBColor(0x10, 0x11, 0x25)
TEAL = RGBColor(0x28, 0x6F, 0x69)
MINT = RGBColor(0xB7, 0xE6, 0xE2)
PAPER = RGBColor(0xF7, 0xF5, 0xFB)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
MUTED = RGBColor(0x32, 0x2E, 0x48)

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}
TEXT_SUFFIXES = {".txt", ".md", ".csv"}

INSTRUCTION = (
    "Обнови устаревшие факты по заданию пользователя. "
    "Сохрани почти весь текст: абзацы, имена, даты, цитаты и примеры. "
    "Не сжимай слайд до двух коротких тезисов и не выкидывай фото из исходного файла — их добавит программа. "
    "Новые картинки не обещай и не описывай: программа их не рисует. "
    "Верни только JSON без markdown: "
    '{"title":"название","slides":[{"title":"заголовок","body":"полный текст слайда"}]} . '
    "Число слайдов равно числу блоков. Пиши по-русски."
)


@dataclass
class DeckSlide:
    title: str
    body: str
    images: list[bytes] = field(default_factory=list)


def build_presentation(mode: str, instruction: str, files: list[tuple[str, bytes]]) -> tuple[bytes, str]:
    slides: list[DeckSlide] = []
    for name, data in files:
        slides.extend(read_slides(name, data))
    slides = [slide for slide in slides if slide.title or slide.body or slide.images]
    if not slides:
        raise ValueError("В файлах нет текста и изображений")
    slides = _paginate(slides)
    updated = refresh_copy(mode, instruction, slides)
    title = updated[0].title if updated else "Презентация"
    return render_deck(title, updated, from_files=True), title


def read_slides(name: str, data: bytes) -> list[DeckSlide]:
    suffix = Path(name or "").suffix.lower()
    if suffix == ".pptx":
        return _pptx_slides(data)
    if suffix == ".docx":
        return _docx_slides(name, data)
    if suffix == ".pdf":
        return _pdf_slides(data)
    if suffix in TEXT_SUFFIXES:
        return _text_slides(Path(name).stem, _decode(data))
    if suffix in IMAGE_SUFFIXES:
        return [DeckSlide(Path(name).stem or "Фото", "", [_jpeg(data)])]
    raise ValueError("Нужен PDF, PPTX, DOCX, TXT или изображение")


def refresh_copy(mode: str, instruction: str, slides: list[DeckSlide]) -> list[DeckSlide]:
    if mode == "local" or not instruction.strip():
        return slides
    batch = slides[:12]
    material = "\n\n".join(
        f"Слайд {index}. {slide.title}\n{slide.body[:1800]}"
        for index, slide in enumerate(batch, start=1)
        if slide.body or slide.title
    )
    user = f"Задание:\n{instruction}\n\nБлоки:\n{material}"
    for candidate in [item for item in chain(mode) if item != "local"]:
        try:
            if candidate == "yandex":
                raw = complete_model("qwen3.6-35b-a3b", INSTRUCTION, user, 4000)
            else:
                raw = ollama_text(INSTRUCTION, user[:1600], 900)
            _title, rewritten = parse_deck(raw)
        except Exception:
            continue
        return _merge_slides(slides, rewritten)
    return slides


def _merge_slides(slides: list[DeckSlide], rewritten: list[tuple[str, str]]) -> list[DeckSlide]:
    merged: list[DeckSlide] = []
    for index, slide in enumerate(slides):
        if index >= len(rewritten):
            merged.append(slide)
            continue
        new_title, new_body = rewritten[index]
        if len(new_body) < int(len(slide.body) * 0.7):
            new_body = slide.body
        merged.append(DeckSlide(new_title or slide.title, new_body, slide.images))
    return merged


def parse_deck(raw: str) -> tuple[str, list[tuple[str, str]]]:
    text = raw.strip()
    if "```" in text:
        text = text.split("```", 1)[-1]
        text = text.rsplit("```", 1)[0]
        if text.startswith("json"):
            text = text[4:]
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("Модель не вернула презентацию")
    data = json.loads(text[start : end + 1])
    title = str(data.get("title") or "Презентация").strip()
    slides: list[tuple[str, str]] = []
    for slide in data.get("slides") or []:
        if not isinstance(slide, dict):
            continue
        heading = str(slide.get("title") or "").strip() or "Слайд"
        body = str(slide.get("body") or "").strip()
        if not body:
            points = [str(point).strip() for point in slide.get("points") or [] if str(point).strip()]
            body = "\n".join(points)
        slides.append((heading, body))
    if not slides:
        raise ValueError("В презентации нет слайдов")
    return title[:140], slides


_PICTURE_CLAIM = re.compile(
    r"(?iu)(?:^|(?<=[\s«\"'(\[]))с\s+(?:картинк\w*|изображени\w*|иллюстраци\w*|фотографи\w*)"
)


def drop_picture_claim(text: str) -> str:
    cleaned = _PICTURE_CLAIM.sub("", text)
    cleaned = re.sub(r"[«\"']\s*[»\"']", "", cleaned)
    cleaned = re.sub(r"\s+([»\"'])", r"\1", cleaned)
    cleaned = re.sub(r"([«\"'])\s+", r"\1", cleaned)
    return " ".join(cleaned.split()).strip(" -—:.,")


def slides_from_payload(raw: str) -> tuple[str, list[DeckSlide]]:
    text = raw.strip()
    if not text:
        raise ValueError("В презентации нет слайдов")
    if text.startswith("["):
        text = '{"title":"Презентация","slides":' + text + "}"
    title, pairs = parse_deck(text)
    title = drop_picture_claim(title) or "Презентация"
    deck = [DeckSlide(heading, body) for heading, body in pairs if heading or body]
    if not deck:
        raise ValueError("В презентации нет слайдов")
    return title, deck


def render_deck(
    title: str,
    slides: list[DeckSlide] | list[tuple[str, list[str]]],
    *,
    from_files: bool = False,
) -> bytes:
    normalized = [_as_slide(slide) for slide in slides]
    has_images = any(slide.images for slide in normalized)
    if has_images:
        note = "Текст и изображения из исходных файлов"
    elif from_files:
        note = "Текст из исходных файлов"
    else:
        note = "Текст урока"
    presentation = Presentation()
    presentation.slide_width = Inches(13.333)
    presentation.slide_height = Inches(7.5)
    blank = presentation.slide_layouts[6]
    _cover(presentation, blank, title, note)
    for index, slide in enumerate(normalized, start=1):
        _content(presentation, blank, slide, index, len(normalized))
    output = BytesIO()
    presentation.save(output)
    return output.getvalue()


def _as_slide(slide: DeckSlide | tuple[str, list[str]]) -> DeckSlide:
    if isinstance(slide, DeckSlide):
        return slide
    heading, points = slide
    return DeckSlide(heading, "\n".join(points))


def _paginate(slides: list[DeckSlide]) -> list[DeckSlide]:
    pages: list[DeckSlide] = []
    for slide in slides:
        chunks = _chunks(slide.body, 1500)
        if not chunks:
            pages.append(slide)
            continue
        for index, chunk in enumerate(chunks):
            heading = slide.title if index == 0 else f"{slide.title} ({index + 1})"
            pages.append(DeckSlide(heading, chunk, slide.images if index == 0 else []))
    return pages


def _chunks(text: str, limit: int) -> list[str]:
    text = text.strip()
    if not text:
        return []
    if len(text) <= limit:
        return [text]
    parts: list[str] = []
    current = ""
    for paragraph in text.split("\n"):
        piece = paragraph.strip()
        if not piece:
            continue
        while len(piece) > limit:
            parts.append(piece[:limit].strip())
            piece = piece[limit:].strip()
        if current and len(current) + len(piece) + 1 > limit:
            parts.append(current)
            current = piece
        else:
            current = f"{current}\n{piece}".strip()
    if current:
        parts.append(current)
    return parts


def _pptx_slides(data: bytes) -> list[DeckSlide]:
    presentation = Presentation(BytesIO(data))
    slides: list[DeckSlide] = []
    for number, slide in enumerate(presentation.slides, start=1):
        texts: list[str] = []
        images: list[bytes] = []
        _walk_shapes(slide.shapes, texts, images)
        title, body = _split_text(texts, f"Слайд {number}")
        slides.append(DeckSlide(title, body, images[:4]))
    return slides


def _walk_shapes(shapes, texts: list[str], images: list[bytes]) -> None:
    for shape in shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            _walk_shapes(shape.shapes, texts, images)
            continue
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE and len(images) < 4:
            try:
                images.append(_jpeg(shape.image.blob))
            except Exception:
                continue
        if getattr(shape, "has_text_frame", False):
            text = shape.text_frame.text.strip()
            if text:
                texts.append(text)


def _docx_slides(name: str, data: bytes) -> list[DeckSlide]:
    document = Document(BytesIO(data))
    paragraphs = [paragraph.text.strip() for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                paragraphs.append(" | ".join(cells))
    images = []
    for relation in document.part.rels.values():
        if "image" in relation.reltype and len(images) < 8:
            try:
                images.append(_jpeg(relation.target_part.blob))
            except Exception:
                continue
    slides = _text_slides(Path(name).stem, "\n".join(paragraphs))
    if not slides:
        slides = [DeckSlide(Path(name).stem or "Документ", "")]
    for index, image in enumerate(images):
        if index < len(slides):
            slides[index].images.append(image)
        else:
            slides.append(DeckSlide(f"Изображение {index + 1}", "", [image]))
    return slides


def _pdf_slides(data: bytes) -> list[DeckSlide]:
    reader = PdfReader(BytesIO(data))
    slides: list[DeckSlide] = []
    for number, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        images: list[bytes] = []
        for image in getattr(page, "images", []):
            blob = getattr(image, "data", None)
            if blob and len(images) < 3:
                try:
                    images.append(_jpeg(blob))
                except Exception:
                    continue
        title, body = _split_text([text] if text else [], f"Страница {number}")
        if body or images:
            slides.append(DeckSlide(title, body, images))
    return slides


def _text_slides(stem: str, text: str) -> list[DeckSlide]:
    blocks = [block.strip() for block in text.split("\n\n") if block.strip()]
    if not blocks:
        return []
    slides: list[DeckSlide] = []
    bucket: list[str] = []
    size = 0
    for block in blocks:
        if bucket and size + len(block) > 1200:
            slides.append(_block_slide(stem, bucket, len(slides) + 1))
            bucket = [block]
            size = len(block)
        else:
            bucket.append(block)
            size += len(block)
    if bucket:
        slides.append(_block_slide(stem, bucket, len(slides) + 1))
    return slides


def _block_slide(stem: str, blocks: list[str], number: int) -> DeckSlide:
    first = blocks[0].splitlines()[0].strip()
    title = first if len(first) <= 80 else f"{stem} {number}"
    body = "\n".join(blocks)
    if title == first and "\n" not in body:
        body = body
    elif title == first:
        rest = body.split("\n", 1)
        body = rest[1] if len(rest) > 1 else body
    return DeckSlide(title, body)


def _split_text(texts: list[str], fallback: str) -> tuple[str, str]:
    if not texts:
        return fallback, ""
    if len(texts) == 1 and "\n" in texts[0]:
        head, tail = texts[0].split("\n", 1)
        return head.strip()[:120] or fallback, tail.strip()
    if len(texts) == 1:
        return fallback, texts[0]
    return texts[0][:120], "\n".join(texts[1:])


def _decode(data: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1251"):
        try:
            return data.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
    raise ValueError("Текстовый файл пустой или в неизвестной кодировке")


def _jpeg(data: bytes) -> bytes:
    image = Image.open(BytesIO(data))
    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    image.thumbnail((1400, 1400))
    output = BytesIO()
    image.save(output, format="JPEG", quality=86)
    return output.getvalue()


def _fill(shape, color: RGBColor) -> None:
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()


def _run(paragraph, text: str, size: int, color: RGBColor, bold: bool = False) -> None:
    run = paragraph.add_run()
    run.text = text
    run.font.name = "Calibri"
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color


def _cover(presentation: Presentation, layout, title: str, cover_note: str) -> None:
    slide = presentation.slides.add_slide(layout)
    background = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(0), Emu(0), presentation.slide_width, presentation.slide_height)
    _fill(background, PAPER)
    panel = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(0), Emu(0), Inches(6.1), presentation.slide_height)
    _fill(panel, TEAL)
    box = slide.shapes.add_textbox(Inches(0.55), Inches(2.15), Inches(5.1), Inches(2.8))
    frame = box.text_frame
    frame.word_wrap = True
    _run(frame.paragraphs[0], title, 36, WHITE, True)
    side = slide.shapes.add_textbox(Inches(6.7), Inches(2.5), Inches(5.8), Inches(2.2))
    side.text_frame.word_wrap = True
    _run(side.text_frame.paragraphs[0], "Материал урока", 28, INK, True)
    note = side.text_frame.add_paragraph()
    note.space_before = Pt(12)
    _run(note, cover_note, 16, MUTED)
    mark = slide.shapes.add_textbox(Inches(6.7), Inches(6.45), Inches(4), Inches(0.4))
    _run(mark.text_frame.paragraphs[0], "UrokAI", 16, TEAL, True)


def _content(presentation: Presentation, layout, slide_data: DeckSlide, index: int, total: int) -> None:
    slide = presentation.slides.add_slide(layout)
    background = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(0), Emu(0), presentation.slide_width, presentation.slide_height)
    _fill(background, PAPER)
    header = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(0), Emu(0), presentation.slide_width, Inches(1.25))
    _fill(header, TEAL)
    title_box = slide.shapes.add_textbox(Inches(0.5), Inches(0.28), Inches(12.2), Inches(0.8))
    title_box.text_frame.word_wrap = True
    _run(title_box.text_frame.paragraphs[0], slide_data.title, 26, WHITE, True)
    has_images = bool(slide_data.images)
    body = slide.shapes.add_textbox(Inches(0.5), Inches(1.55), Inches(7.3 if has_images else 12.2), Inches(5.2))
    frame = body.text_frame
    frame.word_wrap = True
    paragraphs = [line.strip() for line in slide_data.body.splitlines() if line.strip()] or [""]
    size = 18 if len(slide_data.body) < 700 else 15 if len(slide_data.body) < 1200 else 13
    for number, line in enumerate(paragraphs):
        paragraph = frame.paragraphs[0] if number == 0 else frame.add_paragraph()
        paragraph.space_after = Pt(8)
        _run(paragraph, line, size, MUTED)
    left = Inches(8.15)
    top = Inches(1.55)
    for image in slide_data.images[:3]:
        stream = BytesIO(image)
        stream.seek(0)
        picture = slide.shapes.add_picture(stream, left, top, width=Inches(4.6))
        if picture.height > Inches(4.5):
            scale = Inches(4.5) / picture.height
            picture.height = Inches(4.5)
            picture.width = int(picture.width * scale)
        top = picture.top + picture.height + Inches(0.15)
        if top > Inches(6.3):
            break
    footer = slide.shapes.add_textbox(Inches(0.5), Inches(6.95), Inches(12.2), Inches(0.35))
    _run(footer.text_frame.paragraphs[0], f"UrokAI    {index} / {total}", 12, TEAL, True)
