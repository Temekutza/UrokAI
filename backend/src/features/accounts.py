from __future__ import annotations

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from sqlalchemy import select

from db.models import CabinetAccount
from features.archive import open_session
from features.demo_roster import account_rows

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def _migrate_password(value: str) -> str:
    return value if value.startswith("$argon2id$") else hash_password(value)


def ensure_accounts() -> None:
    session = open_session()
    try:
        for item in account_rows():
            row = session.get(CabinetAccount, item["account_id"])
            if row is None:
                password = item["password"]
                if not password.startswith("$argon2id$"):
                    password = hash_password(password)
                session.add(CabinetAccount(**{**item, "password": password}))
            else:
                row.role = item["role"]
                row.name = item["name"]
                row.login = item["login"]
                row.student_id = item["student_id"]
                row.class_id = item["class_id"]
        for row in session.scalars(select(CabinetAccount)).all():
            if row.role == "parent" or row.account_id == "parent-demo":
                session.delete(row)
            elif not row.password.startswith("$argon2id$"):
                row.password = _migrate_password(row.password)
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
    from features.assignments import ensure_demo_assignments

    ensure_demo_assignments()


def list_accounts() -> list[dict[str, str]]:
    session = open_session()
    try:
        rows = session.scalars(select(CabinetAccount).order_by(CabinetAccount.role)).all()
        return [
            {"id": row.account_id, "role": row.role, "name": row.name, "login": row.login}
            for row in rows
        ]
    finally:
        session.close()


def authenticate(role: str, login: str, password: str) -> dict[str, str] | None:
    session = open_session()
    try:
        row = session.scalar(select(CabinetAccount).where(CabinetAccount.login == login.strip()))
        if row is None or row.role != role:
            return None
        try:
            valid = _hasher.verify(row.password, password)
        except (VerifyMismatchError, InvalidHashError, VerificationError):
            return None
        if not valid:
            return None
        if _hasher.check_needs_rehash(row.password):
            row.password = hash_password(password)
            session.commit()
        return {
            "id": row.account_id, "role": row.role, "name": row.name,
            "studentId": row.student_id, "classId": row.class_id,
        }
    finally:
        session.close()
