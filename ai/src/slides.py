from __future__ import annotations

import html
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

import httpx
from docx import Document
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE
from pptx.util import Emu, Inches, Pt
from pypdf import PdfReader

from diffusion import diffusion_images
from fallback import chain
from ollama import ollama_text
from prompt_catalog import prompt as load_prompt
from yandex import complete_model, draw

INK = RGBColor(0x10, 0x11, 0x25)
TEAL = RGBColor(0x28, 0x6F, 0x69)
MINT = RGBColor(0xB7, 0xE6, 0xE2)
PAPER = RGBColor(0xF7, 0xF5, 0xFB)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
MUTED = RGBColor(0x32, 0x2E, 0x48)

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}
TEXT_SUFFIXES = {".txt", ".md", ".csv"}


@dataclass
class DeckSlide:
    title: str
    body: str
    images: list[bytes] = field(default_factory=list)
    credits: list[str] = field(default_factory=list)


def build_presentation(
    mode: str,
    instruction: str,
    files: list[tuple[str, bytes]],
    *,
    pictures: bool = False,
    draw: bool = False,
) -> tuple[bytes, str]:
    slides: list[DeckSlide] = []
    for name, data in files:
        slides.extend(read_slides(name, data))
    slides = [slide for slide in slides if slide.title or slide.body or slide.images]
    if not slides:
        raise ValueError("В файлах нет текста и изображений")
    slides = _paginate(slides)
    updated = refresh_copy(mode, instruction, slides)
    source_images = any(slide.images for slide in updated)
    if pictures:
        updated = illustrate(updated, mode, draw=draw or wants_drawing(instruction))
        if getattr(illustrate, "source", ""):
            source_images = False
    title = updated[0].title if updated else "Презентация"
    return render_deck(title, updated, from_files=True, source_images=source_images), title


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
                raw = complete_model("qwen3.6-35b-a3b", load_prompt("documents.slides-refresh"), user, 4000)
            else:
                raw = ollama_text(load_prompt("documents.slides-refresh"), user[:1600], 900)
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
        merged.append(DeckSlide(new_title or slide.title, new_body, slide.images, list(slide.credits)))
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


_DRAW_REQUEST = re.compile(
    r"(?iu)(?:нарисуй\w*|сгенерир\w*)"
    r"|(?:сделай\w*|создай\w*)(?:\s+\w+){0,1}\s+(?:картинк\w*|иллюстрац\w*|изображен\w*)"
)
_COMMONS_API = "https://commons.wikimedia.org/w/api.php"
_COMMONS_AGENT = "UrokAI/1.0 (school presentation; educational)"
_BITMAP = {"image/jpeg", "image/png", "image/webp"}


def wants_drawing(prompt: str) -> bool:
    return bool(_DRAW_REQUEST.search(prompt))


def _art_prompt(slide: DeckSlide) -> str:
    subject = " ".join(f"{slide.title}. {slide.body}".split())[:320]
    return load_prompt("images.slide", subject=subject)[:500]


def _search_query(slide: DeckSlide) -> str:
    title = " ".join(slide.title.split())
    return (title or " ".join(slide.body.split()))[:80]


def illustrate(slides: list[DeckSlide], mode: str = "yandex", draw: bool = False) -> list[DeckSlide]:
    illustrate.source = ""
    targets = [index for index, slide in enumerate(slides) if not slide.images and (slide.title or slide.body)][:6]
    if not targets:
        return slides
    current = _generate(slides, targets, mode) if draw else slides
    remaining = [index for index in targets if index < len(current) and not current[index].images]
    if not remaining:
        return current
    return _from_commons(current, remaining)


def _generate(slides: list[DeckSlide], targets: list[int], mode: str) -> list[DeckSlide]:
    if mode not in ("ollama", "local") and os.environ.get("YANDEX_API_KEY", "").strip():
        painted = _paint(slides, targets, draw, min(4, len(targets)))
        if any(index < len(painted) and painted[index].images for index in targets):
            illustrate.source = "alice-art"
            return painted
    painted = _paint_local(slides, targets)
    if any(index < len(painted) and painted[index].images for index in targets):
        illustrate.source = "local-image"
    return painted


def _paint(slides: list[DeckSlide], targets: list[int], painter, workers: int) -> list[DeckSlide]:
    found: dict[int, bytes] = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(painter, _art_prompt(slides[index])): index for index in targets}
        for future in futures:
            index = futures[future]
            try:
                found[index] = _jpeg(future.result())
            except AssertionError:
                raise
            except Exception:
                continue
    return _with_found(slides, found)


def _paint_local(slides: list[DeckSlide], targets: list[int]) -> list[DeckSlide]:
    try:
        images = diffusion_images([_art_prompt(slides[index]) for index in targets])
    except AssertionError:
        raise
    except Exception:
        return slides
    found: dict[int, bytes] = {}
    for index, data in zip(targets, images):
        if not data:
            continue
        try:
            found[index] = _jpeg(data)
        except AssertionError:
            raise
        except Exception:
            continue
    return _with_found(slides, found)


def _with_found(
    slides: list[DeckSlide],
    found: dict[int, bytes],
    credits: dict[int, str] | None = None,
) -> list[DeckSlide]:
    if not found:
        return slides
    notes = credits or {}
    updated: list[DeckSlide] = []
    for index, slide in enumerate(slides):
        if index not in found:
            updated.append(slide)
            continue
        updated.append(DeckSlide(
            slide.title,
            slide.body,
            [*slide.images, found[index]],
            [*slide.credits, notes.get(index, "")],
        ))
    return updated


