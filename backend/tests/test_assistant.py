from fastapi.testclient import TestClient

from api import assistant as assistant_route
from main import app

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


def test_assistant_reports_ai_down(monkeypatch) -> None:
    def broken(prompt: str, context: str | None = None, **kwargs) -> dict[str, object]:
        raise RuntimeError("down")

    monkeypatch.setattr(assistant_route, "complete", broken)
    response = client.post("/assistant", json={"prompt": "тема"})
    assert response.status_code == 502
