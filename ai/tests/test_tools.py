from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_lesson_tool_is_a_card() -> None:
    response = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь урок по теме «Дроби»", "provider": "local", "tool": "lesson"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["tool"] == "lesson"
    assert body["title"].startswith("План урока")
    assert [section["title"] for section in body["sections"]] == ["Цель", "Ход урока", "Практика"]
    assert any("3/8" in item or "дроб" in item.lower() for item in body["items"])


def test_test_worksheet_and_presentation_cards() -> None:
    test = client.post("/v1/assist", json={"prompt": "Создай тест", "provider": "local", "tool": "test"}).json()
    sheet = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь рабочий лист по теме «Климат России»", "provider": "local", "tool": "worksheet"},
    ).json()
    deck = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию", "provider": "local", "tool": "presentation"},
    ).json()
    assert test["tool"] == "test"
    assert test["sections"][-1]["title"] == "Ключ"
    assert sheet["tool"] == "worksheet"
    assert "климат" in sheet["title"].lower()
    assert deck["tool"] == "presentation"
    assert deck["slides"]
    assert deck["slides"][0]["body"]
    assert "notice" not in deck


def test_model_title_does_not_keep_a_picture_claim(monkeypatch) -> None:
    monkeypatch.setattr(
        "tools.complete_model",
        lambda *_args, **_kwargs: (
            '{"title":"Презентация с картинками","slides":[{"title":"Вулкан","body":"Вулкан — это гора, из которой выходит магма."}]}'
        ),
    )
    deck = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию с картинками", "provider": "yandex", "tool": "presentation"},
    ).json()
    assert deck["title"] == "Презентация"
    assert deck["slides"][0]["title"] == "Вулкан"
    assert "не генерирует картинки" in deck["notice"].lower()


def test_picture_request_stays_a_text_presentation() -> None:
    deck = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию с картинками", "provider": "local", "tool": "presentation"},
    ).json()
    assert deck["title"] == "Презентация"
    assert "картинк" not in deck["title"].lower()
    assert "не генерирует картинки" in deck["notice"].lower()
    paintings = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию по теме «Картины передвижников»", "provider": "local", "tool": "presentation"},
    ).json()
    assert "картины" in paintings["title"].lower()
    assert "notice" not in paintings


def test_assist_without_tool_stays_plain() -> None:
    response = client.post("/v1/assist", json={"prompt": "Создай вопросы по теме «Дроби»", "provider": "local"})
    assert response.status_code == 200
    assert response.json()["title"] == "Вопросы для урока"
    assert "tool" not in response.json()
