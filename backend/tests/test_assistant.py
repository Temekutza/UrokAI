from fastapi.testclient import TestClient

from api import assistant as assistant_route
from main import app
from tests.support import auth_headers

client = TestClient(app)


def test_assistant_proxies_ai(monkeypatch) -> None:
    def fake_complete(prompt: str, context: str | None = None, **kwargs) -> dict[str, object]:
        assert prompt == "вопросы по дробям"
        assert context == "8Г"
        return {"title": "Вопросы", "items": ["Сравните 1/2 и 1/3"], "provider": "local"}

    monkeypatch.setattr(assistant_route, "complete", fake_complete)
    response = client.post("/assistant", json={"prompt": "вопросы по дробям", "context": "8Г"})
    assert response.status_code == 200
    assert response.json()["items"] == ["Сравните 1/2 и 1/3"]


def test_assistant_forwards_tool(monkeypatch) -> None:
    def fake_complete(prompt: str, context: str | None = None, **kwargs) -> dict[str, object]:
        assert kwargs["tool"] == "lesson"
        return {
            "title": "План урока",
            "items": ["Сравнить дроби"],
            "provider": "local",
            "tool": "lesson",
            "sections": [{"title": "Цель", "items": ["Сравнить дроби"]}],
            "slides": [],
        }

    monkeypatch.setattr(assistant_route, "complete", fake_complete)
    response = client.post("/assistant", json={"prompt": "урок про дроби", "tool": "lesson"})
    assert response.status_code == 200
    assert response.json()["tool"] == "lesson"
    assert response.json()["sections"][0]["title"] == "Цель"


def test_assistant_reports_ai_down(monkeypatch) -> None:
    def broken(prompt: str, context: str | None = None, **kwargs) -> dict[str, object]:
        raise RuntimeError("down")

    monkeypatch.setattr(assistant_route, "complete", broken)
    response = client.post("/assistant", json={"prompt": "тема"})
    assert response.status_code == 502


def test_draw_requires_sign_in() -> None:
    assert client.post("/draw", json={"prompt": "Сгенерируй картинку"}).status_code == 401


def test_draw_returns_the_picture(monkeypatch) -> None:
    def fake(prompt: str, provider: str | None = None) -> dict[str, str]:
        assert prompt == "Сгенерируй мне картинку на классный час"
        assert provider == "ollama"
        return {"title": "Классный час", "image": "abc"}

    monkeypatch.setattr(assistant_route, "draw_picture", fake)
    response = client.post(
        "/draw",
        headers=auth_headers(client),
        json={"prompt": "Сгенерируй мне картинку на классный час", "provider": "ollama"},
    )
    assert response.status_code == 200
    assert response.json() == {"title": "Классный час", "image": "abc"}
