import io
import json
import re
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from features.archive import open_file
from features.assignments import get_assignment, list_assignments
from features.grades import list_work_grades
from features.review import forward_review
from features.session import require_account
from features.submissions import (
    add_submission_attachment,
    create_submission,
    create_submission_draft,
    finalize_submission,
    finish_submission_review,
    get_submission,
    list_submissions,
    normalize_criteria,
    reassign_submission,
    remove_submission_attachment,
    sniff,
    start_submission_review,
    teacher_owns,
    update_submission_draft,
    update_submission,
)

router = APIRouter()
MAX_BYTES = 20 * 1024 * 1024
MAX_TOTAL_BYTES = 60 * 1024 * 1024
MAX_FILES = 8
MAX_IMAGE_PIXELS = 50_000_000
MAX_PDF_PAGES = 40
FREE_ASSIGNMENT_PREFIX = "free-"


class DraftBody(BaseModel):
    assignmentId: str = Field(min_length=1, max_length=80)
    comment: str = Field(default="", max_length=1200)


class DraftPatchBody(BaseModel):
    comment: str = Field(default="", max_length=1200)
    orderedFileIds: list[int] = Field(default_factory=list, max_length=MAX_FILES)


def _own(account: dict[str, str], items: list[dict[str, object]]) -> list[dict[str, object]]:
    if account["role"] == "teacher":
        return [
            item for item in items
            if teacher_owns(item, account["id"])
            and item.get("uploadStatus") != "DRAFT"
        ]
    student_id = account.get("studentId") or ""
    visible = []
    private_fields = {
        "suggestedGrade",
        "suggestedReason",
        "recognition",
        "reviewIssues",
        "reviewMetadata",
        "annotations",
        "uploadKey",
    }
    for item in items:
        if item.get("studentId") != student_id:
            continue
        sanitized = {key: value for key, value in item.items() if key not in private_fields}
        if item.get("status") == "pending":
            sanitized["grade"] = None
            sanitized["comment"] = str(item.get("studentComment") or "")
        visible.append(sanitized)
    return visible


def _own_grades(account: dict[str, str], items: list[dict[str, object]]) -> list[dict[str, object]]:
    if account["role"] == "teacher":
        return [item for item in items if teacher_owns(item, account["id"])]
    student_id = account.get("studentId") or ""
    return [item for item in items if item.get("studentId") == student_id]


