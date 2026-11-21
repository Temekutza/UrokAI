from fastapi.testclient import TestClient
from sqlalchemy import select

from db.models import CabinetAccount
from features.archive import open_session
from features.demo_roster import class_name
from main import app

client = TestClient(app)

_SUBJECTS = {
    "grade-4": {"Русский язык", "Математика", "Литературное чтение", "Окружающий мир", "Английский язык", "ИЗО"},
    "grade-5": {"Русский язык", "Математика", "Английский язык", "История", "География", "Биология", "ИЗО"},
    "grade-7": {"Русский язык", "Математика", "Английский язык", "История", "География", "Биология", "Физика", "ИЗО"},
    "grade-9": {"Русский язык", "Математика", "Английский язык", "История", "География", "Биология", "Физика"},
}


def test_class_letters_match_the_school_list() -> None:
    assert class_name("grade-4") == "4Г"
    assert class_name("grade-5") == "5В"
    assert class_name("grade-7") == "7А"
    assert class_name("grade-9") == "9Д"


def test_ten_russian_students_sign_in_with_their_subjects() -> None:
    listed = client.get("/auth/accounts").json()["items"]
    students = [item for item in listed if item["role"] == "student"]
    assert len(students) == 10
    assert {item["login"] for item in students} == {
        "darya", "nikita", "sofia", "student", "maria", "artem", "egor", "alina", "kirill", "polina",
    }
    assert all("password" not in item for item in students)

    session = open_session()
    try:
        rows = session.scalars(select(CabinetAccount).where(CabinetAccount.role == "student")).all()
        assert {row.class_id for row in rows} == set(_SUBJECTS)
        assert all(row.name and row.student_id for row in rows)
    finally:
        session.close()

    primary = _sign_in("darya")
    assert primary["classId"] == "grade-4"
    assert primary["name"] == "Волкова Дарья"
    primary_subjects = _subjects(primary["token"], "grade-4")
    assert primary_subjects == {"Окружающий мир", "Русский язык"}

    middle = _sign_in("maria")
    assert middle["classId"] == "grade-5"
    assert _subjects(middle["token"], "grade-5") == {"Математика", "История"}

    physics = _sign_in("egor")
    assert physics["classId"] == "grade-7"
    assert "Физика" in _subjects(physics["token"], "grade-7")
    assert "Литературное чтение" not in _subjects(physics["token"], "grade-7")

    senior = _sign_in("kirill")
    assert senior["classId"] == "grade-9"
    assert senior["name"] == "Павлов Кирилл"
    senior_subjects = _subjects(senior["token"], "grade-9")
    assert "Физика" in senior_subjects
    assert "ИЗО" not in senior_subjects
    assert "Окружающий мир" not in senior_subjects


def _sign_in(login: str) -> dict[str, str]:
    response = client.post("/auth/login", json={"role": "student", "login": login, "password": "student"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["token"]
    return body


def _subjects(token: str, class_id: str) -> set[str]:
    response = client.get("/assignments", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200, response.text
    demo = [item for item in response.json()["items"] if str(item["id"]).startswith("demo-")]
    assert demo
    assert {item["classId"] for item in demo} == {class_id}
    subjects = {str(item["subject"]) for item in demo}
    assert subjects <= _SUBJECTS[class_id]
    return subjects
