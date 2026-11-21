from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select

from db.models import WorkGrade
from features.archive import open_session


def _grade_value(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    grade = int(value)
    return grade if 1 <= grade <= 5 else None


def sync_work_grade(item: dict[str, object], teacher_id: str = "") -> None:
    submission_id = str(item.get("id") or "")
    if not submission_id:
        return
    session = open_session()
    try:
        row = session.get(WorkGrade, submission_id)
        grade = _grade_value(item.get("grade"))
        if item.get("status") != "completed" or grade is None:
            if row is not None:
                session.delete(row)
            session.commit()
            return
        if row is None:
            row = WorkGrade(submission_id=submission_id, grade=grade)
            session.add(row)
        row.student_id = str(item.get("studentId") or "")[:80]
        row.student_name = str(item.get("student") or "")[:120]
        row.class_name = str(item.get("className") or "")[:40]
        row.subject = str(item.get("subject") or "")[:80]
        row.title = str(item.get("title") or "")[:200]
        row.teacher_id = (teacher_id or str(item.get("teacherId") or ""))[:80]
        row.grade = grade
        row.comment = str(item.get("comment") or "")[:4000]
        row.graded_at = datetime.now(timezone.utc)
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def list_work_grades() -> list[dict[str, object]]:
    from features.submissions import list_submissions

    session = open_session()
    try:
        known = set(session.scalars(select(WorkGrade.submission_id)).all())
    finally:
        session.close()
    for item in list_submissions():
        if item.get("status") == "completed" and item.get("id") not in known:
            sync_work_grade(item)
    session = open_session()
    try:
        rows = session.scalars(select(WorkGrade).order_by(WorkGrade.graded_at.desc())).all()
        return [
            {
                "id": row.submission_id,
                "studentId": row.student_id,
                "student": row.student_name,
                "className": row.class_name,
                "subject": row.subject,
                "title": row.title,
                "teacherId": row.teacher_id,
                "grade": row.grade,
                "comment": row.comment,
                "gradedAt": row.graded_at.isoformat() if row.graded_at else "",
            }
            for row in rows
        ]
    finally:
        session.close()
