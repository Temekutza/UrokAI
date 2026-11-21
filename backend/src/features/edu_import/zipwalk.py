from __future__ import annotations

import struct
import zlib
from dataclasses import dataclass
from pathlib import Path

LOCAL = b"PK\x03\x04"
DESCRIPTOR = b"PK\x07\x08"


@dataclass(slots=True)
class LocalEntry:
    name_bytes: bytes
    method: int
    flag: int
    crc: int
    compressed_size: int
    uncompressed_size: int
    header_offset: int
    data_offset: int
    complete: bool
    error: str = ""


def _zip64_sizes(extra: bytes, compressed: int, uncompressed: int) -> tuple[int, int]:
    index = 0
    while index + 4 <= len(extra):
        header_id, size = struct.unpack_from("<HH", extra, index)
        blob = extra[index + 4:index + 4 + size]
        if header_id == 0x0001:
            values = list(struct.unpack_from("<" + "Q" * (len(blob) // 8), blob))
            if uncompressed == 0xFFFFFFFF and values:
                uncompressed = int(values.pop(0))
            if compressed == 0xFFFFFFFF and values:
                compressed = int(values.pop(0))
        index += 4 + size
    return compressed, uncompressed


def _find_descriptor(handle, data_offset: int, file_size: int) -> tuple[int, int, int, int] | None:
    chunk = 8 * 1024 * 1024
    overlap = 64
    handle.seek(data_offset)
    previous = b""
    position = data_offset
    while True:
        block = handle.read(chunk)
        if not block:
            return None
        data = previous + block
        base = position - len(previous)
        start = 0
        while True:
            found = data.find(DESCRIPTOR, start)
            if found < 0:
                break
            absolute = base + found
            if absolute >= data_offset and found + 16 <= len(data):
                crc, compressed, uncompressed = struct.unpack_from("<III", data, found + 4)
                if compressed == absolute - data_offset and compressed > 0:
                    return crc, compressed, uncompressed, absolute + 16
            start = found + 1
        previous = data[-overlap:]
        position += len(block)
        if position > file_size:
            return None


def walk_local(path: Path) -> list[LocalEntry]:
    file_size = path.stat().st_size
    entries: list[LocalEntry] = []
    with path.open("rb") as handle:
        offset = 0
        while offset + 30 <= file_size:
            handle.seek(offset)
            header = handle.read(30)
            if len(header) < 30 or header[:4] != LOCAL:
                break
            _, version, flag, method, _time, _date, crc, compressed, uncompressed, name_len, extra_len = struct.unpack(
                "<IHHHHHIIIHH", header
            )
            name = handle.read(name_len)
            extra = handle.read(extra_len)
            if len(name) != name_len or len(extra) != extra_len:
                entries.append(LocalEntry(name, method, flag, crc, compressed, uncompressed, offset, offset, False, "truncated-header"))
                break
            data_offset = offset + 30 + name_len + extra_len
            compressed, uncompressed = _zip64_sizes(extra, compressed, uncompressed)
            if flag & 0x1:
                entries.append(LocalEntry(name, method, flag, crc, compressed, uncompressed, offset, data_offset, False, "encrypted"))
                break
            if flag & 0x8 and compressed == 0:
                found = _find_descriptor(handle, data_offset, file_size)
                if found is None:
                    entries.append(LocalEntry(
                        name, method, flag, 0, max(0, file_size - data_offset), 0, offset, data_offset, False, "truncated",
                    ))
                    break
                crc, compressed, uncompressed, offset = found
                entries.append(LocalEntry(name, method, flag, crc, compressed, uncompressed, data_offset - 30 - name_len - extra_len, data_offset, True))
                continue
            if data_offset + compressed > file_size:
                entries.append(LocalEntry(name, method, flag, crc, compressed, uncompressed, offset, data_offset, False, "overrun"))
                break
            del version
            entries.append(LocalEntry(name, method, flag, crc, compressed, uncompressed, offset, data_offset, True))
            offset = data_offset + compressed
    return entries


def read_member(path: Path, entry: LocalEntry, limit: int) -> bytes:
    if not entry.complete:
        raise ValueError(entry.error or "incomplete")
    if entry.flag & 0x1:
        raise ValueError("encrypted")
    if entry.uncompressed_size > limit:
        raise ValueError("file exceeds limit")
    if entry.compressed_size and entry.uncompressed_size / entry.compressed_size > 80 and entry.uncompressed_size > 1_000_000:
        raise ValueError("compression ratio")
    with path.open("rb") as handle:
        handle.seek(entry.data_offset)
        compressed = handle.read(entry.compressed_size)
    if len(compressed) != entry.compressed_size:
        raise ValueError("short read")
    if entry.method == 0:
        data = compressed
    elif entry.method == 8:
        data = zlib.decompress(compressed, -15)
    else:
        raise ValueError(f"unsupported method {entry.method}")
    if (zlib.crc32(data) & 0xFFFFFFFF) != (entry.crc & 0xFFFFFFFF):
        raise ValueError("crc mismatch")
    return data


def hash_member(path: Path, entry: LocalEntry) -> str:
    import hashlib

    if not entry.complete:
        raise ValueError(entry.error or "incomplete")
    digest = hashlib.sha256()
    crc = 0
    remaining = entry.compressed_size
    decoder = zlib.decompressobj(-15) if entry.method == 8 else None
    with path.open("rb") as handle:
        handle.seek(entry.data_offset)
        while remaining:
            block = handle.read(min(1024 * 1024, remaining))
            if not block:
                raise ValueError("short read")
            remaining -= len(block)
            if decoder is None:
                plain = block
            else:
                plain = decoder.decompress(block)
            if plain:
                digest.update(plain)
                crc = zlib.crc32(plain, crc)
        if decoder is not None:
            tail = decoder.flush()
            if tail:
                digest.update(tail)
                crc = zlib.crc32(tail, crc)
    if (crc & 0xFFFFFFFF) != (entry.crc & 0xFFFFFFFF):
        raise ValueError("crc mismatch")
    return digest.hexdigest()
