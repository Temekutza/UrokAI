from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import delete, func, select

from db.models import ChatMessage, ChatThread
from features.archive import open_session

MESSAGE_LIMIT = 400
_PLACEHOLDER = "Новый чат"


class ChatNotFound(Exception):
    pass


class ChatLimit(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds")


def title_from(value: str) -> str:
    compact = " ".join(value.split()).strip()
    return compact[:80] or _PLACEHOLDER


def _summary(row: ChatThread) -> dict[str, object]:
    return {"id": row.thread_id, "title": row.title, "updatedAt": _iso(row.updated_at)}


def _stored_message(row: ChatMessage) -> dict[str, object] | None:
    try:
        payload = json.loads(row.payload)
    except json.JSONDecodeError:
        return None
    if not isinstance(payload, dict):
        return None
    return {**payload, "id": str(row.message_id)}


def list_chats(owner_id: str) -> list[dict[str, object]]:
    session = open_session()
    try:
        rows = session.scalars(
            select(ChatThread)
            .where(ChatThread.owner_id == owner_id)
            .order_by(ChatThread.updated_at.desc())
            .limit(40)
        ).all()
        return [_summary(row) for row in rows]
    finally:
        session.close()


def create_chat(owner_id: str, title: str) -> dict[str, object]:
    session = open_session()
    try:
        now = _now()
        row = ChatThread(
            thread_id=uuid.uuid4().hex,
            owner_id=owner_id,
            title=title_from(title),
            created_at=now,
            updated_at=now,
        )
        session.add(row)
        session.commit()
        return _summary(row)
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def read_chat(owner_id: str, thread_id: str) -> dict[str, object]:
    session = open_session()
    try:
        row = session.get(ChatThread, thread_id)
        if row is None or row.owner_id != owner_id:
            raise ChatNotFound(thread_id)
        messages = session.scalars(
            select(ChatMessage).where(ChatMessage.thread_id == thread_id).order_by(ChatMessage.message_id)
        ).all()
        stored = [item for item in (_stored_message(message) for message in messages) if item is not None]
        return {**_summary(row), "messages": stored}
    finally:
        session.close()


def add_message(owner_id: str, thread_id: str, payload: dict[str, object]) -> dict[str, object]:
    session = open_session()
    try:
        row = session.get(ChatThread, thread_id)
        if row is None or row.owner_id != owner_id:
            raise ChatNotFound(thread_id)
        count = session.scalar(
            select(func.count()).select_from(ChatMessage).where(ChatMessage.thread_id == thread_id)
        ) or 0
        if int(count) >= MESSAGE_LIMIT:
            raise ChatLimit(thread_id)
        now = _now()
        if count == 0 and payload.get("role") == "user" and row.title == _PLACEHOLDER:
            text = payload.get("text")
            if isinstance(text, str):
                row.title = title_from(text)
        message = ChatMessage(thread_id=thread_id, payload=json.dumps(payload, ensure_ascii=False), created_at=now)
        row.updated_at = now
        session.add(message)
        session.commit()
        stored = _stored_message(message)
        if stored is None:
            raise RuntimeError("message was not stored")
        return stored
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def delete_chat(owner_id: str, thread_id: str) -> None:
    session = open_session()
    try:
        row = session.get(ChatThread, thread_id)
        if row is None or row.owner_id != owner_id:
            raise ChatNotFound(thread_id)
        session.execute(delete(ChatMessage).where(ChatMessage.thread_id == thread_id))
        session.delete(row)
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
