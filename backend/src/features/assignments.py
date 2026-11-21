from __future__ import annotations

import json
import os
import tempfile
import threading
from pathlib import Path

from features.archive import cabinet_dir

_lock = threading.Lock()
_STATUSES = {"published", "inProgress", "draft", "completed"}
_TYPES = {"homework", "test", "assessment", "cards"}


def _path() -> Path:
    if os.environ.get("PYTEST_CURRENT_TEST"):
        root = Path(tempfile.gettempdir()) / "urokai-test-assignments"
        root.mkdir(parents=True, exist_ok=True)
        return root / "assignments.json"
    return cabinet_dir().parent / "assignments.json"


def _load() -> list[dict[str, object]]:
    file = _path()
    if not file.exists():
        return []
    try:
        payload = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    items = payload.get("items") if isinstance(payload, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save(items: list[dict[str, object]]) -> None:
    file = _path()
    temporary = file.with_suffix(".json.tmp")
    temporary.write_text(json.dumps({"items": items}, ensure_ascii=False), encoding="utf-8")
    temporary.replace(file)


def _lines(value: object, limit: int, length: int) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip()[:length] for item in value[:limit] if str(item).strip()]


def clean_assignment(body: dict[str, object], assignment_id: str, teacher_id: str) -> dict[str, object]:
    status = body.get("status")
    kind = body.get("type")
    title = str(body.get("title") or "").strip()[:200]
    return {
        "id": assignment_id[:80],
        "title": title,
        "description": str(body.get("description") or "")[:4000],
        "className": str(body.get("className") or "").strip()[:40],
        "classId": str(body.get("classId") or "").strip()[:80],
        "dueDate": str(body.get("dueDate") or "").strip()[:20],
        "subject": str(body.get("subject") or "").strip()[:80],
        "type": kind if kind in _TYPES else "homework",
        "level": str(body.get("level") or "basic")[:20],
        "status": status if status in _STATUSES else "draft",
        "criteria": _lines(body.get("criteria"), 24, 300),
        "items": _lines(body.get("items"), 40, 500),
        "instructions": str(body.get("instructions") or "")[:4000],
        "topic": str(body.get("topic") or title).strip()[:200],
        "teacherId": teacher_id[:80],
    }


def ensure_demo_assignments() -> None:
    from features.demo_roster import demo_assignments

    with _lock:
        items = _load()
        known = {str(item.get("id")) for item in items}
        added = False
        for spec in demo_assignments():
            if str(spec["id"]) in known:
                continue
            items.insert(0, clean_assignment(spec, str(spec["id"]), "teacher-demo"))
            added = True
        if added:
            _save(items)


def list_assignments(account: dict[str, str]) -> list[dict[str, object]]:
    with _lock:
        items = _load()
    if account["role"] == "teacher":
        return [
            item for item in items
            if item.get("teacherId") == account["id"]
            or (not item.get("teacherId") and item.get("classId") == account.get("classId"))
        ]
    class_id = account.get("classId") or ""
    return [
        item for item in items
        if item.get("status") != "draft" and item.get("classId") == class_id
    ]


def save_assignment(assignment_id: str, item: dict[str, object]) -> dict[str, object]:
    with _lock:
        items = _load()
        items = [current for current in items if current.get("id") != assignment_id]
        items.insert(0, item)
        _save(items)
    return item


def get_assignment(assignment_id: str) -> dict[str, object] | None:
    with _lock:
        return next((item for item in _load() if item.get("id") == assignment_id), None)


def delete_assignment(assignment_id: str, teacher_id: str) -> bool:
    with _lock:
        items = _load()
        kept = [
            item for item in items
            if item.get("id") != assignment_id or item.get("teacherId") != teacher_id
        ]
        if len(kept) == len(items):
            return False
        _save(kept)
    return True
