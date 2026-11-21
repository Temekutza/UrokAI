from fastapi.testclient import TestClient

from api import documents as documents_route
from main import app
from tests.support import auth_headers

client = TestClient(app)


def test_documents_proxy(monkeypatch) -> None:
    headers = auth_headers(client)
    def fake(uploads: list[tuple[str, bytes, str | None]], prompt: str, provider: str | None, criterion: str) -> dict[str, object]:
        assert uploads[0][0] == "note.txt"
        assert uploads[0][1] == "Дроби".encode()
        assert prompt == "Проверь"
        assert provider == "yandex"
        return {"kind": "text", "text": "Дроби", "steps": ["text"]}

    monkeypatch.setattr(documents_route, "forward_document", fake)
    response = client.post(
        "/documents",
        headers=headers,
        files={"file": ("note.txt", "Дроби".encode(), "text/plain")},
        data={"prompt": "Проверь", "provider": "yandex"},
    )
    assert response.status_code == 200
    assert response.json()["text"] == "Дроби"


def test_compose_forwards_slides(monkeypatch) -> None:
    headers = auth_headers(client)
    def fake(uploads, prompt, provider, slides=None, draw=False):
        assert uploads == []
        assert prompt == "Дроби"
        assert slides.startswith("{")
        assert draw is False
        return b"PK", "attachment; filename=urokai.pptx; filename*=UTF-8''%D0%94%D1%80%D0%BE%D0%B1%D0%B8.pptx"

    monkeypatch.setattr(documents_route, "forward_compose", fake)
    response = client.post(
        "/compose",
        headers=headers,
        data={"prompt": "Дроби", "slides": '{"title":"Дроби","slides":[]}'},
    )
    assert response.status_code == 200
    assert response.content == b"PK"


def test_compose_forwards_a_draw_request(monkeypatch) -> None:
    headers = auth_headers(client)

    def fake(uploads, prompt, provider, slides=None, draw=False):
        assert uploads == []
        assert prompt == "Вулканы"
        assert draw is True
        assert slides
        return b"PK", "attachment; filename=urokai.pptx"

    monkeypatch.setattr(documents_route, "forward_compose", fake)
    response = client.post(
        "/compose",
        headers=headers,
        data={"prompt": "Вулканы", "slides": '{"title":"Вулканы","slides":[]}', "draw": "1"},
    )
    assert response.status_code == 200
    assert response.content == b"PK"


def test_documents_reject_large_file(monkeypatch) -> None:
    headers = auth_headers(client)
    def unused(*args, **kwargs) -> dict[str, object]:
        raise AssertionError("backend should stop before AI")

    monkeypatch.setattr(documents_route, "forward_document", unused)
    response = client.post(
        "/documents",
        headers=headers,
        files={"file": ("big.txt", b"x" * (20 * 1024 * 1024 + 1), "text/plain")},
    )
    assert response.status_code == 413
