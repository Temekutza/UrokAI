from __future__ import annotations

import hashlib
import uuid
from pathlib import Path

from sqlalchemy import select

from db.models import LibraryAsset, LibraryMaterial
from features.archive import cabinet_dir, connect, engine


def _ready() -> None:
    engine()


def stored_path(name: str) -> Path:
    path = (cabinet_dir() / name).resolve()
    root = cabinet_dir().resolve()
    if not path.is_relative_to(root):
        raise FileNotFoundError(name)
    return path


def upsert_material(material: dict[str, object], assets: list[dict[str, object]]) -> str:
    _ready()
    session = connect()
    written: list[Path] = []
    try:
        key = str(material["material_key"])
        current = session.get(LibraryMaterial, key)
        existing = session.scalars(select(LibraryAsset).where(LibraryAsset.material_key == key)).all()
        expected = {str(item["entry_id"]): str(item["sha256"]) for item in assets}
        if current is not None and {row.entry_id: row.sha256 for row in existing} == expected and current.status == "imported":
            current.title = str(material["title"])
            current.description = str(material.get("description") or "")
            current.class_name = str(material.get("class_name") or "")
            current.subject = str(material.get("subject") or "")
            current.topic = str(material.get("topic") or "")
            current.material_type = str(material["material_type"])
            current.pedagogical_type = str(material.get("pedagogical_type") or "")
            current.format = str(material["format"])
            current.use = str(material.get("use") or "")
            current.source_text = str(material.get("source_text") or "")
            current.text_status = str(material.get("text_status") or "none")
            current.confidence_json = str(material.get("confidence_json") or "{}")
            session.commit()
            return "unchanged"
        if current is not None:
            for row in existing:
                stored_path(row.stored_name).unlink(missing_ok=True)
                session.delete(row)
            session.delete(current)
            session.flush()
        for item in assets:
            suffix = Path(str(item["original_name"])).suffix.lower()[:12]
            stored = f"{uuid.uuid4().hex}{suffix}"
            target = cabinet_dir() / stored
            target.write_bytes(bytes(item["content"]))
            written.append(target)
            item["stored_name"] = stored
        row = LibraryMaterial(
            material_key=key,
            owner_id=str(material.get("owner_id") or "teacher-demo"),
            batch_id=str(material["batch_id"]),
            title=str(material["title"]),
            description=str(material.get("description") or ""),
            class_name=str(material.get("class_name") or ""),
            subject=str(material.get("subject") or ""),
            topic=str(material.get("topic") or ""),
            material_type=str(material["material_type"]),
            pedagogical_type=str(material.get("pedagogical_type") or ""),
            format=str(material["format"]),
            use=str(material.get("use") or ""),
            source_text=str(material.get("source_text") or ""),
            text_status=str(material.get("text_status") or "none"),
            confidence_json=str(material.get("confidence_json") or "{}"),
            source_archive=str(material.get("source_archive") or ""),
            status="imported",
            error="",
        )
        session.add(row)
        for item in assets:
            session.add(LibraryAsset(
                material_key=key,
                entry_id=str(item["entry_id"]),
                role=str(item["role"]),
                original_name=str(item["original_name"]),
                archive_path=str(item["archive_path"]),
                stored_name=str(item["stored_name"]),
                media_type=str(item["media_type"]),
                size_bytes=len(bytes(item["content"])),
                sha256=str(item["sha256"]),
                width=item.get("width"),
                height=item.get("height"),
                page_count=item.get("page_count"),
            ))
        session.commit()
        return "imported"
    except Exception:
        session.rollback()
        for path in written:
            path.unlink(missing_ok=True)
        raise
    finally:
        session.close()


