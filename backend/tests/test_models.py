from sqlalchemy import UniqueConstraint
from sqlalchemy.orm import configure_mappers

from db.base import Base

EXPECTED_NULLABLE = {
    "teachers": {"teacher_id": False},
    "students": {"student_id": False},
    "parents": {"parent_id": False},
    "classes": {"class_id": False, "name": False, "academic_year": False},
    "teacher_classes": {"teacher_id": False, "class_id": False},
    "class_students": {"student_id": False, "class_id": False},
    "parent_students": {"parent_id": False, "student_id": False},
    "lesson_plans": {"lesson_plan_id": False, "teacher_id": False},
    "lesson_plan_classes": {"lesson_plan_id": False, "class_id": False},
    "homeworks": {"homework_id": False, "teacher_id": False, "lesson_plan_id": True},
    "assignments": {
        "assignment_id": False,
        "homework_id": False,
        "student_id": False,
        "teacher_id": False,
    },
    "solutions": {
        "solution_id": False,
        "assignment_id": False,
        "answer": True,
        "grade": True,
    },
    "cabinet_files": {
        "file_id": False,
        "owner_id": False,
        "original_name": False,
        "stored_name": False,
        "media_type": False,
        "size_bytes": False,
        "kind": False,
        "created_at": False,
    },
    "cabinet_notes": {
        "note_id": False,
        "kind": False,
        "prompt": False,
        "answer": True,
        "provider": True,
        "created_at": False,
    },
    "library_materials": {
        "material_key": False,
        "owner_id": False,
        "batch_id": False,
        "title": False,
        "description": False,
        "class_name": False,
        "subject": False,
        "topic": False,
        "material_type": False,
        "pedagogical_type": False,
        "format": False,
        "use": False,
        "source_text": False,
        "text_status": False,
        "confidence_json": False,
        "source_archive": False,
        "status": False,
        "error": False,
        "created_at": False,
    },
    "library_assets": {
        "asset_id": False,
        "material_key": False,
        "entry_id": False,
        "role": False,
        "original_name": False,
        "archive_path": False,
        "stored_name": False,
        "media_type": False,
        "size_bytes": False,
        "sha256": False,
        "width": True,
        "height": True,
        "page_count": True,
    },
    "work_grades": {
        "submission_id": False,
        "student_id": False,
        "student_name": False,
        "class_name": False,
        "subject": False,
        "title": False,
        "teacher_id": False,
        "grade": False,
        "comment": False,
        "graded_at": False,
    },
    "cabinet_accounts": {
        "account_id": False,
        "role": False,
        "name": False,
        "login": False,
        "password": False,
        "student_id": False,
        "class_id": False,
    },
}

EXPECTED_FOREIGN_KEYS = {
    "teacher_classes": {("teacher_id", "teachers"), ("class_id", "classes")},
    "class_students": {("student_id", "students"), ("class_id", "classes")},
    "parent_students": {("parent_id", "parents"), ("student_id", "students")},
    "lesson_plans": {("teacher_id", "teachers")},
    "lesson_plan_classes": {("lesson_plan_id", "lesson_plans"), ("class_id", "classes")},
    "homeworks": {("teacher_id", "teachers"), ("lesson_plan_id", "lesson_plans")},
    "assignments": {
        ("homework_id", "homeworks"),
        ("student_id", "students"),
        ("teacher_id", "teachers"),
    },
    "solutions": {("assignment_id", "assignments")},
    "library_assets": {("material_key", "library_materials")},
}


def test_models_match_migration_shape() -> None:
    configure_mappers()
    assert set(Base.metadata.tables) == set(EXPECTED_NULLABLE)

    for table_name, columns in EXPECTED_NULLABLE.items():
        table = Base.metadata.tables[table_name]
        assert {column.name: column.nullable for column in table.columns} == columns

    for table_name, expected in EXPECTED_FOREIGN_KEYS.items():
        table = Base.metadata.tables[table_name]
        actual = {
            (column.name, foreign_key.column.table.name)
            for column in table.columns
            for foreign_key in column.foreign_keys
        }
        assert actual == expected

    for table_name in set(EXPECTED_NULLABLE) - set(EXPECTED_FOREIGN_KEYS):
        assert not any(column.foreign_keys for column in Base.metadata.tables[table_name].columns)


def test_homework_lesson_plan_is_unique_and_optional() -> None:
    table = Base.metadata.tables["homeworks"]
    unique = [
        tuple(column.name for column in constraint.columns)
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    ]
    assert ("lesson_plan_id",) in unique
    assert table.c.lesson_plan_id.nullable is True


def test_assignment_allows_repeated_student_homework_pair() -> None:
    table = Base.metadata.tables["assignments"]
    unique = [
        tuple(column.name for column in constraint.columns)
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    ]
    assert ("homework_id", "student_id") not in unique
    assert ("student_id", "homework_id") not in unique


def test_grade_and_answer_are_optional() -> None:
    table = Base.metadata.tables["solutions"]
    assert table.c.answer.nullable is True
    assert table.c.grade.nullable is True
