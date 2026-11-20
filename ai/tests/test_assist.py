from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health(monkeypatch) -> None:
    monkeypatch.delenv("AI_PROVIDER", raising=False)
    monkeypatch.delenv("YANDEX_API_KEY", raising=False)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["provider"] == "local"
    assert response.json()["yandex"] is False


def test_lesson_questions() -> None:
    response = client.post("/v1/assist", json={"prompt": "Создай вопросы по теме «Дроби»", "provider": "local"})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Вопросы для урока"
    assert body["provider"] == "local"
    assert any("дроб" in item.lower() or "3/8" in item for item in body["items"])


def test_yandex_choice_uses_cloud_chain(monkeypatch) -> None:
    def fake_yandex(prompt: str, context: str | None = None, **kwargs) -> dict[str, object]:
        assert prompt == "вопросы"
        assert kwargs["criterion"] == "полный ответ"
        return {"title": "Разбор", "items": ["верно"], "provider": "yandex", "steps": ["deepseek-v4.1-flash"]}

    monkeypatch.setattr("main.yandex_assist", fake_yandex)
    response = client.post("/v1/assist", json={"prompt": "вопросы", "provider": "yandex", "criterion": "полный ответ"})
    assert response.status_code == 200
    assert response.json()["provider"] == "yandex"
    assert response.json()["steps"] == ["deepseek-v4.1-flash"]


def test_rejects_empty_prompt() -> None:
    response = client.post("/v1/assist", json={"prompt": "  "})
    assert response.status_code == 422
