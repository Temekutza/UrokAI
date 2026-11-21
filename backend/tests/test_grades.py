from fastapi.testclient import TestClient

from main import app
from tests.support import PNG, auth_headers

client = TestClient(app)


def test_confirmed_grade_is_stored_and_removed_on_recheck() -> None:
    teacher = auth_headers(client)
    created = client.post(
        "/submissions",
        headers=teacher,
        files=[("file", ("work.png", PNG, "image/png"))],
        data={
            "student": "Соколов Илья",
            "student_id": "student-demo",
            "class_name": "5В",
            "assignment_id": "task-1",
            "title": "Дроби",
            "subject": "Математика",
        },
    )
    assert created.status_code == 200
    submission_id = created.json()["id"]

    saved = client.patch(
        f"/submissions/{submission_id}",
        headers=teacher,
        json={"grade": 4, "status": "completed", "comment": "Ход верный", "teacherId": "teacher-demo"},
    )
    assert saved.status_code == 200
    grades = client.get("/grades", headers=teacher).json()["items"]
    stored = next(item for item in grades if item["id"] == submission_id)
    assert stored["grade"] == 4
    assert stored["studentId"] == "student-demo"
    assert stored["teacherId"] == "teacher-demo"
    assert stored["subject"] == "Математика"

    returned = client.patch(
        f"/submissions/{submission_id}",
        headers=teacher,
        json={"status": "recheck", "grade": 4},
    )
    assert returned.status_code == 200
    assert all(item["id"] != submission_id for item in client.get("/grades", headers=teacher).json()["items"])


def test_closed_without_login_and_grade_stays_with_its_student() -> None:
    teacher = auth_headers(client)
    stranger = TestClient(app)
    assert stranger.get("/submissions").status_code == 401
    assert stranger.get("/grades").status_code == 401
    assert stranger.get("/files").status_code == 401

    created = client.post(
        "/submissions",
        headers=teacher,
        files=[("file", ("work.png", PNG, "image/png"))],
        data={
            "student": "Максим Петров",
            "student_id": "grade-3-2",
            "class_name": "3Д",
            "assignment_id": "task-other",
            "title": "Доли",
        },
    )
    assert created.status_code == 200
    saved = client.patch(
        f"/submissions/{created.json()['id']}",
        headers=teacher,
        json={"grade": 3, "status": "completed", "teacherId": "teacher-demo"},
    )
    assert saved.status_code == 200

    student = TestClient(app)
    student_headers = auth_headers(student, "student", "student", "student")
    visible = student.get("/grades", headers=student_headers).json()["items"]
    assert all(item["studentId"] == "student-demo" for item in visible)
    assert all(item["id"] != created.json()["id"] for item in visible)
