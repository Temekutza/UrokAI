import io

from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfWriter

from db.models import CabinetAccount
from features.accounts import hash_password
from features.archive import open_session
from main import app
from tests.support import PNG, auth_headers


client = TestClient(app)


def _png(color: tuple[int, int, int]) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", (2, 2), color).save(output, format="PNG")
    return output.getvalue()


def _publish(headers: dict[str, str], assignment_id: str = "mobile-work") -> None:
    response = client.put(
        f"/assignments/{assignment_id}",
        headers=headers,
        json={
            "title": "Работа с телефона",
            "classId": "grade-5",
            "className": "5В",
            "status": "published",
            "subject": "Математика",
            "criteria": ["Читаемость"],
        },
    )
    assert response.status_code == 200, response.text


def _draft(headers: dict[str, str], key: str = "draft-key") -> dict[str, object]:
    response = client.post(
        "/submissions/drafts",
        headers={**headers, "Idempotency-Key": key},
        json={"assignmentId": "mobile-work", "comment": "Две страницы"},
    )
    assert response.status_code == 200, response.text
    return response.json()


def _page(
    headers: dict[str, str],
    submission_id: str,
    client_id: str,
    order: int,
) -> dict[str, object]:
    response = client.post(
        f"/submissions/{submission_id}/attachments",
        headers={**headers, "Idempotency-Key": client_id},
        files={"file": (f"page-{order}.png", PNG, "image/png")},
        data={
            "client_id": client_id,
            "page_order": str(order),
            "source_type": "camera" if order == 1 else "gallery",
            "width": "1",
            "height": "1",
            "quality_warnings": '["Низкое разрешение"]',
            "transform": '{"rotation":90}',
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_draft_upload_reorder_and_finalize_is_server_confirmed() -> None:
    teacher = auth_headers(client)
    _publish(teacher)
    student_client = TestClient(app)
    student = auth_headers(student_client, "student", "student", "student")

    first_draft = _draft(student)
    repeated_draft = _draft(student)
    assert repeated_draft["id"] == first_draft["id"]
    submission_id = str(first_draft["id"])

    first = _page(student, submission_id, "page-one", 1)
    repeated = _page(student, submission_id, "page-one", 1)
    second = _page(student, submission_id, "page-two", 2)
    assert repeated["id"] == first["id"]

    assert client.get("/submissions", headers=teacher).json()["items"] == []
    assert client.get(f"/files/{first['id']}", headers=teacher).status_code == 404
    assert student_client.get(f"/files/{first['id']}", headers=student).status_code == 200

    reordered = student_client.patch(
        f"/submissions/{submission_id}/draft",
        headers=student,
        json={
            "comment": "Сначала вторая",
            "orderedFileIds": [second["id"], first["id"]],
        },
    )
    assert reordered.status_code == 200, reordered.text
    assert [page["id"] for page in reordered.json()["files"]] == [second["id"], first["id"]]

    finalized = student_client.post(f"/submissions/{submission_id}/finalize", headers=student)
    assert finalized.status_code == 200, finalized.text
    assert finalized.json()["uploadStatus"] == "SUBMITTED"
    assert finalized.json()["status"] == "pending"
    repeated_finalize = student_client.post(f"/submissions/{submission_id}/finalize", headers=student)
    assert repeated_finalize.status_code == 200
    assert repeated_finalize.json()["submittedAt"] == finalized.json()["submittedAt"]

    visible = client.get("/submissions", headers=teacher).json()["items"]
    work = next(item for item in visible if item["id"] == submission_id)
    assert [page["id"] for page in work["files"]] == [second["id"], first["id"]]
    assert client.get(f"/files/{first['id']}", headers=teacher).status_code == 200


def test_assignment_ownership_and_attachment_access_are_enforced() -> None:
    teacher = auth_headers(client)
    _publish(teacher)
    student = auth_headers(client, "student", "student", "student")
    draft = _draft(student, "owner-key")

    session = open_session()
    try:
        session.add(
            CabinetAccount(
                account_id="student-other-account",
                role="student",
                name="Другой ученик",
                login="other-student",
                password=hash_password("other-student"),
                student_id="student-other",
                class_id="grade-5",
            )
        )
        session.commit()
    finally:
        session.close()
    other = auth_headers(client, "student", "other-student", "other-student")
    forbidden = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=other,
        files={"file": ("page.png", PNG, "image/png")},
        data={"client_id": "forged", "source_type": "files"},
    )
    assert forbidden.status_code == 404

    unavailable = client.post(
        "/submissions/drafts",
        headers={**student, "Idempotency-Key": "missing"},
        json={"assignmentId": "missing-assignment"},
    )
    assert unavailable.status_code == 404


def test_corrupt_image_and_pdf_are_rejected() -> None:
    teacher = auth_headers(client)
    _publish(teacher)
    student = auth_headers(client, "student", "student", "student")
    draft = _draft(student, "validation-key")

    corrupt_image = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=student,
        files={"file": ("bad.png", b"\x89PNG\r\n\x1a\nbroken", "image/png")},
        data={"client_id": "bad-image", "source_type": "files"},
    )
    assert corrupt_image.status_code == 415

    corrupt_pdf = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=student,
        files={"file": ("bad.pdf", b"%PDF-1.7\nbroken document", "application/pdf")},
        data={"client_id": "bad-pdf", "source_type": "files"},
    )
    assert corrupt_pdf.status_code == 415


