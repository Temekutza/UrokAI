from __future__ import annotations

import hashlib
import unicodedata
import zlib
import zipfile
from pathlib import Path

from features.edu_import.encoding import display_name, recover_name
from features.edu_import.limits import EXECUTABLE_EXTENSIONS, MAX_ENTRIES
from features.edu_import.safety import UnsafePath, normalize_relative
from features.edu_import.zipwalk import LocalEntry, walk_local
from features.edu_import.content import mime_for

OUTER_ID = "obrazovanie"


def _entry_id(parent: str, raw: bytes, crc: int, size: int) -> str:
    digest = hashlib.sha256()
    digest.update(parent.encode())
    digest.update(b"\0")
    digest.update(raw)
    digest.update(f"\0{crc}\0{size}".encode())
    return digest.hexdigest()[:20]


def _crc_file(path: Path) -> int:
    crc = 0
    with path.open("rb") as handle:
        while True:
            block = handle.read(1024 * 1024)
            if not block:
                break
            crc = zlib.crc32(block, crc)
    return crc & 0xFFFFFFFF


def _extension(name: str) -> str:
    base = name.rstrip("/").split("/")[-1]
    if base.startswith(".") and base.count(".") == 1:
        return ""
    return base.rsplit(".", 1)[-1].lower() if "." in base else ""


def _suspicious(path: str, extension: str, complete: bool, error: str) -> str:
    base = path.replace("\\", "/").rstrip("/").split("/")[-1]
    if not complete:
        return error or "incomplete"
    if "__MACOSX" in path or base == ".DS_Store" or base.startswith("._"):
        return "apple-metadata"
    if extension in EXECUTABLE_EXTENSIONS:
        return "executable"
    return ""


def _row(
    *,
    parent: str,
    raw: bytes,
    utf8_flag: bool,
    method: int,
    flag: int,
    crc: int,
    compressed: int,
    uncompressed: int,
    depth: int,
    complete: bool,
    error: str,
    container: str,
    zip_member: str = "",
    cache_path: str = "",
    data_offset: int = 0,
    header_offset: int = 0,
) -> dict[str, object]:
    decision = recover_name(raw, utf8_flag)
    shown = display_name(decision)
    is_dir = shown.endswith("/") or (uncompressed == 0 and shown.endswith("/"))
    try:
        normalized = normalize_relative(shown.rstrip("/")) + ("/" if is_dir else "")
        path_problem = ""
    except UnsafePath as exc:
        normalized = ""
        path_problem = str(exc)
    filename = shown.rstrip("/").split("/")[-1]
    extension = "" if is_dir else _extension(filename)
    problem = path_problem or _suspicious(shown, extension, complete, error)
    status = "skipped" if is_dir or problem else "pending"
    if not complete:
        status = "failed"
    return {
        "archive_id": parent,
        "entry_id": _entry_id(parent, raw, crc, uncompressed),
        "original_archive_path": decision.original,
        "proposed_normalized_path": normalized,
        "original_filename": decision.original.rstrip("/").split("/")[-1],
        "normalized_filename": filename,
        "extension": extension,
        "detected_mime": "inode/directory" if is_dir else mime_for(extension),
        "compressed_size": compressed,
        "uncompressed_size": uncompressed,
        "archive_crc": crc,
        "content_sha256": None,
        "depth": depth,
        "parent_archive_id": None if parent == OUTER_ID else parent,
        "encoding_status": decision.confidence,
        "encoding_hypothesis": decision.hypothesis,
        "encoding_action": decision.action,
        "encoding_reason": decision.reason,
        "proposed_name": decision.proposed,
        "processing_status": status,
        "problem": problem,
        "is_dir": is_dir,
        "complete": complete,
        "method": method,
        "flag": flag,
        "container": container,
        "zip_member": zip_member,
        "cache_path": cache_path,
        "data_offset": data_offset,
        "header_offset": header_offset,
    }


def _cache_for(entry: LocalEntry, shown: str, cache_dir: Path) -> str:
    if not entry.complete or not shown.lower().endswith(".zip"):
        return ""
    target = unicodedata.normalize("NFC", shown.rstrip("/").split("/")[-1])
    if not cache_dir.is_dir():
        return ""
    for candidate in cache_dir.iterdir():
        if not candidate.is_file() or unicodedata.normalize("NFC", candidate.name) != target:
            continue
        if candidate.stat().st_size != entry.uncompressed_size:
            return ""
        if _crc_file(candidate) != (entry.crc & 0xFFFFFFFF):
            return ""
        return str(candidate)
    return ""


