import httpx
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


def test_local_failure_switches_to_cloud(monkeypatch) -> None:
    def broken(*_args, **_kwargs):
        raise httpx.ConnectError("down")

    def cloud(prompt: str, context: str | None = None, **_kwargs) -> dict[str, object]:
        assert prompt == "Объясни дроби"
        return {"title": "Из облака", "items": ["готово"], "provider": "yandex"}

    monkeypatch.setattr("main.ollama_assist", broken)
    monkeypatch.setattr("main.yandex_assist", cloud)
    response = client.post("/v1/assist", json={"prompt": "Объясни дроби", "provider": "ollama"})
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "yandex"
    assert "облачн" in body["notice"]


def test_cloud_failure_switches_to_local_model(monkeypatch) -> None:
    def broken(*_args, **_kwargs):
        raise RuntimeError("нет ключа")

    def local_model(prompt: str, context: str | None = None) -> dict[str, object]:
        return {"title": "Из локальной", "items": ["готово"], "provider": "ollama"}

    monkeypatch.setattr("main.yandex_assist", broken)
    monkeypatch.setattr("main.ollama_assist", local_model)
    response = client.post("/v1/assist", json={"prompt": "Объясни дроби", "provider": "yandex"})
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "ollama"
    assert "локальн" in body["notice"]


def test_both_models_still_answer(monkeypatch) -> None:
    def broken(*_args, **_kwargs):
        raise RuntimeError("down")

    monkeypatch.setattr("main.yandex_assist", broken)
    monkeypatch.setattr("main.ollama_assist", broken)
    response = client.post("/v1/assist", json={"prompt": "Создай вопросы по теме «Дроби»", "provider": "ollama"})
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "local"
    assert body["items"]
    assert "черновик" in body["notice"].lower()


def test_chosen_local_draft_does_not_call_models(monkeypatch) -> None:
    def broken(*_args, **_kwargs):
        raise AssertionError("модель не должна вызываться")

    monkeypatch.setattr("main.yandex_assist", broken)
    monkeypatch.setattr("main.ollama_assist", broken)
    response = client.post("/v1/assist", json={"prompt": "Создай вопросы по теме «Дроби»", "provider": "local"})
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "local"
    assert "notice" not in body


def test_rejects_empty_prompt() -> None:
    response = client.post("/v1/assist", json={"prompt": "  "})
    assert response.status_code == 422