def test_valid_pdf_is_kept_and_deleted_draft_cannot_finalize() -> None:
    teacher = auth_headers(client)
    _publish(teacher)
    student = auth_headers(client, "student", "student", "student")
    draft = _draft(student, "pdf-key")
    output = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    writer.write(output)
    uploaded = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=student,
        files={"file": ("worksheet.pdf", output.getvalue(), "application/pdf")},
        data={"client_id": "pdf-page", "source_type": "files"},
    )
    assert uploaded.status_code == 200, uploaded.text
    file_id = uploaded.json()["id"]
    assert uploaded.json()["mediaType"] == "application/pdf"
    removed = client.delete(
        f"/submissions/{draft['id']}/attachments/{file_id}",
        headers=student,
    )
    assert removed.status_code == 204
    assert client.get(f"/files/{file_id}", headers=student).status_code == 404
    finalized = client.post(f"/submissions/{draft['id']}/finalize", headers=student)
    assert finalized.status_code == 409
    assert client.get("/submissions", headers=teacher).json()["items"] == []


def test_draft_key_client_id_and_single_attempt_cannot_be_rebound() -> None:
    teacher = auth_headers(client)
    _publish(teacher)
    _publish(teacher, "other-mobile-work")
    student = auth_headers(client, "student", "student", "student")
    draft = _draft(student, "stable-key")
    wrong_assignment = client.post(
        "/submissions/drafts",
        headers={**student, "Idempotency-Key": "stable-key"},
        json={"assignmentId": "other-mobile-work"},
    )
    assert wrong_assignment.status_code == 409

    first = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=student,
        files={"file": ("first.png", _png((255, 0, 0)), "image/png")},
        data={"client_id": "stable-page", "page_order": "1", "source_type": "files"},
    )
    assert first.status_code == 200, first.text
    rebound = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=student,
        files={"file": ("second.png", _png((0, 0, 255)), "image/png")},
        data={"client_id": "stable-page", "page_order": "1", "source_type": "files"},
    )
    assert rebound.status_code == 409

    second_draft = _draft(student, "second-attempt")
    second_page = _page(student, str(second_draft["id"]), "second-page", 1)
    finalized = client.post(f"/submissions/{draft['id']}/finalize", headers=student)
    assert finalized.status_code == 200
    duplicate = client.post(f"/submissions/{second_draft['id']}/finalize", headers=student)
    assert duplicate.status_code == 409
    assert second_page["id"] != first.json()["id"]

    linked_delete = client.delete(f"/files/{first.json()['id']}", headers=teacher)
    assert linked_delete.status_code == 409


def test_multi_page_pdf_is_saved_but_sent_to_manual_review() -> None:
    teacher = auth_headers(client)
    _publish(teacher)
    student = auth_headers(client, "student", "student", "student")
    draft = _draft(student, "multi-pdf")
    output = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    writer.add_blank_page(width=595, height=842)
    writer.write(output)
    uploaded = client.post(
        f"/submissions/{draft['id']}/attachments",
        headers=student,
        files={"file": ("two-pages.pdf", output.getvalue(), "application/pdf")},
        data={"client_id": "multi-pdf-page", "source_type": "files"},
    )
    assert uploaded.status_code == 200, uploaded.text
    assert uploaded.json()["pageCount"] == 2
    finalized = client.post(f"/submissions/{draft['id']}/finalize", headers=student)
    assert finalized.status_code == 200, finalized.text
    checked = client.post(f"/submissions/{draft['id']}/check", headers=teacher)
    assert checked.status_code == 200, checked.text
    assert checked.json()["processingStatus"] == "NEEDS_HUMAN_REVIEW"
