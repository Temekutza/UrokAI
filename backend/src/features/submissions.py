from __future__ import annotations

import json
import hashlib
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

from features.archive import archive_files, cabinet_dir, delete_file
from features.grades import sync_work_grade

_lock = threading.Lock()
_ALLOWED = {
    b"\xff\xd8\xff": "image/jpeg",
    b"\x89PNG": "image/png",
    b"%PDF": "application/pdf",
}
_STATUSES = {"pending", "completed", "recheck"}
_PROCESSING_STATUSES = {
    "UPLOADED",
    "QUEUED",
    "PREPROCESSING",
    "RECOGNIZING",
    "VISION_SERVICE_UNAVAILABLE",
    "VISION_TIMEOUT",
    "MODEL_NOT_LOADED",
    "RECOGNITION_INVALID_OUTPUT",
    "NEEDS_BETTER_IMAGE",
    "NEEDS_HUMAN_REVIEW",
    "GRADING",
    "DRAFT_READY",
    "FAILED",
}


def normalize_criteria(value: object) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    result: list[dict[str, str]] = []
    for index, criterion in enumerate(value[:24], start=1):
        if isinstance(criterion, dict):
            label = str(criterion.get("label") or "").strip()[:300]
            criterion_id = str(criterion.get("id") or f"criterion-{index}")[:80]
        else:
            label = str(criterion).strip()[:300]
            criterion_id = f"criterion-{index}"
        if label:
            result.append({"id": criterion_id, "label": label})
    return result


def teacher_owns(item: dict[str, object], teacher_id: str) -> bool:
    return str(item.get("teacherId") or "teacher-demo") == teacher_id


def _path() -> Path:
    return cabinet_dir().parent / "submissions.json"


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


def sniff(content: bytes, name: str) -> str | None:
    if content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        return "image/webp" if name.lower().endswith(".webp") else None
    for signature, media in _ALLOWED.items():
        if content.startswith(signature):
            expected = {
                "image/jpeg": (".jpg", ".jpeg"),
                "image/png": (".png",),
                "application/pdf": (".pdf",),
            }[media]
            return media if name.lower().endswith(expected) else None
    return None


def list_submissions() -> list[dict[str, object]]:
    with _lock:
        return _load()


def get_submission(submission_id: str) -> dict[str, object] | None:
    with _lock:
        return next((item for item in _load() if item.get("id") == submission_id), None)


def create_submission(
    uploads: list[tuple[str, bytes, str]],
    meta: dict[str, object],
    page_counts: list[int] | None = None,
) -> dict[str, object]:
    with _lock:
        items = _load()
        if meta.get("source") == "STUDENT_UPLOAD":
            existing = next(
                (
                    value
                    for value in items
                    if value.get("source") == "STUDENT_UPLOAD"
                    and value.get("studentId") == meta.get("studentId")
                    and value.get("assignmentId") == meta.get("assignmentId")
                    and value.get("status") in {"pending", "completed"}
                    and value.get("uploadStatus") != "DRAFT"
                ),
                None,
            )
            if existing is not None:
                raise ValueError("Работа по этому заданию уже отправлена")
        file_ids = archive_files(
            [(name, content, media) for name, content, media in uploads],
            "submission",
            str(meta.get("teacherId") or "teacher-demo"),
        )
        now = datetime.now(timezone.utc).isoformat()
        counts = page_counts or [1] * len(uploads)
        item: dict[str, object] = {
            "id": "srv-" + uuid.uuid4().hex[:12],
            "source": "TEACHER_UPLOAD",
            "status": "pending",
            "processingStatus": "UPLOADED",
            "uploadStatus": "SUBMITTED",
            "reviewEpoch": 0,
            "draftSaved": False,
            "grade": None,
            "comment": "",
            "annotations": [],
            "receivedAt": now,
            "submittedAt": now,
            "updatedAt": now,
            "files": [
                {
                    "id": file_id,
                    "name": name,
                    "mediaType": media,
                    "size": len(content),
                    "pageOrder": index,
                    "pageCount": counts[index - 1] if index - 1 < len(counts) else 1,
                    "sourceType": "files",
                    "sha256": hashlib.sha256(content).hexdigest(),
                    "processingStatus": "READY",
                    "qualityWarnings": [],
                    "transform": {},
                }
                for index, (file_id, (name, content, media)) in enumerate(
                    zip(file_ids, uploads, strict=True),
                    start=1,
                )
            ],
            **meta,
            "criteria": normalize_criteria(meta.get("criteria")),
        }
        items.insert(0, item)
        _save(items)
    return item


