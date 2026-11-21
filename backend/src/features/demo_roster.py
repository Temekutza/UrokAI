from __future__ import annotations

import json
from pathlib import Path

# Буквы классов совпадают с frontend/src/features/sections/school.ts.
_LETTERS = ("А", "Б", "В", "Г", "Д", "Е")
_ROSTER = Path(__file__).resolve().parents[3] / "frontend" / "src" / "app" / "demoRoster.json"
# Одинаковый хеш у всех учеников: пароль «student». Учитель — «teacher».
_PASSWORD_HASH = {
    "teacher": "$argon2id$v=19$m=65536,t=3,p=4$Wi61Lkl506YaxMvhqaJjQw$Tx/JZxYRUudLxUdSvq42IgS2AFugWYW4izCBnzrUQ18",
    "student": "$argon2id$v=19$m=65536,t=3,p=4$ikmOD0BcbWGj+fCdhwQKlA$tE2lqQzOYadylvlQx3z898R8hj6agpg21O1ooAuKDcw",
}


def class_name(class_id: str) -> str:
    grade = int(class_id.removeprefix("grade-"))
    value = (grade * 1664525 + 1013904223) & 0xFFFFFFFF
    return f"{grade}{_LETTERS[value % len(_LETTERS)]}"


def load_roster() -> dict[str, object]:
    payload = json.loads(_ROSTER.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Демо-набор учеников повреждён")
    return payload


def account_rows() -> list[dict[str, str]]:
    roster = load_roster()
    teacher = roster["teacher"]
    students = roster["students"]
    if not isinstance(teacher, dict) or not isinstance(students, list):
        raise ValueError("Демо-набор учеников повреждён")
    rows = [
        {
            "account_id": str(teacher["accountId"]),
            "role": "teacher",
            "name": str(teacher["name"]),
            "login": str(teacher["login"]),
            "password": _PASSWORD_HASH["teacher"],
            "student_id": "",
            "class_id": str(teacher["classId"]),
        }
    ]
    for student in students:
        if not isinstance(student, dict):
            raise ValueError("Демо-набор учеников повреждён")
        rows.append(
            {
                "account_id": str(student["accountId"]),
                "role": "student",
                "name": str(student["name"]),
                "login": str(student["login"]),
                "password": _PASSWORD_HASH["student"],
                "student_id": str(student["studentId"]),
                "class_id": str(student["classId"]),
            }
        )
    return rows


def demo_assignments() -> list[dict[str, object]]:
    assignments = load_roster()["assignments"]
    if not isinstance(assignments, list):
        raise ValueError("Демо-набор заданий повреждён")
    items: list[dict[str, object]] = []
    for raw in assignments:
        if not isinstance(raw, dict):
            raise ValueError("Демо-набор заданий повреждён")
        class_id = str(raw["classId"])
        title = str(raw["title"])
        criteria = raw.get("criteria") if isinstance(raw.get("criteria"), list) else []
        items.append(
            {
                "id": str(raw["id"]),
                "title": title,
                "description": str(raw["description"]),
                "className": class_name(class_id),
                "classId": class_id,
                "dueDate": str(raw["dueDate"]),
                "subject": str(raw["subject"]),
                "type": "homework",
                "level": "basic",
                "status": "published",
                "criteria": [str(item) for item in criteria],
                "topic": title,
            }
        )
    return items