def _wikimedia_host(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host == "upload.wikimedia.org" or host == "commons.wikimedia.org"


def _meta_text(meta: dict, key: str) -> str:
    raw = meta.get(key)
    value = raw.get("value") if isinstance(raw, dict) else ""
    text = re.sub(r"<[^>]+>", " ", str(value or ""))
    return " ".join(html.unescape(text).split())


def _credit(meta: dict) -> str:
    artist = _meta_text(meta, "Artist") or _meta_text(meta, "Credit")
    license_name = _meta_text(meta, "LicenseShortName")
    parts = [part for part in (artist, license_name, "Wikimedia Commons") if part]
    return ", ".join(parts)[:120]


def commons_image(query: str) -> tuple[bytes, str] | None:
    text = " ".join(query.split())[:80]
    if len(text) < 2:
        return None
    headers = {"User-Agent": _COMMONS_AGENT}
    try:
        with httpx.Client(timeout=8, headers=headers, follow_redirects=True) as client:
            titles = _commons_titles(client, text)
            for page in _commons_pages(client, titles):
                try:
                    picked = _commons_pick(client, page)
                except AssertionError:
                    raise
                except Exception:
                    continue
                if picked:
                    return picked
    except AssertionError:
        raise
    except Exception:
        return None
    return None


def _commons_titles(client: httpx.Client, text: str) -> list[str]:
    response = client.get(
        _COMMONS_API,
        params={
            "action": "query",
            "list": "search",
            "srsearch": f"filetype:bitmap {text}",
            "srnamespace": "6",
            "srlimit": "5",
            "format": "json",
        },
    )
    response.raise_for_status()
    rows = (response.json().get("query") or {}).get("search") or []
    titles: list[str] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        title = str(row.get("title") or "").replace("|", " ").strip()
        if title:
            titles.append(title)
    return titles


def _commons_pages(client: httpx.Client, titles: list[str]) -> list[dict]:
    if not titles:
        return []
    response = client.get(
        _COMMONS_API,
        params={
            "action": "query",
            "titles": "|".join(titles[:5]),
            "prop": "imageinfo",
            "iiprop": "url|mime|extmetadata",
            "iiurlwidth": "960",
            "format": "json",
        },
    )
    response.raise_for_status()
    pages = (response.json().get("query") or {}).get("pages") or {}
    by_title = {
        str(page.get("title") or ""): page
        for page in pages.values()
        if isinstance(page, dict)
    }
    return [by_title[title] for title in titles if title in by_title]


def _commons_pick(client: httpx.Client, page: dict) -> tuple[bytes, str] | None:
    info = (page.get("imageinfo") or [None])[0]
    if not isinstance(info, dict):
        return None
    if str(info.get("mime") or "") not in _BITMAP:
        return None
    meta = info.get("extmetadata") if isinstance(info.get("extmetadata"), dict) else {}
    if _meta_text(meta, "Restrictions"):
        return None
    url = str(info.get("thumburl") or info.get("url") or "")
    if not url.startswith("https://") or not _wikimedia_host(url):
        return None
    downloaded = client.get(url)
    downloaded.raise_for_status()
    if not downloaded.content:
        return None
    return _jpeg(downloaded.content), _credit(meta)


def _from_commons(slides: list[DeckSlide], targets: list[int]) -> list[DeckSlide]:
    found: dict[int, bytes] = {}
    notes: dict[int, str] = {}
    with ThreadPoolExecutor(max_workers=min(4, len(targets))) as pool:
        futures = {pool.submit(commons_image, _search_query(slides[index])): index for index in targets}
        for future in futures:
            index = futures[future]
            try:
                picked = future.result()
            except AssertionError:
                raise
            except Exception:
                continue
            if not picked:
                continue
            data, credit = picked
            found[index] = data
            notes[index] = credit
    painted = _with_found(slides, found, notes)
    if found and not illustrate.source:
        illustrate.source = "wikimedia"
    return painted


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
    source_images: bool = True,
) -> bytes:
    normalized = [_as_slide(slide) for slide in slides]
    has_images = any(slide.images for slide in normalized)
    if has_images and from_files and not source_images:
        note = "Текст из исходных файлов и иллюстрации"
    elif has_images and from_files:
        note = "Текст и изображения из исходных файлов"
    elif has_images:
        note = "Текст урока и иллюстрации"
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
            pages.append(DeckSlide(
                heading,
                chunk,
                slide.images if index == 0 else [],
                list(slide.credits) if index == 0 else [],
            ))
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
    credits = list(slide_data.credits)
    for number, image in enumerate(slide_data.images[:3]):
        credit = credits[number].strip() if number < len(credits) else ""
        stream = BytesIO(image)
        stream.seek(0)
        picture = slide.shapes.add_picture(stream, left, top, width=Inches(4.6))
        limit = Inches(4.1) if credit else Inches(4.5)
        if picture.height > limit:
            scale = limit / picture.height
            picture.height = limit
            picture.width = int(picture.width * scale)
        top = picture.top + picture.height + Inches(0.05)
        if credit and top <= Inches(6.15):
            caption = slide.shapes.add_textbox(left, top, Inches(4.6), Inches(0.28))
            caption.text_frame.word_wrap = True
            _run(caption.text_frame.paragraphs[0], credit, 10, MUTED)
            top = caption.top + Inches(0.32)
        if top > Inches(6.3):
            break
    footer = slide.shapes.add_textbox(Inches(0.5), Inches(6.95), Inches(12.2), Inches(0.35))
    _run(footer.text_frame.paragraphs[0], f"UrokAI    {index} / {total}", 12, TEAL, True)