def create_submission_draft(
    meta: dict[str, object],
    idempotency_key: str,
) -> dict[str, object]:
    now = datetime.now(timezone.utc).isoformat()
    student_id = str(meta.get("studentId") or "")
    assignment_id = str(meta.get("assignmentId") or "")
    with _lock:
        items = _load()
        if idempotency_key:
            keyed = [
                item for item in items
                if item.get("studentId") == student_id and item.get("uploadKey") == idempotency_key
            ]
            if any(item.get("assignmentId") != assignment_id for item in keyed):
                raise ValueError("Ключ черновика уже использован для другого задания")
            existing = next((item for item in keyed if item.get("assignmentId") == assignment_id), None)
            if existing is not None:
                return existing
        item: dict[str, object] = {
            "id": "srv-" + uuid.uuid4().hex[:12],
            "source": "STUDENT_UPLOAD",
            "status": "pending",
            "processingStatus": "UPLOADED",
            "uploadStatus": "DRAFT",
            "reviewEpoch": 0,
            "uploadKey": idempotency_key[:120],
            "draftSaved": True,
            "grade": None,
            "comment": "",
            "annotations": [],
            "receivedAt": now,
            "updatedAt": now,
            "files": [],
            **meta,
            "criteria": normalize_criteria(meta.get("criteria")),
        }
        items.insert(0, item)
        _save(items)
        return item


def add_submission_attachment(
    submission_id: str,
    upload: tuple[str, bytes, str],
    student_id: str,
    attachment_meta: dict[str, object],
) -> dict[str, object] | None:
    name, content, media = upload
    client_id = str(attachment_meta.get("clientId") or "")[:120]
    digest = hashlib.sha256(content).hexdigest()
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id or item.get("studentId") != student_id:
                continue
            if item.get("uploadStatus") != "DRAFT":
                raise ValueError("Отправленная работа больше не редактируется")
            files = [dict(value) for value in item.get("files", []) if isinstance(value, dict)]
            if client_id:
                existing = next((value for value in files if value.get("clientId") == client_id), None)
                if existing is not None:
                    if existing.get("sha256") == digest:
                        return existing
                    raise ValueError("Этот идентификатор страницы уже связан с другим файлом")
            if len(files) >= 8:
                raise ValueError("Можно добавить не больше 8 файлов")
            if sum(int(value.get("size") or 0) for value in files) + len(content) > 60 * 1024 * 1024:
                raise ValueError("Общий размер работы больше 60 МБ")
            file_id = archive_files(
                [(name, content, media)],
                "submission",
                str(item.get("teacherId") or "teacher-demo"),
            )[0]
            page_order = int(attachment_meta.get("pageOrder") or len(files) + 1)
            if any(int(value.get("pageOrder") or 0) == page_order for value in files):
                raise ValueError("Номер страницы уже занят")
            stored = {
                "id": file_id,
                "clientId": client_id,
                "name": name,
                "mediaType": media,
                "size": len(content),
                "pageOrder": max(1, min(page_order, 8)),
                "pageCount": int(attachment_meta.get("pageCount") or 1),
                "sourceType": str(attachment_meta.get("sourceType") or "files")[:20],
                "sha256": digest,
                "width": attachment_meta.get("width"),
                "height": attachment_meta.get("height"),
                "processingStatus": "READY",
                "qualityWarnings": attachment_meta.get("qualityWarnings") or [],
                "transform": attachment_meta.get("transform") or {},
            }
            files.append(stored)
            next_item = {**item, "files": files, "updatedAt": datetime.now(timezone.utc).isoformat()}
            items[index] = next_item
            try:
                _save(items)
            except Exception:
                try:
                    delete_file(file_id)
                except FileNotFoundError:
                    pass
                raise
            return stored
    return None


