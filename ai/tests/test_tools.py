from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_lesson_tool_is_a_card() -> None:
    response = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь урок по теме «Дроби», 5 класс", "provider": "local", "tool": "lesson"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["tool"] == "lesson"
    assert body["title"].startswith("План урока")
    assert [section["title"] for section in body["sections"]] == ["Цель", "Ход урока", "Практика"]
    assert any("3/8" in item or "дроб" in item.lower() for item in body["items"])


def test_test_worksheet_and_presentation_cards() -> None:
    test = client.post("/v1/assist", json={"prompt": "Создай тест по дробям, 5 класс", "provider": "local", "tool": "test"}).json()
    sheet = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь рабочий лист по теме «Климат России», 8 класс, конспект урока", "provider": "local", "tool": "worksheet"},
    ).json()
    deck = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию по вулканам, 6 класс", "provider": "local", "tool": "presentation"},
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
        json={"prompt": "Подготовь презентацию по вулканам, 6 класс", "provider": "yandex", "tool": "presentation"},
    ).json()
    assert deck["title"] == "Презентация"
    assert deck["slides"][0]["title"] == "Вулкан"
    assert "notice" not in deck


def test_picture_request_stays_a_text_presentation() -> None:
    deck = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию с картинками", "provider": "local", "tool": "presentation", "context": "Предыдущий диалог:\nУчитель: вулканы, 6 класс"},
    ).json()
    assert deck["title"] == "Презентация"
    assert "картинк" not in deck["title"].lower()
    assert "notice" not in deck
    paintings = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь презентацию по теме «Картины передвижников», 8 класс", "provider": "local", "tool": "presentation"},
    ).json()
    assert "картины" in paintings["title"].lower()
    assert "notice" not in paintings


def test_assist_without_tool_stays_plain() -> None:
    response = client.post("/v1/assist", json={"prompt": "Создай вопросы по теме «Дроби»", "provider": "local"})
    assert response.status_code == 200
    assert response.json()["title"] == "Вопросы для урока"
    assert "tool" not in response.json()


def test_model_test_keeps_a_multiline_key(monkeypatch) -> None:
    monkeypatch.setattr(
        "tools.ollama_text",
        lambda *_args, **_kwargs: "Тест\nЧто такое клетка?\nа) орган\nб) основа живого\nв) газ\nг) звук\nКлюч:\n1 — б",
    )
    card = client.post(
        "/v1/assist",
        json={"prompt": "Создай тест по теме «Клетка», 6 класс", "provider": "ollama", "tool": "test"},
    ).json()
    assert [section["title"] for section in card["sections"]] == ["Вопросы", "Ключ"]
    assert card["sections"][0]["items"][0] == "Что такое клетка?"
    assert card["sections"][1]["items"] == ["Ключ: 1 — б"]


def test_model_test_without_key_asks_the_model_for_answers(monkeypatch) -> None:
    calls: list[str] = []

    def fake(instructions: str, user: str, *_args, **_kwargs) -> str:
        calls.append(user)
        if len(calls) == 1:
            return "Тест\nЧто такое клетка?\nа) орган\nб) основа живого\nв) газ\nг) звук"
        return "Ключ:\n1 — б"

    monkeypatch.setattr("tools.ollama_text", fake)
    card = client.post(
        "/v1/assist",
        json={"prompt": "Создай тест по теме «Клетка», 6 класс", "provider": "ollama", "tool": "test"},
    ).json()
    assert len(calls) == 2
    assert card["sections"][-1] == {"title": "Ключ", "items": ["Ключ: 1 — б"]}
    assert card["items"][-1] == "Ключ: 1 — б"


def test_model_test_without_any_answers_falls_back(monkeypatch) -> None:
    monkeypatch.setattr(
        "tools.ollama_text",
        lambda *_args, **_kwargs: "",
    )
    card = client.post(
        "/v1/assist",
        json={"prompt": "Создай тест по теме «Дроби», 5 класс", "provider": "ollama", "tool": "test"},
    ).json()
    assert card["sections"][-1]["title"] == "Ключ"


def test_tool_without_topic_or_class_asks_instead_of_generating() -> None:
    for prompt, expected in (
        ("Хочу тест", "тему урока"),
        ("Создай тест по дробям", "класс"),
        ("Создай тест для 5 класса", "тему"),
    ):
        response = client.post("/v1/assist", json={"prompt": prompt, "provider": "local", "tool": "test"})
        assert response.status_code == 422
        assert expected in response.json()["detail"]
        assert "математик" not in response.json()["detail"].lower()


def test_lesson_asks_topic_and_class() -> None:
    response = client.post("/v1/assist", json={"prompt": "Подготовь урок", "provider": "local", "tool": "lesson"})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "тему" in detail
    assert "класс" in detail
    assert "не выбирает" in detail


def test_open_topic_does_not_invent_subjects() -> None:
    bare = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь урок на любую тему", "provider": "local", "tool": "lesson"},
    )
    assert bare.status_code == 422
    text = bare.json()["detail"]
    assert "тему" in text
    assert "Производная" not in text
    assert "дроби" not in text.lower()


def test_worksheet_without_lesson_material_is_refused() -> None:
    response = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь рабочий лист по дробям, 5 класс", "provider": "local", "tool": "worksheet"},
    )
    assert response.status_code == 422
    assert "материалов урока" in response.json()["detail"]
    ready = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь рабочий лист по дробям, 5 класс, конспект урока", "provider": "local", "tool": "worksheet"},
    )
    assert ready.status_code == 200


def test_model_reply_does_not_supply_topic() -> None:
    response = client.post(
        "/v1/assist",
        json={
            "prompt": "Создай тест",
            "provider": "local",
            "tool": "test",
            "context": "Предыдущий диалог:\nПомощник: Тест по математике, дроби, 6 класс",
        },
    )
    assert response.status_code == 422


def test_subject_and_topic_start_without_materials() -> None:
    response = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь урок по дробям для начальных", "provider": "local", "tool": "lesson"},
    )
    assert response.status_code == 200
    body = " ".join(response.json()["items"])
    assert "яблоко" in body.lower() or "половин" in body.lower()
    senior = client.post(
        "/v1/assist",
        json={"prompt": "Подготовь урок по дробям для старших", "provider": "local", "tool": "lesson"},
    )
    assert senior.status_code == 200
    senior_body = " ".join(senior.json()["items"]).lower()
    assert "знаменател" in senior_body
    assert "яблоко" not in senior_body


def test_card_line_with_bare_class_number_is_ready() -> None:
    from tools import audience_of, missing_details

    prompt = (
        "Подготовь презентацию по теме «история россии».\n"
        "Класс: 7.\n"
        "Предмет: история.\n"
        "Класс, предмет и тему не переспрашивай."
    )
    assert missing_details(prompt) == (False, False)
    assert audience_of(prompt) == "middle"
    assert audience_of("Класс: 3.") == "primary"
    assert audience_of("Класс: 10.") == "senior"
    assert audience_of("Класс: седьмой.") == "middle"
    assert missing_details("Подготовь презентацию по пункту 1")[1] is True


def test_named_topic_after_open_request_is_ready() -> None:
    from tools import missing_details

    ready = "Подготовь урок на любую тему: производная, 10 класс"
    assert missing_details(ready) == (False, False)


def test_tool_with_teacher_context_is_not_blocked() -> None:
    response = client.post(
        "/v1/assist",
        json={
            "prompt": "Создай тест",
            "provider": "local",
            "tool": "test",
            "context": "Предыдущий диалог:\nУчитель: урок про дроби, 5 класс",
        },
    )
    assert response.status_code == 200