@router.get("/submissions")
def submissions(account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    return {"items": _own(account, list_submissions())}


@router.get("/grades")
def grades(account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    return {"items": _own_grades(account, list_work_grades())}


def _validate_content(media_type: str, content: bytes) -> tuple[int | None, int | None, int]:
    if media_type == "application/pdf":
        try:
            reader = PdfReader(io.BytesIO(content), strict=True)
            if reader.is_encrypted:
                raise HTTPException(status_code=415, detail="Защищённые паролем PDF не поддерживаются")
            pages = len(reader.pages)
        except HTTPException:
            raise
        except (PdfReadError, ValueError, OSError, EOFError) as error:
            raise HTTPException(status_code=415, detail="PDF повреждён или не читается") from error
        if pages < 1 or pages > MAX_PDF_PAGES:
            raise HTTPException(
                status_code=413,
                detail=f"PDF должен содержать от 1 до {MAX_PDF_PAGES} страниц",
            )
        return None, None, pages
    try:
        with Image.open(io.BytesIO(content)) as image:
            width, height = image.size
            if width < 1 or height < 1 or width * height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Недопустимое разрешение изображения")
            image.verify()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as error:
        raise HTTPException(status_code=415, detail="Изображение повреждено или не читается") from error
    return width, height, 1


def _assignment_for_student(account: dict[str, str], assignment_id: str) -> dict[str, object]:
    assignment = get_assignment(assignment_id)
    if (
        assignment is None
        or assignment.get("classId") != account.get("classId")
        or assignment.get("status") not in {"published", "inProgress"}
    ):
        raise HTTPException(status_code=404, detail="Задание недоступно")
    return assignment


async def _read_upload(upload: UploadFile) -> tuple[str, bytes, str, int | None, int | None, int]:
    content = await upload.read(MAX_BYTES + 1)
    name = (upload.filename or "work").replace("\\", "/").split("/")[-1][:180]
    if not content or len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Файл пустой или больше 20 МБ")
    media = sniff(content, name)
    if media is None:
        raise HTTPException(status_code=415, detail="Нужен JPG, PNG, WebP или PDF")
    width, height, page_count = _validate_content(media, content)
    return name, content, media, width, height, page_count


@router.post("/submissions/drafts")
def receive_draft(
    body: DraftBody,
    idempotency_key: str = Header(default="", alias="Idempotency-Key"),
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "student":
        raise HTTPException(status_code=403, detail="Черновик создаёт ученик")
    assignment = _assignment_for_student(account, body.assignmentId)
    try:
        return create_submission_draft(
            {
                "assignmentId": body.assignmentId,
                "title": assignment.get("title") or body.assignmentId,
                "student": account.get("name") or account["studentId"],
                "studentId": account["studentId"],
                "classId": account.get("classId") or "",
                "className": assignment.get("className") or "",
                "subject": assignment.get("subject") or "",
                "teacherId": assignment.get("teacherId") or "teacher-demo",
                "criteria": assignment.get("criteria") or [],
                "comment": body.comment,
                "studentComment": body.comment,
            },
            idempotency_key or uuid.uuid4().hex,
        )
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error


@router.post("/submissions/{submission_id}/attachments")
async def receive_attachment(
    submission_id: str,
    file: UploadFile = File(...),
    client_id: str = Form(default=""),
    page_order: int = Form(default=1),
    source_type: str = Form(default="files"),
    width: int | None = Form(default=None),
    height: int | None = Form(default=None),
    quality_warnings: str = Form(default="[]"),
    transform: str = Form(default="{}"),
    idempotency_key: str = Header(default="", alias="Idempotency-Key"),
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "student":
        raise HTTPException(status_code=403, detail="Файлы загружает ученик")
    upload_name, content, media, actual_width, actual_height, page_count = await _read_upload(file)
    stable_client_id = (client_id or idempotency_key).strip()
    if not stable_client_id:
        raise HTTPException(status_code=422, detail="Нужен идентификатор страницы")
    try:
        warnings_value = json.loads(quality_warnings)
        transform_value = json.loads(transform)
    except json.JSONDecodeError as error:
        raise HTTPException(status_code=400, detail="Некорректные метаданные страницы") from error
    if not isinstance(warnings_value, list) or not isinstance(transform_value, dict):
        raise HTTPException(status_code=400, detail="Некорректные метаданные страницы")
    if actual_width is not None and (
        width not in {None, actual_width} or height not in {None, actual_height}
    ):
        raise HTTPException(status_code=400, detail="Размер изображения не соответствует файлу")
    if source_type not in {"camera", "gallery", "files"}:
        raise HTTPException(status_code=400, detail="Неизвестный источник файла")
    try:
        stored = add_submission_attachment(
            submission_id,
            (upload_name, content, media),
            account["studentId"],
            {
                "clientId": stable_client_id,
                "pageOrder": page_order,
                "pageCount": page_count,
                "sourceType": source_type,
                "width": actual_width,
                "height": actual_height,
                "qualityWarnings": [str(value)[:120] for value in warnings_value[:8]],
                "transform": transform_value,
            },
        )
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if stored is None:
        raise HTTPException(status_code=404, detail="Черновик не найден")
    return stored


@router.patch("/submissions/{submission_id}/draft")
def save_draft(
    submission_id: str,
    body: DraftPatchBody,
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "student":
        raise HTTPException(status_code=403, detail="Черновик изменяет ученик")
    try:
        item = update_submission_draft(
            submission_id,
            account["studentId"],
            body.comment,
            body.orderedFileIds,
        )
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if item is None:
        raise HTTPException(status_code=404, detail="Черновик не найден")
    return item


@router.delete("/submissions/{submission_id}/attachments/{file_id}", status_code=204)
def delete_attachment(
    submission_id: str,
    file_id: int,
    account: dict[str, str] = Depends(require_account),
) -> None:
    if account["role"] != "student":
        raise HTTPException(status_code=403, detail="Черновик изменяет ученик")
    try:
        deleted = remove_submission_attachment(submission_id, file_id, account["studentId"])
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if not deleted:
        raise HTTPException(status_code=404, detail="Страница не найдена")


@router.post("/submissions/{submission_id}/finalize")
def submit_draft(
    submission_id: str,
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "student":
        raise HTTPException(status_code=403, detail="Работу отправляет ученик")
    try:
        item = finalize_submission(submission_id, account["studentId"])
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if item is None:
        raise HTTPException(status_code=404, detail="Черновик не найден")
    return item


@router.post("/submissions")
async def receive(
    file: list[UploadFile] = File(...),
    student: str = Form(...),
    student_id: str = Form(...),
    class_name: str = Form(...),
    assignment_id: str = Form(...),
    title: str = Form(...),
    subject: str = Form(""),
    criteria: str = Form("[]"),
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if not file or len(file) > MAX_FILES:
        raise HTTPException(
            status_code=415,
            detail=f"Нужен хотя бы один файл и не больше {MAX_FILES}",
        )
    uploads: list[tuple[str, bytes, str]] = []
    page_counts: list[int] = []
    for upload in file:
        name, content, media, _, _, page_count = await _read_upload(upload)
        uploads.append((name, content, media))
        page_counts.append(page_count)
    if sum(len(content) for _, content, _ in uploads) > MAX_TOTAL_BYTES:
        raise HTTPException(status_code=413, detail="Общий размер файлов больше 60 МБ")
    try:
        parsed = json.loads(criteria)
    except json.JSONDecodeError as error:
        raise HTTPException(status_code=422, detail="Критерии задания не прочитались") from error
    if not isinstance(parsed, list):
        raise HTTPException(status_code=422, detail="Критерии задания не прочитались")
    assignment = (
        _assignment_for_student(account, assignment_id)
        if account["role"] == "student"
        else get_assignment(assignment_id)
    )
    assignment_values = assignment or {}
    meta = {
        "student": account["name"] if account["role"] == "student" else student.strip()[:120],
        "studentId": account["studentId"] if account["role"] == "student" else student_id.strip()[:80],
        "classId": (
            str(assignment_values.get("classId") or account.get("classId") or "")
            if account["role"] == "student"
            else str(assignment_values.get("classId") or "")
        ),
        "className": (
            str(assignment_values.get("className") or "")
            if account["role"] == "student"
            else class_name.strip()[:40]
        ),
        "assignmentId": assignment_id.strip()[:80],
        "title": (
            str(assignment_values.get("title") or assignment_id)[:200]
            if account["role"] == "student"
            else title.strip()[:200]
        ),
        "subject": (
            str(assignment_values.get("subject") or "")[:80]
            if account["role"] == "student"
            else subject.strip()[:80]
        ),
        "criteria": normalize_criteria(
            assignment_values.get("criteria") if account["role"] == "student" else parsed
        ),
        "teacherId": (
            str(assignment.get("teacherId") or "teacher-demo")
            if account["role"] == "student" and assignment is not None
            else account["id"]
        ),
        "source": "STUDENT_UPLOAD" if account["role"] == "student" else "TEACHER_UPLOAD",
    }
    try:
        return create_submission(uploads, meta, page_counts)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error


@router.patch("/submissions/{submission_id}")
def save(
    submission_id: str,
    changes: dict[str, object],
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Оценку подтверждает учитель.")
    if not submission_id.startswith("srv-"):
        raise HTTPException(status_code=404, detail="Работа не найдена")
    current = get_submission(submission_id)
    if (
        current is None
        or current.get("uploadStatus") == "DRAFT"
        or not teacher_owns(current, account["id"])
    ):
        raise HTTPException(status_code=404, detail="Работа не найдена")
    editable = {
        "grade",
        "comment",
        "criteria",
        "annotations",
        "status",
        "draftSaved",
        "suggestedGrade",
        "suggestedReason",
    }
    changes = {key: value for key, value in changes.items() if key in editable}
    try:
        saved = update_submission(submission_id, changes, account["id"])
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if saved is None:
        raise HTTPException(status_code=404, detail="Работа не найдена")
    return saved


class AssignmentChange(BaseModel):
    assignmentId: str = Field(min_length=1, max_length=80)


@router.post("/submissions/{submission_id}/assignment")
def change_assignment(
    submission_id: str,
    body: AssignmentChange,
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Задание меняет учитель.")
    current = get_submission(submission_id) if submission_id.startswith("srv-") else None
    if current is None or current.get("uploadStatus") == "DRAFT" or not teacher_owns(current, account["id"]):
        raise HTTPException(status_code=404, detail="Работа не найдена")
    assignment = next(
        (item for item in list_assignments(account) if item.get("id") == body.assignmentId),
        None,
    )
    if assignment is None:
        raise HTTPException(status_code=404, detail="Задание не найдено")
    same_class = (
        assignment.get("classId") == current.get("classId")
        if current.get("classId") and assignment.get("classId")
        else assignment.get("className") == current.get("className")
    )
    if not same_class:
        raise HTTPException(status_code=422, detail="Задание выдано другому классу")
    try:
        saved = reassign_submission(submission_id, assignment)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if saved is None:
        raise HTTPException(status_code=404, detail="Работа не найдена")
    return saved


_STORED_GAP = r"[^\S\n]*"
_STORED_EQUATION = re.compile(
    rf"(?<!\d)\d{{1,6}}{_STORED_GAP}[+\-−–—*×xх/÷:]{_STORED_GAP}\d{{1,6}}{_STORED_GAP}={_STORED_GAP}\d{{1,6}}(?!\d)"
)
_STORED_DASH_EQUATION = re.compile(
    rf"(?<!\d)\d{{1,6}}{_STORED_GAP}[+\-−–]{_STORED_GAP}\d{{1,6}}{_STORED_GAP}[\-−–]{_STORED_GAP}\d{{1,6}}(?!\d)"
)


def _solution_was_read(item: dict[str, object]) -> bool:
    recognition = item.get("recognition")
    raw_blocks = recognition.get("blocks") if isinstance(recognition, dict) else None
    if not isinstance(raw_blocks, list) or not raw_blocks:
        return True
    texts = [str(block.get("text") or "").strip() for block in raw_blocks if isinstance(block, dict)]
    texts = [text for text in texts if text]
    if not texts:
        return False
    joined = "\n".join(texts)
    if _STORED_EQUATION.search(joined) or _STORED_DASH_EQUATION.search(joined):
        return True
    substantial = [text for text in texts if len(text) >= 12 and sum(char.isalpha() for char in text) >= 6]
    short = sum(1 for text in texts if len(text) < 8)
    if len(texts) >= 10 and short / len(texts) >= 0.6 and len(substantial) <= 2:
        return False
    return True


def _reusable_draft(item: dict[str, object]) -> bool:
    if item.get("processingStatus") != "DRAFT_READY":
        return False
    meta = item.get("reviewMetadata")
    warnings = meta.get("warnings") if isinstance(meta, dict) else None
    if isinstance(warnings, list) and any(
        "не вернула массив issues" in str(warning) or str(warning).startswith("Оценивание недоступно")
        for warning in warnings
    ):
        return False
    issues = item.get("reviewIssues")
    has_issues = isinstance(issues, list) and bool(issues)
    unlocated = has_issues and not any(isinstance(issue, dict) and issue.get("bbox") for issue in issues)
    if unlocated and isinstance(warnings, list) and any("без разметки на фото" in str(warning) for warning in warnings):
        return False
    has_grade = isinstance(item.get("suggestedGrade"), int) and not isinstance(item.get("suggestedGrade"), bool)
    reason = str(item.get("suggestedReason") or "")
    if not has_issues and reason.startswith("Черновик требует подтверждения преподавателя. Основной vision-сервис"):
        return False
    if not has_issues and not _solution_was_read(item):
        return False
    return has_issues or has_grade


@router.post("/submissions/{submission_id}/check")
def check(
    submission_id: str,
    force: bool = False,
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Проверку запускает учитель.")
    item = get_submission(submission_id)
    if (
        item is None
        or item.get("uploadStatus") == "DRAFT"
        or not teacher_owns(item, account["id"])
    ):
        raise HTTPException(status_code=404, detail="Работа не найдена")
    if item.get("status") == "completed":
        return item
    if _reusable_draft(item) and not force:
        return item
    files = item.get("files")
    uploads: list[tuple[str, Path, str]] = []
    invalid_files = not isinstance(files, list) or not files
    stored_files = sorted(
        (stored for stored in files if isinstance(stored, dict)),
        key=lambda stored: int(stored.get("pageOrder") or 0),
    ) if isinstance(files, list) else []
    if len(stored_files) != len(files if isinstance(files, list) else []):
        invalid_files = True
    for stored in stored_files:
        if not isinstance(stored.get("id"), int) or int(stored.get("pageCount") or 1) != 1:
            invalid_files = True
            continue
        media_type = str(stored.get("mediaType") or "")
        if not (media_type.startswith("image/") or media_type == "application/pdf"):
            invalid_files = True
            continue
        try:
            path, name, actual_media = open_file(stored["id"])
        except FileNotFoundError:
            invalid_files = True
            continue
        if actual_media != media_type:
            invalid_files = True
            continue
        uploads.append((name, path, actual_media))
    if invalid_files or len(uploads) != len(stored_files):
        saved = update_submission(
            submission_id,
            {
                "processingStatus": "NEEDS_HUMAN_REVIEW",
                "suggestedGrade": None,
                "suggestedReason": "Файлы требуют ручной проверки преподавателя.",
                "draftSaved": True,
            },
            account["id"],
        )
        assert saved is not None
        return saved
    if not uploads:
        saved = update_submission(
            submission_id,
            {
                "processingStatus": "NEEDS_HUMAN_REVIEW",
                "suggestedGrade": None,
                "suggestedReason": "Нет поддерживаемых изображений для автоматической проверки.",
                "draftSaved": True,
            },
            account["id"],
        )
        assert saved is not None
        return saved
    normalized_criteria = normalize_criteria(item.get("criteria"))
    try:
        started = start_submission_review(submission_id, account["id"])
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    if started is None:
        raise HTTPException(status_code=404, detail="Работа не найдена")
    current, review_epoch = started
    if current.get("status") == "completed":
        return current
    assignment = get_assignment(str(item.get("assignmentId") or ""))
    assignment_parts = [str(item.get("title") or "")]
    if assignment:
        assignment_parts.extend(
            str(assignment.get(key) or "")
            for key in ("description", "instructions", "items")
        )
    if str(item.get("assignmentId") or "").startswith(FREE_ASSIGNMENT_PREFIX):
        assignment_parts = [
            f"Задание не указано. Предмет: {item.get('subject') or 'не указан'}. "
            "Определи задачу по самой работе и проверь её по существу."
        ]
    assignment_context = "\n".join(part for part in assignment_parts if part.strip())[:8000]
    try:
        result = forward_review(
            submission_id,
            uploads,
            normalized_criteria,
            assignment_context,
        )
    except httpx.HTTPStatusError as error:
        if error.response.status_code in {413, 415, 422}:
            saved = finish_submission_review(
                submission_id,
                account["id"],
                review_epoch,
                {
                    "processingStatus": "NEEDS_HUMAN_REVIEW",
                    "suggestedGrade": None,
                    "suggestedReason": "Формат работы требует ручной проверки преподавателя.",
                    "draftSaved": True,
                },
            )
            assert saved is not None
            return saved
        finish_submission_review(
            submission_id,
            account["id"],
            review_epoch,
            {"processingStatus": "FAILED", "suggestedReason": "AI-сервис не завершил проверку."},
        )
        raise HTTPException(status_code=502, detail="AI-сервис не завершил проверку") from error
    except httpx.HTTPError as error:
        finish_submission_review(
            submission_id,
            account["id"],
            review_epoch,
            {"processingStatus": "FAILED", "suggestedReason": "AI-сервис не завершил проверку."},
        )
        raise HTTPException(status_code=502, detail="AI-сервис не завершил проверку") from error
    issues = result.get("issues") if isinstance(result.get("issues"), list) else []
    annotations = []
    for issue in issues:
        if not isinstance(issue, dict) or not isinstance(issue.get("bbox"), dict):
            continue
        box = issue["bbox"]
        try:
            annotations.append(
                {
                    "id": str(issue["issue_id"]),
                    "pageId": str(issue["page_id"]),
                    "x": float(box["x"]),
                    "y": float(box["y"]),
                    "width": float(box["width"]),
                    "height": float(box["height"]),
                    "label": str(issue["explanation"]),
                    "criterionId": str(issue["rubric_criterion_id"]),
                    "status": "pending",
                    "verificationStatus": str(issue["verification_status"]),
                }
            )
        except (KeyError, TypeError, ValueError):
            continue
    saved = finish_submission_review(
        submission_id,
        account["id"],
        review_epoch,
        {
            "processingStatus": result.get("status", "NEEDS_HUMAN_REVIEW"),
            "recognition": {
                "transcription": result.get("transcription", ""),
                "blocks": result.get("blocks", []),
                "pages": result.get("pages", []),
            },
            "reviewIssues": issues,
            "reviewMetadata": {
                "models": result.get("model_versions", {}),
                "prompts": result.get("prompt_versions", {}),
                "warnings": result.get("warnings", []),
                "timingsMs": result.get("timings_ms", {}),
            },
            "annotations": annotations,
            "suggestedGrade": result.get("suggested_grade"),
            "suggestedReason": result.get("suggested_reason", ""),
            "draftSaved": True,
        },
    )
    assert saved is not None
    return saved
