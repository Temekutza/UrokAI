import pytest

from db.session import database_url


def test_database_url(monkeypatch) -> None:
    monkeypatch.setenv("POSTGRES_USER", "urokai")
    monkeypatch.setenv("POSTGRES_PASSWORD", "p@ss word")
    monkeypatch.setenv("POSTGRES_HOST", "postgres")
    monkeypatch.setenv("POSTGRES_PORT", "5432")
    monkeypatch.setenv("POSTGRES_DB", "urokai")

    assert database_url() == "postgresql+psycopg://urokai:p%40ss+word@postgres:5432/urokai"
    assert (
        database_url("urokai_test")
        == "postgresql+psycopg://urokai:p%40ss+word@postgres:5432/urokai_test"
    )


def test_database_url_rejects_postgres_user(monkeypatch) -> None:
    monkeypatch.setenv("POSTGRES_USER", "postgres")
    monkeypatch.setenv("POSTGRES_PASSWORD", "secret")
    monkeypatch.setenv("POSTGRES_HOST", "postgres")
    monkeypatch.setenv("POSTGRES_PORT", "5432")
    monkeypatch.setenv("POSTGRES_DB", "urokai")

    with pytest.raises(RuntimeError):
        database_url()