def list_materials(owner_id: str = "teacher-demo") -> list[dict[str, object]]:
    _ready()
    session = connect()
    try:
        rows = session.scalars(
            select(LibraryMaterial).where(
                LibraryMaterial.status == "imported",
                LibraryMaterial.owner_id == owner_id,
            )
        ).all()
        payload = []
        for row in rows:
            assets = session.scalars(select(LibraryAsset).where(LibraryAsset.material_key == row.material_key).order_by(LibraryAsset.asset_id)).all()
            modified = int(row.created_at.timestamp() * 1000) if row.created_at is not None else 0
            payload.append({
                "id": row.material_key,
                "title": row.title,
                "description": row.description,
                "className": row.class_name,
                "subject": row.subject,
                "topic": row.topic,
                "type": row.material_type,
                "format": row.format,
                "use": row.use,
                "modifiedAt": modified,
                "bytes": sum(int(asset.size_bytes) for asset in assets),
                "details": _details(row),
                "sourceText": row.source_text,
                "textStatus": row.text_status,
                "imported": True,
                "assets": [
                    {
                        "id": int(asset.asset_id),
                        "role": asset.role,
                        "name": asset.original_name,
                        "mediaType": asset.media_type,
                        "bytes": int(asset.size_bytes),
                        "url": f"/library/assets/{int(asset.asset_id)}",
                        "width": asset.width,
                        "height": asset.height,
                        "pageCount": asset.page_count,
                    }
                    for asset in assets
                ],
            })
        payload.sort(key=lambda item: str(item["title"]))
        return payload
    finally:
        session.close()


def _details(row: LibraryMaterial) -> str:
    status = {
        "extracted": "Текст извлечён",
        "scanned": "Скан, текст не извлечён",
        "deferred": "Текст не извлекался",
        "empty": "Текст пуст",
        "failed": "Файл не разобран",
    }.get(row.text_status, "")
    return " · ".join(part for part in (row.topic, status) if part)


def open_asset(asset_id: int, owner_id: str = "teacher-demo") -> tuple[Path, str, str]:
    _ready()
    session = connect()
    try:
        row = session.get(LibraryAsset, asset_id)
        if row is None or row.material.owner_id != owner_id:
            raise FileNotFoundError(asset_id)
        path = stored_path(row.stored_name)
        if not path.is_file():
            raise FileNotFoundError(asset_id)
        return path, row.original_name, row.media_type
    finally:
        session.close()


def update_material(
    material_key: str,
    title: str,
    class_name: str,
    subject: str,
    owner_id: str = "teacher-demo",
) -> None:
    _ready()
    session = connect()
    try:
        row = session.get(LibraryMaterial, material_key)
        if row is None or row.owner_id != owner_id:
            raise FileNotFoundError(material_key)
        row.title = title or row.title
        row.class_name = class_name
        row.subject = subject
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def delete_material(material_key: str, owner_id: str = "teacher-demo") -> None:
    _ready()
    session = connect()
    paths: list[Path] = []
    try:
        row = session.get(LibraryMaterial, material_key)
        if row is None or row.owner_id != owner_id:
            raise FileNotFoundError(material_key)
        assets = session.scalars(select(LibraryAsset).where(LibraryAsset.material_key == material_key)).all()
        paths = [stored_path(asset.stored_name) for asset in assets]
        session.delete(row)
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
    for path in paths:
        path.unlink(missing_ok=True)


def rollback_batch(batch_id: str) -> int:
    _ready()
    session = connect()
    paths: list[Path] = []
    try:
        rows = session.scalars(select(LibraryMaterial).where(LibraryMaterial.batch_id == batch_id)).all()
        for row in rows:
            assets = session.scalars(select(LibraryAsset).where(LibraryAsset.material_key == row.material_key)).all()
            paths.extend(stored_path(asset.stored_name) for asset in assets)
            session.delete(row)
        session.commit()
        count = len(rows)
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
    for path in paths:
        path.unlink(missing_ok=True)
    return count


def content_hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            block = handle.read(1024 * 1024)
            if not block:
                break
            digest.update(block)
    return digest.hexdigest()
