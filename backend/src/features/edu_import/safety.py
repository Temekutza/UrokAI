from __future__ import annotations

import re
from pathlib import Path, PurePosixPath, PureWindowsPath

_RESERVED = {
    "con", "prn", "aux", "nul",
    *(f"com{i}" for i in range(1, 10)),
    *(f"lpt{i}" for i in range(1, 10)),
}
_BAD_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')


class UnsafePath(ValueError):
    pass


def _segments(name: str) -> list[str]:
    text = name.replace("\\", "/")
    if text.startswith("//") or text.startswith("\\\\"):
        raise UnsafePath("unc")
    windows = PureWindowsPath(text)
    if windows.drive or windows.anchor.startswith("\\\\"):
        raise UnsafePath("drive")
    posix = PurePosixPath(text)
    if posix.is_absolute():
        raise UnsafePath("absolute")
    parts: list[str] = []
    for part in posix.parts:
        if part in {"", "."}:
            continue
        if part == "..":
            raise UnsafePath("traversal")
        cleaned = _BAD_CHARS.sub("_", part).rstrip(" .")
        if not cleaned:
            raise UnsafePath("empty")
        stem = cleaned.split(".", 1)[0].casefold()
        if stem in _RESERVED:
            cleaned = f"_{cleaned}"
        parts.append(cleaned)
    if not parts:
        raise UnsafePath("empty")
    return parts


def normalize_relative(name: str) -> str:
    return "/".join(_segments(name))


def safe_destination(root: Path, name: str) -> Path:
    relative = normalize_relative(name)
    destination = (root / relative).resolve()
    root_resolved = root.resolve()
    if not destination.is_relative_to(root_resolved):
        raise UnsafePath("escape")
    return destination
