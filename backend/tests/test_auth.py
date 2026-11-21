from fastapi.testclient import TestClient

from features.accounts import ensure_accounts
from features.archive import open_session
from main import app
from db.models import CabinetAccount

client = TestClient(app)


def test_demo_accounts_are_stored_and_can_sign_in() -> None:
    ensure_accounts()
    listed = client.get('/auth/accounts')
    assert listed.status_code == 200
    items = {item['login']: item for item in listed.json()['items']}
    assert items['teacher']['role'] == 'teacher'
    assert items['student']['name'] == 'Соколов Илья'
    assert 'password' not in items['teacher']
    assert 'password' not in items['student']
    assert 'parent' not in items

    ok = client.post('/auth/login', json={'role': 'student', 'login': 'student', 'password': 'student'})
    assert ok.status_code == 200
    assert ok.json()['classId'] == 'grade-5'
    assert ok.json()['token']
    session = open_session()
    try:
        stored = session.get(CabinetAccount, 'student-account-demo')
        assert stored is not None
        assert stored.password.startswith('$argon2id$')
        assert stored.password != 'student'
    finally:
        session.close()

    denied = client.post('/auth/login', json={'role': 'teacher', 'login': 'student', 'password': 'student'})
    assert denied.status_code == 401


def test_plaintext_password_is_migrated_without_plaintext_fallback() -> None:
    session = open_session()
    try:
        session.add(CabinetAccount(
            account_id='legacy-teacher',
            role='teacher',
            name='Legacy',
            login='legacy',
            password='legacy-secret',
            student_id='',
            class_id='grade-5',
        ))
        session.commit()
    finally:
        session.close()
    ensure_accounts()
    session = open_session()
    try:
        stored = session.get(CabinetAccount, 'legacy-teacher')
        assert stored is not None
        assert stored.password.startswith('$argon2id$')
        assert stored.password != 'legacy-secret'
    finally:
        session.close()
    assert client.post(
        '/auth/login',
        json={'role': 'teacher', 'login': 'legacy', 'password': 'legacy-secret'},
    ).status_code == 200