def build_inventory(archive: Path, cache_dir: Path) -> dict[str, object]:
    outer_entries = walk_local(archive)
    rows: list[dict[str, object]] = []
    nested_open = 0
    for entry in outer_entries:
        if len(rows) >= MAX_ENTRIES:
            break
        row = _row(
            parent=OUTER_ID,
            raw=entry.name_bytes,
            utf8_flag=bool(entry.flag & 0x800),
            method=entry.method,
            flag=entry.flag,
            crc=entry.crc,
            compressed=entry.compressed_size,
            uncompressed=entry.uncompressed_size,
            depth=entry.name_bytes.count(b"/") + (0 if entry.name_bytes.endswith(b"/") else 1),
            complete=entry.complete,
            error=entry.error,
            container=str(archive),
            data_offset=entry.data_offset,
            header_offset=entry.header_offset,
        )
        shown = str(row["proposed_name"])
        cache = _cache_for(entry, shown, cache_dir)
        row["cache_path"] = cache
        row["cache_crc_matched"] = bool(cache)
        rows.append(row)
        if not cache or nested_open >= 8:
            continue
        nested_open += 1
        with zipfile.ZipFile(cache) as nested:
            for info in nested.infolist():
                if len(rows) >= MAX_ENTRIES:
                    break
                flagged = bool(info.flag_bits & 0x800)
                raw = info.filename.encode("utf-8" if flagged else "cp437")
                child = _row(
                    parent=str(row["entry_id"]),
                    raw=raw,
                    utf8_flag=flagged,
                    method=info.compress_type,
                    flag=info.flag_bits,
                    crc=info.CRC,
                    compressed=info.compress_size,
                    uncompressed=info.file_size,
                    depth=int(row["depth"]) + info.filename.count("/") + (0 if info.is_dir() else 1),
                    complete=True,
                    error="",
                    container=cache,
                    zip_member=info.filename,
                    cache_path=cache,
                )
                child["cache_crc_matched"] = True
                rows.append(child)
    files = [row for row in rows if not row["is_dir"]]
    directories = [row for row in rows if row["is_dir"]]
    extensions: dict[str, int] = {}
    uncompressed = compressed = 0
    for row in files:
        uncompressed += int(row["uncompressed_size"])
        compressed += int(row["compressed_size"])
        extensions[str(row["extension"] or "(none)")] = extensions.get(str(row["extension"] or "(none)"), 0) + 1
    largest = sorted(files, key=lambda row: int(row["uncompressed_size"]), reverse=True)[:15]
    duplicates: dict[tuple[int, int], list[str]] = {}
    for row in files:
        if not row["complete"] or not int(row["uncompressed_size"]):
            continue
        key = (int(row["archive_crc"]), int(row["uncompressed_size"]))
        duplicates.setdefault(key, []).append(str(row["proposed_normalized_path"] or row["original_archive_path"]))
    duplicate_groups = [
        {"crc": crc, "size": size, "paths": paths}
        for (crc, size), paths in duplicates.items() if len(paths) > 1
    ]
    return {
        "archive_path": str(archive),
        "archive_bytes": archive.stat().st_size,
        "central_directory": False,
        "zip64": False,
        "note": "Внешний архив записан потоком локальных заголовков и data descriptor без EOCD. Python zipfile его не открывает.",
        "counts": {
            "entries": len(rows),
            "files": len(files),
            "directories": len(directories),
            "uncompressed_bytes": uncompressed,
            "compressed_bytes": compressed,
            "nested_archives_opened": nested_open,
            "incomplete": sum(1 for row in rows if not row["complete"]),
            "suspicious": sum(1 for row in rows if row["problem"]),
        },
        "extensions": dict(sorted(extensions.items(), key=lambda item: item[1], reverse=True)),
        "largest": [
            {"path": row["proposed_normalized_path"], "uncompressed_size": row["uncompressed_size"], "compressed_size": row["compressed_size"]}
            for row in largest
        ],
        "duplicate_crc_groups": duplicate_groups,
        "entries": rows,
    }