def update_submission_draft(
    submission_id: str,
    student_id: str,
    comment: str,
    ordered_file_ids: list[int],
) -> dict[str, object] | None:
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id or item.get("studentId") != student_id:
                continue
            if item.get("uploadStatus") != "DRAFT":
                raise ValueError("Отправленная работа больше не редактируется")
            files = [dict(value) for value in item.get("files", []) if isinstance(value, dict)]
            current_ids = [int(value["id"]) for value in files if isinstance(value.get("id"), int)]
            if sorted(current_ids) != sorted(ordered_file_ids) or len(set(ordered_file_ids)) != len(ordered_file_ids):
                raise ValueError("Порядок страниц не соответствует загруженным файлам")
            by_id = {int(value["id"]): value for value in files}
            ordered = []
            for order, file_id in enumerate(ordered_file_ids, start=1):
                value = by_id[file_id]
                value["pageOrder"] = order
                ordered.append(value)
            next_item = {
                **item,
                "comment": comment[:1200],
                "studentComment": comment[:1200],
                "files": ordered,
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            }
            items[index] = next_item
            _save(items)
            return next_item
    return None


def remove_submission_attachment(
    submission_id: str,
    file_id: int,
    student_id: str,
) -> bool:
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id or item.get("studentId") != student_id:
                continue
            if item.get("uploadStatus") != "DRAFT":
                raise ValueError("Отправленная работа больше не редактируется")
            files = [dict(value) for value in item.get("files", []) if isinstance(value, dict)]
            kept = [value for value in files if value.get("id") != file_id]
            if len(kept) == len(files):
                return False
            for order, value in enumerate(kept, start=1):
                value["pageOrder"] = order
            items[index] = {
                **item,
                "files": kept,
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            }
            _save(items)
            try:
                delete_file(file_id)
            except FileNotFoundError:
                pass
            return True
    return False


def finalize_submission(
    submission_id: str,
    student_id: str,
) -> dict[str, object] | None:
    now = datetime.now(timezone.utc).isoformat()
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id or item.get("studentId") != student_id:
                continue
            if item.get("uploadStatus") == "SUBMITTED":
                return item
            files = [dict(value) for value in item.get("files", []) if isinstance(value, dict)]
            if not files:
                raise ValueError("Добавьте хотя бы одну страницу")
            if any(value.get("processingStatus") != "READY" for value in files):
                raise ValueError("Не все страницы загружены")
            duplicate = next(
                (
                    value
                    for value in items
                    if value.get("id") != submission_id
                    and value.get("source") == "STUDENT_UPLOAD"
                    and value.get("studentId") == student_id
                    and value.get("assignmentId") == item.get("assignmentId")
                    and value.get("status") in {"pending", "completed"}
                    and value.get("uploadStatus") != "DRAFT"
                ),
                None,
            )
            if duplicate is not None:
                raise ValueError("Работа по этому заданию уже отправлена")
            files.sort(key=lambda value: int(value.get("pageOrder") or 0))
            next_item = {
                **item,
                "files": files,
                "uploadStatus": "SUBMITTED",
                "submittedAt": now,
                "receivedAt": now,
                "draftSaved": False,
                "status": "pending",
                "processingStatus": "UPLOADED",
                "updatedAt": now,
            }
            items[index] = next_item
            _save(items)
            return next_item
    return None


def _validate_annotations(value: object) -> None:
    if not isinstance(value, list) or len(value) > 200:
        raise ValueError("Некорректный список аннотаций")
    for annotation in value:
        if not isinstance(annotation, dict):
            raise ValueError("Некорректная аннотация")
        numbers = [annotation.get(key) for key in ("x", "y", "width", "height")]
        if any(isinstance(number, bool) or not isinstance(number, (int, float)) for number in numbers):
            raise ValueError("Координаты аннотации должны быть числами")
        x, y, width, height = (float(number) for number in numbers)
        if x < 0 or y < 0 or width <= 0 or height <= 0 or x + width > 1.000001 or y + height > 1.000001:
            raise ValueError("Аннотация выходит за границы страницы")


def start_submission_review(
    submission_id: str,
    teacher_id: str,
) -> tuple[dict[str, object], int] | None:
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id or not teacher_owns(item, teacher_id):
                continue
            if item.get("status") == "completed":
                return item, int(item.get("reviewEpoch") or 0)
            if item.get("processingStatus") == "RECOGNIZING":
                raise ValueError("Проверка уже выполняется")
            epoch = int(item.get("reviewEpoch") or 0) + 1
            next_item = {
                **item,
                "reviewEpoch": epoch,
                "processingStatus": "RECOGNIZING",
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            }
            items[index] = next_item
            _save(items)
            return next_item, epoch
    return None


