from __future__ import annotations

import re
import shutil
import struct
import subprocess
import zipfile
from pathlib import Path
from xml.etree import ElementTree

_MIME = {
    "pdf": "application/pdf",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "gif": "image/gif",
    "webp": "image/webp",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "txt": "text/plain",
    "zip": "application/zip",
}


def mime_for(extension: str) -> str:
    return _MIME.get(extension.lower(), "application/octet-stream")


def _jpeg(data: bytes) -> dict[str, object]:
    if not data.startswith(b"\xff\xd8"):
        return {}
    offset = 2
    orientation = None
    size: dict[str, object] = {}
    while offset + 4 < len(data):
        if data[offset] != 0xFF:
            offset += 1
            continue
        marker = data[offset + 1]
        if marker in {0xD8, 0xD9}:
            offset += 2
            continue
        if offset + 4 > len(data):
            break
        length = struct.unpack_from(">H", data, offset + 2)[0]
        if marker == 0xE1 and data[offset + 4:offset + 10] == b"Exif\x00\x00":
            orientation = _exif_orientation(data[offset + 10:offset + 2 + length])
        if marker in {0xC0, 0xC1, 0xC2} and offset + 9 < len(data):
            height, width = struct.unpack_from(">HH", data, offset + 5)
            size = {"width": width, "height": height, "orientation": orientation}
            break
        if length < 2:
            break
        offset += 2 + length
    if size and orientation:
        size["orientation"] = orientation
    return size


def _exif_orientation(blob: bytes) -> int | None:
    if len(blob) < 8:
        return None
    order = "<" if blob[:2] == b"II" else ">" if blob[:2] == b"MM" else ""
    if not order:
        return None
    offset = struct.unpack_from(order + "I", blob, 4)[0]
    if offset + 2 > len(blob):
        return None
    count = struct.unpack_from(order + "H", blob, offset)[0]
    cursor = offset + 2
    for _ in range(count):
        if cursor + 12 > len(blob):
            return None
        tag, _typ, _n, value = struct.unpack_from(order + "HHII", blob, cursor)
        if tag == 0x0112:
            return int(value & 0xFFFF)
        cursor += 12
    return None


def _png(data: bytes) -> dict[str, object]:
    if not data.startswith(b"\x89PNG\r\n\x1a\n") or len(data) < 24:
        return {}
    width, height = struct.unpack_from(">II", data, 16)
    return {"width": width, "height": height}


def image_info(data: bytes) -> dict[str, object]:
    if data.startswith(b"\xff\xd8"):
        return {"format": "jpeg", **_jpeg(data)}
    if data.startswith(b"\x89PNG"):
        return {"format": "png", **_png(data)}
    return {}


def docx_text(data: bytes, limit: int = 8000) -> dict[str, object]:
    import io

    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        return {"text": "", "status": "failed", "macros": False}
    names = set(archive.namelist())
    macros = "word/vbaProject.bin" in names
    if "word/document.xml" not in names:
        return {"text": "", "status": "failed", "macros": macros}
    xml = archive.read("word/document.xml")
    try:
        root = ElementTree.fromstring(xml)
    except ElementTree.ParseError:
        return {"text": "", "status": "failed", "macros": macros}
    chunks: list[str] = []
    for node in root.iter():
        if node.tag.endswith("}t") and node.text:
            chunks.append(node.text)
        elif node.tag.endswith("}p"):
            chunks.append("\n")
    text = re.sub(r"\n{3,}", "\n\n", "".join(chunks)).strip()
    if text:
        return {"text": text[:limit], "status": "extracted", "macros": macros, "truncated": len(text) > limit}
    if any(name.startswith("word/media/") for name in names):
        return {"text": "", "status": "scanned", "macros": macros}
    return {"text": "", "status": "empty", "macros": macros}


def pdf_info(path: Path, page_budget: list[int]) -> dict[str, object]:
    info = shutil.which("pdfinfo")
    text_tool = shutil.which("pdftotext")
    if not info or not text_tool:
        return {"status": "deferred", "reason": "pdfinfo или pdftotext не установлены", "pages": None, "text": ""}
    meta = subprocess.run([info, str(path)], capture_output=True, text=True, timeout=20, check=False)
    pages = None
    producer = ""
    for line in meta.stdout.splitlines():
        if line.startswith("Pages:"):
            pages = int(line.split(":", 1)[1].strip() or "0")
        if line.startswith("Producer:") or line.startswith("Creator:"):
            producer += " " + line.split(":", 1)[1].strip()
    remaining = page_budget[1] - page_budget[0]
    take = min(pages or 1, remaining, 10)
    if take < 1:
        return {"status": "deferred", "reason": "исчерпан лимит страниц пилота", "pages": pages, "text": "", "producer": producer.strip()}
    page_budget[0] += take
    extracted = subprocess.run(
        [text_tool, "-f", "1", "-l", str(take), "-q", str(path), "-"],
        capture_output=True, text=True, timeout=30, check=False,
    )
    text = extracted.stdout.strip()
    scanned = len(re.sub(r"\s+", "", text)) < 40 or "scan" in producer.casefold()
    status = "scanned" if scanned and len(re.sub(r"\s+", "", text)) < 40 else "extracted" if text else "scanned"
    return {"status": status, "pages": pages, "text": "" if status == "scanned" else text[:8000], "producer": producer.strip()}


def legacy_office(data: bytes) -> dict[str, object]:
    if data.startswith(b"\xd0\xcf\x11\xe0"):
        return {"status": "deferred", "reason": "старый формат OLE, макросы и конвертация на пилоте не запускаются", "text": ""}
    return {"status": "failed", "reason": "файл не похож на документ OLE", "text": ""}
