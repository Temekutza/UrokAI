from fastapi.testclient import TestClient

from db.models import CabinetAccount
from features.accounts import hash_password
from features.archive import open_session
from main import app
from tests.support import PNG, auth_headers

client = TestClient(app)


def _account(account_id: str, role: str, name: str, login: str, password: str, student_id: str, class_id: str) -> None:
    session = open_session()
    try:
        session.add(CabinetAccount(
            account_id=account_id, role=role, name=name, login=login, password=hash_password(password),
            student_id=student_id, class_id=class_id,
        ))
        session.commit()
    finally:
        session.close()


def _publish(headers: dict[str, str], assignment_id: str, class_id: str, status: str = "published") -> None:
    saved = client.put(
        f"/assignments/{assignment_id}",
        headers=headers,
        json={"title": assignment_id, "classId": class_id, "className": "5В", "status": status, "subject": "Математика"},
    )
    assert saved.status_code == 200, saved.text


def _upload(headers: dict[str, str], student_id: str, title: str) -> dict[str, object]:
    created = client.post(
        "/submissions",
        headers=headers,
        files=[("file", ("work.png", PNG, "image/png"))],
        data={
            "student": "Чужой ученик",
            "student_id": student_id,
            "class_name": "5В",
            "assignment_id": "task-access",
            "title": title,
        },
    )
    assert created.status_code == 200, created.text
    return created.json()


def test_parent_login_is_rejected() -> None:
    denied = client.post("/auth/login", json={"role": "parent", "login": "parent", "password": "parent"})
    assert denied.status_code == 422


def test_student_cannot_publish_or_grade() -> None:
    student = auth_headers(client, "student", "student", "student")
    published = client.put("/assignments/task-by-student", headers=student, json={"title": "Своё", "status": "published"})
    assert published.status_code == 403
    removed = client.delete("/assignments/task-by-student", headers=student)
    assert removed.status_code == 403
    graded = client.patch("/submissions/srv-missing", headers=student, json={"grade": 5, "status": "completed"})
    assert graded.status_code == 403


def test_student_upload_ignores_claimed_identity_and_other_file_stays_closed() -> None:
    teacher = auth_headers(client)
    _publish(teacher, "task-access", "grade-5")
    foreign = _upload(teacher, "grade-3-2", "Чужая работа")
    file_id = foreign["files"][0]["id"]
    student = TestClient(app)
    headers = auth_headers(student, "student", "student", "student")
    claimed = student.post(
        "/submissions",
        headers=headers,
        files=[("file", ("own.png", PNG, "image/png"))],
        data={
            "student": "Максим Петров",
            "student_id": "grade-3-2",
            "class_name": "3Д",
            "assignment_id": "task-access",
            "title": "Моя работа",
        },
    )
    assert claimed.status_code == 200, claimed.text
    assert claimed.json()["studentId"] == "student-demo"
    visible = student.get("/submissions", headers=headers).json()["items"]
    assert [item["id"] for item in visible] == [claimed.json()["id"]]
    assert student.get(f"/files/{file_id}", headers=headers).status_code == 404
    own_file = claimed.json()["files"][0]["id"]
    assert student.get(f"/files/{own_file}", headers=headers).status_code == 200


def test_other_class_student_does_not_see_assignment_or_draft() -> None:
    _account("student-other", "student", "Петров Максим", "maxim", "maxim", "grade-3-2", "grade-3")
    teacher = auth_headers(client)
    _publish(teacher, "task-grade-5", "grade-5")
    _publish(teacher, "task-hidden", "grade-5", "draft")
    other = TestClient(app)
    visible = other.get("/assignments", headers=auth_headers(other, "student", "maxim", "maxim")).json()["items"]
    assert all(item["id"] not in {"task-grade-5", "task-hidden"} for item in visible)


def test_teacher_from_another_class_does_not_receive_foreign_assignment() -> None:
    _account("teacher-other", "teacher", "Борис Орлов", "boris", "boris", "", "grade-7")
    teacher = auth_headers(client)
    _publish(teacher, "task-grade-5", "grade-5")
    other = TestClient(app)
    visible = other.get("/assignments", headers=auth_headers(other, "teacher", "boris", "boris")).json()["items"]
    assert all(item["classId"] == "grade-7" for item in visible)


def test_teacher_cannot_read_another_teachers_submission_file() -> None:
    _account("teacher-other", "teacher", "Борис Орлов", "boris", "boris", "", "grade-7")
    owner = auth_headers(client)
    work = _upload(owner, "student-demo", "Закрытая работа")
    other = TestClient(app)
    headers = auth_headers(other, "teacher", "boris", "boris")
    visible = other.get("/submissions", headers=headers).json()["items"]
    assert all(item["id"] != work["id"] for item in visible)
    assert other.get(f"/files/{work['files'][0]['id']}", headers=headers).status_code == 404


def test_invalid_grade_is_not_published() -> None:
    teacher = auth_headers(client)
    created = _upload(teacher, "student-demo", "Граница оценки")
    raw = TestClient(app, raise_server_exceptions=False)
    saved = raw.patch(
        f"/submissions/{created['id']}",
        headers=teacher,
        json={"grade": 6, "status": "completed", "comment": "выше шкалы"},
    )
    assert saved.status_code == 422
    published = client.get("/grades", headers=teacher).json()["items"]
    assert all(item["id"] != created["id"] for item in published)
    stored = client.get("/submissions", headers=teacher).json()["items"]
    current = next(item for item in stored if item["id"] == created["id"])
    assert current["status"] != "completed"
    assert current["grade"] in {None, 1, 2, 3, 4, 5}

    negative = raw.patch(
        f"/submissions/{created['id']}",
        headers=teacher,
        json={"grade": -1, "status": "completed"},
    )
    assert negative.status_code == 422
    assert all(item["id"] != created["id"] for item in client.get("/grades", headers=teacher).json()["items"])


def test_library_writes_require_login() -> None:
    missing = "/library/qa-missing-key"
    assert client.get("/library").status_code == 401
    assert client.patch(missing, json={"title": "чужое"}).status_code == 401
    assert client.delete(missing).status_code == 401


def test_unlinked_file_is_not_readable_by_another_teacher() -> None:
    from features.archive import archive_files

    _account("teacher-other", "teacher", "Борис Орлов", "boris", "boris", "", "grade-7")
    file_id = archive_files([("note.png", PNG, "image/png")], "document")[0]
    other = TestClient(app)
    assert other.get(f"/files/{file_id}", headers=auth_headers(other, "teacher", "boris", "boris")).status_code == 404


def test_teacher_from_another_class_cannot_open_foreign_submission_or_file() -> None:
    _account("teacher-other", "teacher", "Борис Орлов", "boris", "boris", "", "grade-7")
    teacher = auth_headers(client)
    foreign = _upload(teacher, "grade-3-2", "Работа 3Д")
    file_id = foreign["files"][0]["id"]
    other = TestClient(app)
    headers = auth_headers(other, "teacher", "boris", "boris")
    visible = other.get("/submissions", headers=headers).json()["items"]
    assert all(item["id"] != foreign["id"] for item in visible)
    grades = other.get("/grades", headers=headers).json()["items"]
    assert all(item["id"] != foreign["id"] for item in grades)
    assert other.get(f"/files/{file_id}", headers=headers).status_code == 404