def finish_submission_review(
    submission_id: str,
    teacher_id: str,
    epoch: int,
    changes: dict[str, object],
) -> dict[str, object] | None:
    allowed = {
        "processingStatus",
        "draftSaved",
        "suggestedGrade",
        "suggestedReason",
        "recognition",
        "reviewIssues",
        "reviewMetadata",
        "annotations",
    }
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id or not teacher_owns(item, teacher_id):
                continue
            if item.get("status") == "completed" or int(item.get("reviewEpoch") or 0) != epoch:
                return item
            next_item = dict(item)
            for key, value in changes.items():
                if key not in allowed:
                    continue
                if key == "annotations":
                    _validate_annotations(value)
                if key == "suggestedGrade" and value is not None:
                    if (
                        isinstance(value, bool)
                        or not isinstance(value, (int, float))
                        or not float(value).is_integer()
                        or not 1 <= int(value) <= 5
                    ):
                        raise ValueError("Оценка должна быть от 1 до 5")
                next_item[key] = value
            if next_item.get("processingStatus") not in _PROCESSING_STATUSES:
                next_item["processingStatus"] = "NEEDS_HUMAN_REVIEW"
            next_item["updatedAt"] = datetime.now(timezone.utc).isoformat()
            items[index] = next_item
            _save(items)
            return next_item
    return None


def reassign_submission(submission_id: str, assignment: dict[str, object]) -> dict[str, object] | None:
    """Move an uploaded work to another assignment and drop review results made for the old one."""
    saved: dict[str, object] | None = None
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id:
                continue
            if item.get("status") == "completed":
                raise ValueError("Оценка уже выставлена; задание сменить нельзя")
            next_item = {
                **item,
                "assignmentId": str(assignment.get("id") or "")[:80],
                "title": str(assignment.get("title") or assignment.get("id") or "")[:200],
                "subject": str(assignment.get("subject") or "")[:80],
                "criteria": normalize_criteria(assignment.get("criteria")),
                "processingStatus": "UPLOADED",
                "reviewEpoch": int(item.get("reviewEpoch") or 0) + 1,
                "reviewIssues": [],
                "annotations": [],
                "suggestedGrade": None,
                "suggestedReason": "",
                "grade": None,
                "draftSaved": False,
                "updatedAt": datetime.now(timezone.utc).isoformat(),
            }
            next_item.pop("reviewMetadata", None)
            items[index] = next_item
            _save(items)
            saved = next_item
            break
    return saved


def update_submission(
    submission_id: str,
    changes: dict[str, object],
    actor_teacher_id: str = "",
) -> dict[str, object] | None:
    allowed = {
        "grade",
        "comment",
        "criteria",
        "annotations",
        "status",
        "processingStatus",
        "draftSaved",
        "suggestedGrade",
        "suggestedReason",
        "recognition",
        "reviewIssues",
        "reviewMetadata",
    }
    saved: dict[str, object] | None = None
    with _lock:
        items = _load()
        for index, item in enumerate(items):
            if item.get("id") != submission_id:
                continue
            next_item = dict(item)
            for key, value in changes.items():
                if key in allowed:
                    if key == "annotations":
                        _validate_annotations(value)
                    if key in {"grade", "suggestedGrade"} and value is not None:
                        if (
                            isinstance(value, bool)
                            or not isinstance(value, (int, float))
                            or not float(value).is_integer()
                            or not 1 <= int(value) <= 5
                        ):
                            raise ValueError("Оценка должна быть от 1 до 5")
                    next_item[key] = value
            if next_item.get("status") not in _STATUSES:
                next_item["status"] = item.get("status") or "pending"
            if next_item.get("processingStatus") not in _PROCESSING_STATUSES:
                next_item["processingStatus"] = item.get("processingStatus") or "UPLOADED"
            if next_item.get("status") == "completed":
                grade = next_item.get("grade")
                if isinstance(grade, bool) or not isinstance(grade, (int, float)) or not 1 <= int(grade) <= 5:
                    raise ValueError("Для подтверждения нужна оценка от 1 до 5")
            next_item["updatedAt"] = datetime.now(timezone.utc).isoformat()
            items[index] = next_item
            _save(items)
            saved = next_item
            break
    if saved is not None:
        sync_work_grade(saved, actor_teacher_id)
    return saved
