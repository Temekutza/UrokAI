from fastapi.testclient import TestClient

from main import app
from tests.support import auth_headers

client = TestClient(app)


def test_published_assignment_survives_and_reaches_the_class() -> None:
    teacher = auth_headers(client)
    saved = client.put(
        "/assignments/task-fractions",
        headers=teacher,
        json={
            "title": "Дроби",
            "className": "5В",
            "classId": "grade-5",
            "dueDate": "2026-11-28",
            "subject": "Математика",
            "status": "published",
            "description": "Сравните дроби.",
            "criteria": ["Ход решения"],
        },
    )
    assert saved.status_code == 200
    listed = client.get("/assignments", headers=teacher).json()["items"]
    assert any(item["id"] == "task-fractions" and item["title"] == "Дроби" for item in listed)

    student = TestClient(app)
    visible = student.get("/assignments", headers=auth_headers(student, "student", "student", "student")).json()["items"]
    assert [item["id"] for item in visible if item["id"] == "task-fractions"] == ["task-fractions"]

    draft = client.put(
        "/assignments/task-draft",
        headers=teacher,
        json={"title": "Черновик", "classId": "grade-5", "status": "draft"},
    )
    assert draft.status_code == 200
    visible = student.get("/assignments", headers=auth_headers(student, "student", "student", "student")).json()["items"]
    assert all(item["id"] != "task-draft" for item in visible)

    removed = client.delete("/assignments/task-fractions", headers=teacher)
    assert removed.status_code == 200
