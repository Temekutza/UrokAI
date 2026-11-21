from __future__ import annotations

import os
import subprocess
import uuid
from pathlib import Path

from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from db.base import Base
from db.models import CabinetFile, CabinetNote
from db.session import database_url

_engine: Engine | None = None
_factory: sessionmaker[Session] | None = None


def cabinet_dir() -> Path:
    override = os.environ.get("CABINET_DIR")
    root = Path(override) if override else Path(__file__).resolve().parents[2] / "data"
    folder = root / "files"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def reset_cabinet() -> None:
    global _engine, _factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _factory = None


def _sqlite(url: str) -> Engine:
    return create_engine(url, connect_args={"check_same_thread": False})


def _postgres_hosts() -> list[str]:
    host = os.environ.get("POSTGRES_HOST", "postgres")
    hosts = [host]
    if host != "postgres":
        return hosts
    try:
        result = subprocess.run(
            [
                "docker", "inspect", "-f",
                "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}",
                "infr-0-1-postgres-1",
            ],
            capture_output=True, text=True, timeout=3, check=False,
        )
    except Exception:
        return hosts
    for ip in result.stdout.split():
        if ip not in hosts:
            hosts.append(ip)
    return hosts


def _postgres() -> Engine | None:
    previous = os.environ.get("POSTGRES_HOST")
    for host in _postgres_hosts():
        os.environ["POSTGRES_HOST"] = host
        try:
            url = database_url()
        except Exception:
            continue
        engine = create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 2})
        try:
            with engine.connect() as connection:
                connection.execute(text("select 1"))
        except Exception:
            engine.dispose()
            continue
        return engine
    if previous is None:
        os.environ.pop("POSTGRES_HOST", None)
    else:
        os.environ["POSTGRES_HOST"] = previous
    return None


def engine() -> Engine:
    global _engine, _factory
    if _engine is not None:
        return _engine
    override = os.environ.get("CABINET_DATABASE_URL")
    if override:
        _engine = _sqlite(override) if override.startswith("sqlite") else create_engine(override)
    elif os.environ.get("PYTEST_CURRENT_TEST"):
        _engine = _sqlite("sqlite://")
    else:
        _engine = _postgres() or _sqlite(f"sqlite:///{cabinet_dir().parent / 'cabinet.sqlite'}")
    Base.metadata.create_all(_engine)
    _ensure_owner_columns(_engine)
    _factory = sessionmaker(_engine)
    return _engine


def _ensure_owner_columns(target: Engine) -> None:
    inspector = inspect(target)
    with target.begin() as connection:
        for table in ("cabinet_files", "library_materials"):
            columns = {column["name"] for column in inspector.get_columns(table)}
            if "owner_id" not in columns:
                connection.execute(
                    text(
                        f"ALTER TABLE {table} "
                        "ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'teacher-demo'"
                    )
                )
            connection.execute(
                text(f"CREATE INDEX IF NOT EXISTS ix_{table}_owner_id ON {table} (owner_id)")
            )


def _session() -> Session:
    engine()
    assert _factory is not None
    return _factory()


def open_session() -> Session:
    return _session()


def archive_files(
    uploads: list[tuple[str, bytes, str | None]],
    kind: str,
    owner_id: str = "teacher-demo",
) -> list[int]:
    saved: list[int] = []
    session = _session()
    try:
        for name, content, media_type in uploads:
            suffix = Path(name).suffix.lower()[:12]
            stored = f"{uuid.uuid4().hex}{suffix}"
            (cabinet_dir() / stored).write_bytes(content)
            row = CabinetFile(
                owner_id=owner_id,
                original_name=name,
                stored_name=stored,
                media_type=media_type or "application/octet-stream",
                size_bytes=len(content),
                kind=kind,
            )
            session.add(row)
            session.flush()
            saved.append(int(row.file_id))
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
    return saved


def archive_note(kind: str, prompt: str, answer: str | None, provider: str | None) -> None:
    session = _session()
    try:
        session.add(CabinetNote(kind=kind, prompt=prompt, answer=answer, provider=provider))
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def connect() -> Session:
    engine()
    assert _factory is not None
    return _factory()


def list_files() -> list[dict[str, object]]:
    session = _session()
    try:
        rows = session.scalars(
            select(CabinetFile)
            .where(CabinetFile.kind != "library")
            .order_by(CabinetFile.file_id.desc())
            .limit(40)
        ).all()
        return [
            {
                "id": int(row.file_id),
                "name": row.original_name,
                "kind": row.kind,
                "size": int(row.size_bytes),
                "media_type": row.media_type,
            }
            for row in rows
        ]
    finally:
        session.close()


def open_file(file_id: int) -> tuple[Path, str, str]:
    session = _session()
    try:
        row = session.get(CabinetFile, file_id)
        if row is None:
            raise FileNotFoundError(file_id)
        path = (cabinet_dir() / row.stored_name).resolve()
        if not path.is_relative_to(cabinet_dir().resolve()) or not path.is_file():
            raise FileNotFoundError(file_id)
        return path, row.original_name, row.media_type
    finally:
        session.close()


def file_owner(file_id: int) -> str | None:
    session = _session()
    try:
        row = session.get(CabinetFile, file_id)
        return row.owner_id if row is not None else None
    finally:
        session.close()


def delete_file(file_id: int) -> None:
    session = _session()
    path: Path | None = None
    try:
        row = session.get(CabinetFile, file_id)
        if row is None:
            raise FileNotFoundError(file_id)
        path = cabinet_dir() / row.stored_name
        session.delete(row)
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
    if path is not None:
        path.unlink(missing_ok=True)
