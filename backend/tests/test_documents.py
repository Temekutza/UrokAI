from fastapi.testclient import TestClient

from api import documents as documents_route
from main import app

client = TestClient(app)


def test_documents_proxy(monkeypatch) -> None:
    def fake(uploads: list[tuple[str, bytes, str | None]], prompt: str, provider: str | None, criterion: str) -> dict[str, object]:
        assert uploads[0][0] == "note.txt"
        assert uploads[0][1] == "Дроби".encode()
        assert prompt == "Проверь"
        assert provider == "yandex"
        return {"kind": "text", "text": "Дроби", "steps": ["text"]}

    monkeypatch.setattr(documents_route, "forward_document", fake)
    response = client.post(
        "/documents",
        files={"file": ("note.txt", "Дроби".encode(), "text/plain")},
        data={"prompt": "Проверь", "provider": "yandex"},
    )
    assert response.status_code == 200
    assert response.json()["text"] == "Дроби"


def test_documents_reject_large_file(monkeypatch) -> None:
    def unused(*args, **kwargs) -> dict[str, object]:
        raise AssertionError("backend should stop before AI")

    monkeypatch.setattr(documents_route, "forward_document", unused)
    response = client.post(
        "/documents",
        files={"file": ("big.txt", b"x" * (20 * 1024 * 1024 + 1), "text/plain")},
    )
    assert response.status_code == 413
