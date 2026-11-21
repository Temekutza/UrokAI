from fastapi.testclient import TestClient
import pytest

from main import app
from tests.support import PNG, auth_headers

client = TestClient(app)


def create_work(headers: dict[str, str]) -> str:
    response = client.post(
        "/submissions",
        headers=headers,
        files=[("file", ("work.png", PNG, "image/png"))],
        data={
            "student": "Ученик",
            "student_id": "student-demo",
            "class_name": "5В",
            "assignment_id": "task-1",
            "title": "12 + 7",
            "subject": "Математика",
            "criteria": '[{"id":"criterion-1","label":"Верное вычисление","result":"teacher"}]',
        },
    )
    assert response.status_code == 200
    return response.json()["id"]


def test_structured_review_is_saved_as_teacher_draft(monkeypatch) -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)

    def fake_review(*_args, **_kwargs):
        return {
            "status": "DRAFT_READY",
            "transcription": "12 + 7 = 20",
            "blocks": [{"block_id": "page-1-block-1", "text": "12 + 7 = 20"}],
            "pages": [{"page_id": "page-1"}],
            "issues": [
                {
                    "issue_id": "issue-1",
                    "page_id": "page-1",
                    "bbox": {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.1},
                    "explanation": "Сумма вычислена неверно.",
                    "rubric_criterion_id": "criterion-1",
                    "verification_status": "VERIFIED_SUGGESTION",
                }
            ],
            "suggested_grade": 4,
            "suggested_reason": "Нужно подтверждение учителя.",
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    response = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["processingStatus"] == "DRAFT_READY"
    assert body["status"] == "pending"
    assert body["draftSaved"] is True
    assert body["annotations"][0]["pageId"] == "page-1"
    assert body["grade"] is None
    assert all(item["id"] != submission_id for item in client.get("/grades", headers=headers).json()["items"])


@pytest.mark.parametrize(
    ("status", "reason"),
    [
        ("VISION_SERVICE_UNAVAILABLE", "Сервис распознавания временно недоступен"),
        ("VISION_TIMEOUT", "Сервис распознавания не ответил вовремя"),
        ("MODEL_NOT_LOADED", "Модель распознавания не загружена"),
        ("RECOGNITION_INVALID_OUTPUT", "Некорректный результат распознавания"),
        ("NEEDS_BETTER_IMAGE", "Нужно более качественное фото"),
        ("NEEDS_HUMAN_REVIEW", "Нужна проверка преподавателя"),
    ],
)
def test_processing_failure_status_is_saved_without_grade(monkeypatch, status, reason) -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    monkeypatch.setattr(
        "api.submissions.forward_review",
        lambda *_args, **_kwargs: {
            "status": status,
            "transcription": "",
            "blocks": [],
            "pages": [{"page_id": "page-1", "status": status}],
            "issues": [],
            "suggested_grade": None,
            "suggested_reason": reason,
        },
    )
    response = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["processingStatus"] == status
    assert body["suggestedReason"] == reason
    assert body["grade"] is None
    assert body["status"] == "pending"


def test_incomplete_grading_draft_is_checked_again(monkeypatch) -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    calls = {"count": 0}

    def fake_review(*_args, **_kwargs):
        calls["count"] += 1
        if calls["count"] == 1:
            return {
                "status": "DRAFT_READY",
                "transcription": "обрывок",
                "blocks": [],
                "pages": [{"page_id": "page-1"}],
                "issues": [],
                "suggested_grade": None,
                "suggested_reason": "Черновик без оценки.",
                "warnings": ["Модель оценивания не вернула массив issues"],
            }
        return {
            "status": "DRAFT_READY",
            "transcription": "12 + 7 = 20",
            "blocks": [],
            "pages": [{"page_id": "page-1"}],
            "issues": [{
                "issue_id": "issue-2",
                "page_id": "page-1",
                "bbox": {"x": 0.1, "y": 0.2, "width": 0.4, "height": 0.1},
                "explanation": "Сумма вычислена неверно.",
                "rubric_criterion_id": "criterion-1",
                "verification_status": "VERIFIED_SUGGESTION",
            }],
            "suggested_grade": 3,
            "suggested_reason": "Черновик требует подтверждения преподавателя.",
            "warnings": [],
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    first = client.post(f"/submissions/{submission_id}/check", headers=headers)
    second = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert first.status_code == 200
    assert second.status_code == 200
    assert calls["count"] == 2
    assert second.json()["suggestedGrade"] == 3
    assert second.json()["reviewIssues"][0]["explanation"] == "Сумма вычислена неверно."
    third = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert third.status_code == 200
    assert calls["count"] == 2


def test_boilerplate_ocr_draft_without_remarks_is_checked_again(monkeypatch) -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    calls = {"count": 0}

    def fake_review(*_args, **_kwargs):
        calls["count"] += 1
        if calls["count"] == 1:
            return {
                "status": "DRAFT_READY",
                "transcription": "18 + 9 = 19",
                "blocks": [],
                "pages": [{"page_id": "page-1"}],
                "issues": [],
                "suggested_grade": 2,
                "suggested_reason": (
                    "Черновик требует подтверждения преподавателя. "
                    "Основной vision-сервис недоступен: использован резервный OCR; "
                    "проверьте фрагменты с пометкой «неуверенно»."
                ),
                "warnings": ["использован резервный OCR"],
            }
        return {
            "status": "DRAFT_READY",
            "transcription": "18 + 9 = 19",
            "blocks": [],
            "pages": [{"page_id": "page-1"}],
            "issues": [{
                "issue_id": "issue-sum",
                "page_id": "page-1",
                "bbox": {"x": 0.1, "y": 0.2, "width": 0.4, "height": 0.1},
                "explanation": "В примере 18 + 9 записан результат 19, верно 27.",
                "rubric_criterion_id": "criterion-1",
                "verification_status": "VERIFIED_SUGGESTION",
            }],
            "suggested_grade": 3,
            "suggested_reason": "В примере 18 + 9 записан результат 19, верно 27.",
            "warnings": [],
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    first = client.post(f"/submissions/{submission_id}/check", headers=headers)
    second = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert first.status_code == 200
    assert second.status_code == 200
    assert calls["count"] == 2
    assert second.json()["suggestedGrade"] == 3
    assert "верно 27" in second.json()["reviewIssues"][0]["explanation"]


def test_fragmentary_draft_is_not_reused(monkeypatch) -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    scraps = [{"text": text} for text in ("X =", "No3", "free", "in f", "/", "2 a", "0+ 9", "-2 а", "30:43")]
    scraps.append({"text": "Вычислить скалярное произведение векторов"})
    calls = {"count": 0}

    def fake_review(*_args, **_kwargs):
        calls["count"] += 1
        if calls["count"] == 1:
            return {
                "status": "DRAFT_READY",
                "transcription": "free",
                "blocks": scraps,
                "pages": [{"page_id": "page-1"}],
                "issues": [],
                "suggested_grade": 2,
                "suggested_reason": "Замечаний по решению нет.",
                "warnings": [],
            }
        return {
            "status": "NEEDS_HUMAN_REVIEW",
            "transcription": "free",
            "blocks": scraps,
            "pages": [{"page_id": "page-1"}],
            "issues": [],
            "suggested_grade": None,
            "suggested_reason": "Ход решения на фото не удалось прочитать, поэтому проверка не выполнена.",
            "warnings": [],
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    first = client.post(f"/submissions/{submission_id}/check", headers=headers)
    second = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert first.status_code == 200
    assert second.json()["processingStatus"] == "NEEDS_HUMAN_REVIEW"
    assert second.json()["suggestedGrade"] is None
    assert calls["count"] == 2
    third = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert third.status_code == 200
    assert calls["count"] == 3


def test_student_cannot_start_or_confirm_review() -> None:
    teacher = auth_headers(client)
    submission_id = create_work(teacher)
    student_client = TestClient(app)
    student = auth_headers(student_client, "student", "student", "student")
    assert student_client.post(f"/submissions/{submission_id}/check", headers=student).status_code == 403
    assert student_client.patch(
        f"/submissions/{submission_id}",
        headers=student,
        json={"grade": 5, "status": "completed"},
    ).status_code == 403


def test_cannot_confirm_without_grade() -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    response = client.patch(
        f"/submissions/{submission_id}",
        headers=headers,
        json={"status": "completed", "grade": None},
    )
    assert response.status_code == 422


def test_boundary_grades_publish_once_and_fraction_is_rejected() -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    for grade in (1, 5):
        saved = client.patch(
            f"/submissions/{submission_id}",
            headers=headers,
            json={"grade": grade, "status": "completed", "comment": "граница"},
        )
        assert saved.status_code == 200, saved.text
        matches = [item for item in client.get("/grades", headers=headers).json()["items"] if item["id"] == submission_id]
        assert len(matches) == 1
        assert matches[0]["grade"] == grade

    raw = TestClient(app, raise_server_exceptions=False)
    fraction = raw.patch(
        f"/submissions/{submission_id}",
        headers=headers,
        json={"grade": 5.9, "status": "completed"},
    )
    assert fraction.status_code == 422
    stored = next(item for item in client.get("/submissions", headers=headers).json()["items"] if item["id"] == submission_id)
    assert stored["grade"] == 5


def test_work_can_be_moved_to_another_assignment(monkeypatch) -> None:
    headers = auth_headers(client)
    for assignment_id, title, subject, class_name in (
        ("russian-folklore", "Фольклор", "Русский язык", "5В"),
        ("other-class", "Чужой класс", "Русский язык", "7А"),
    ):
        saved = client.put(
            f"/assignments/{assignment_id}",
            headers=headers,
            json={
                "title": title,
                "subject": subject,
                "className": class_name,
                "criteria": ["Раскрыта тема", "Приведены примеры"],
                "status": "published",
            },
        )
        assert saved.status_code == 200, saved.text
    submission_id = create_work(headers)

    def fake_review(*_args, **_kwargs):
        return {
            "status": "DRAFT_READY",
            "blocks": [{"block_id": "page-1-block-1", "text": "12 + 7 = 20"}],
            "issues": [
                {
                    "issue_id": "issue-1",
                    "page_id": "page-1",
                    "bbox": {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.1},
                    "explanation": "Сумма неверна.",
                    "rubric_criterion_id": "criterion-1",
                    "verification_status": "VERIFIED_SUGGESTION",
                }
            ],
            "suggested_grade": 4,
            "suggested_reason": "Сумма неверна.",
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    assert client.post(f"/submissions/{submission_id}/check", headers=headers).status_code == 200

    foreign = client.post(
        f"/submissions/{submission_id}/assignment", headers=headers, json={"assignmentId": "other-class"}
    )
    assert foreign.status_code == 422

    moved = client.post(
        f"/submissions/{submission_id}/assignment", headers=headers, json={"assignmentId": "russian-folklore"}
    )
    assert moved.status_code == 200, moved.text
    body = moved.json()
    assert (body["assignmentId"], body["title"], body["subject"]) == ("russian-folklore", "Фольклор", "Русский язык")
    assert [item["label"] for item in body["criteria"]] == ["Раскрыта тема", "Приведены примеры"]
    assert body["processingStatus"] == "UPLOADED"
    assert body["annotations"] == [] and body["reviewIssues"] == []
    assert body["suggestedGrade"] is None and body["suggestedReason"] == ""

    student = auth_headers(TestClient(app), "student", "student", "student")
    denied = client.post(
        f"/submissions/{submission_id}/assignment", headers=student, json={"assignmentId": "russian-folklore"}
    )
    assert denied.status_code == 403


def test_student_does_not_receive_draft_grade_before_publication(monkeypatch) -> None:
    teacher = auth_headers(client)
    assignment = client.put(
        "/assignments/task-1",
        headers=teacher,
        json={
            "title": "Пример",
            "classId": "grade-5",
            "className": "5В",
            "status": "published",
        },
    )
    assert assignment.status_code == 200, assignment.text
    student_client = TestClient(app)
    student = auth_headers(student_client, "student", "student", "student")
    created = student_client.post(
        "/submissions",
        headers=student,
        files=[("file", ("own.png", PNG, "image/png"))],
        data={
            "student": "Соколов Илья",
            "student_id": "student-demo",
            "class_name": "5В",
            "assignment_id": "task-1",
            "title": "Пример",
            "criteria": "[]",
        },
    )
    assert created.status_code == 200, created.text
    submission_id = created.json()["id"]

    def fake_review(*_args, **_kwargs):
        return {
            "status": "DRAFT_READY",
            "transcription": "7 × 8 = 54",
            "blocks": [{"block_id": "page-1-block-1", "text": "7 × 8 = 54"}],
            "pages": [{"page_id": "page-1"}],
            "issues": [],
            "suggested_grade": 2,
            "suggested_reason": "Верно 56. Черновик учителя.",
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    checked = client.post(f"/submissions/{submission_id}/check", headers=teacher)
    assert checked.status_code == 200, checked.text
    own = next(item for item in student_client.get("/submissions", headers=student).json()["items"] if item["id"] == submission_id)
    assert own["grade"] is None
    assert own.get("suggestedGrade") is None
    assert all(item["id"] != submission_id for item in student_client.get("/grades", headers=student).json()["items"])


def test_later_model_does_not_replace_confirmed_teacher_decision(monkeypatch) -> None:
    headers = auth_headers(client)
    submission_id = create_work(headers)
    teacher_mark = [{
        "id": "human-1", "pageId": "page-1", "x": 0.1, "y": 0.1, "width": 0.2, "height": 0.2,
        "label": "решение учителя", "criterionId": "criterion-1", "status": "accepted",
    }]
    saved = client.patch(
        f"/submissions/{submission_id}",
        headers=headers,
        json={"grade": 4, "status": "completed", "comment": "принято", "annotations": teacher_mark},
    )
    assert saved.status_code == 200, saved.text

    def fake_review(*_args, **_kwargs):
        return {
            "status": "DRAFT_READY",
            "transcription": "7 × 8 = 54",
            "blocks": [],
            "pages": [{"page_id": "page-1"}],
            "issues": [{
                "issue_id": "late-1",
                "page_id": "page-1",
                "bbox": {"x": 0.2, "y": 0.2, "width": 0.3, "height": 0.2},
                "explanation": "Поздняя модель предлагает другое.",
                "rubric_criterion_id": "criterion-1",
                "verification_status": "VERIFIED_SUGGESTION",
            }],
            "suggested_grade": 2,
            "suggested_reason": "поздний ответ",
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    response = client.post(f"/submissions/{submission_id}/check", headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "completed"
    assert body["grade"] == 4
    assert body["annotations"][0]["id"] == "human-1"
    assert body["comment"] == "принято"


def test_student_draft_uses_published_rubric_and_late_check_cannot_overwrite_grade(monkeypatch) -> None:
    teacher = auth_headers(client)
    published = client.put(
        "/assignments/rubric-work",
        headers=teacher,
        json={
            "title": "Проверка критерия",
            "classId": "grade-5",
            "className": "5В",
            "status": "published",
            "criteria": ["Правильный ответ", "Показан ход решения"],
        },
    )
    assert published.status_code == 200, published.text
    student = auth_headers(client, "student", "student", "student")
    draft = client.post(
        "/submissions/drafts",
        headers={**student, "Idempotency-Key": "rubric-draft"},
        json={"assignmentId": "rubric-work", "comment": "Мой комментарий"},
    )
    assert draft.status_code == 200, draft.text
    submission_id = draft.json()["id"]
    attached = client.post(
        f"/submissions/{submission_id}/attachments",
        headers=student,
        files={"file": ("work.png", PNG, "image/png")},
        data={"client_id": "rubric-page", "page_order": "1", "source_type": "files"},
    )
    assert attached.status_code == 200, attached.text
    assert client.post(f"/submissions/{submission_id}/finalize", headers=student).status_code == 200

    captured: dict[str, object] = {}

    def fake_review(_submission_id, _uploads, criteria, _context):
        captured["criteria"] = criteria
        confirmed = client.patch(
            f"/submissions/{submission_id}",
            headers=teacher,
            json={"grade": 5, "status": "completed", "comment": "Подтверждено учителем"},
        )
        assert confirmed.status_code == 200, confirmed.text
        return {
            "status": "DRAFT_READY",
            "transcription": "устаревший результат",
            "blocks": [],
            "pages": [{"page_id": "page-1"}],
            "issues": [],
            "suggested_grade": 2,
            "suggested_reason": "Устаревший ответ модели",
        }

    monkeypatch.setattr("api.submissions.forward_review", fake_review)
    checked = client.post(f"/submissions/{submission_id}/check", headers=teacher)
    assert checked.status_code == 200, checked.text
    assert captured["criteria"] == [
        {"id": "criterion-1", "label": "Правильный ответ"},
        {"id": "criterion-2", "label": "Показан ход решения"},
    ]
    assert checked.json()["status"] == "completed"
    assert checked.json()["grade"] == 5
    assert checked.json()["comment"] == "Подтверждено учителем"
    own_grades = client.get("/grades", headers=student).json()["items"]
    assert any(item["id"] == submission_id and item["grade"] == 5 for item in own_grades)
