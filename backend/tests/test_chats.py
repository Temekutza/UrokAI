from fastapi.testclient import TestClient

from features import chats
from main import app
from tests.support import auth_headers

client = TestClient(app)


def test_chats_require_sign_in() -> None:
    assert client.get("/chats").status_code == 401
    assert client.post("/chats", json={"title": "Урок"}).status_code == 401


def test_chat_history_is_private_and_keeps_order() -> None:
    teacher = auth_headers(client)
    student = auth_headers(client, "student", "student", "student")

    created = client.post("/chats", headers=teacher, json={})
    assert created.status_code == 200
    thread_id = created.json()["id"]
    assert created.json()["title"] == "Новый чат"

    user = client.post(
        f"/chats/{thread_id}/messages",
        headers=teacher,
        json={"role": "user", "text": "Подготовь урок про дроби"},
    )
    assert user.status_code == 200
    assert user.json()["text"] == "Подготовь урок про дроби"

    answer = client.post(
        f"/chats/{thread_id}/messages",
        headers=teacher,
        json={
            "role": "assistant",
            "title": "Дроби",
            "items": ["Сравнить 1/2 и 1/3"],
            "tool": "lesson",
            "provider": "ollama",
            "elapsedMs": 1200,
        },
    )
    assert answer.status_code == 200
    assert answer.json()["elapsedMs"] == 1200

    picture = client.post(
        f"/chats/{thread_id}/messages",
        headers=teacher,
        json={
            "role": "assistant",
            "title": "Классный час",
            "items": [],
            "tool": "reply",
            "provider": "yandex-art",
            "elapsedMs": 4000,
            "image": "data:image/jpeg;base64,abc=",
        },
    )
    assert picture.status_code == 200
    assert picture.json()["image"] == "data:image/jpeg;base64,abc="

    card = client.post(
        f"/chats/{thread_id}/messages",
        headers=teacher,
        json={
            "role": "card",
            "elapsedMs": 800,
            "card": {
                "tool": "test",
                "title": "Проверка",
                "items": ["1/2 + 1/4"],
                "sections": [{"title": "Задания", "items": ["1/2 + 1/4"]}],
                "slides": [],
                "provider": "yandex",
                "notice": "Черновик",
                "draw": True,
            },
        },
    )
    assert card.status_code == 200
    assert card.json()["card"]["notice"] == "Черновик"
    assert card.json()["card"]["draw"] is True

    stored = client.get(f"/chats/{thread_id}", headers=teacher)
    assert stored.status_code == 200
    body = stored.json()
    assert body["title"] == "Подготовь урок про дроби"
    assert [item["role"] for item in body["messages"]] == ["user", "assistant", "assistant", "card"]
    assert body["messages"][2]["image"].startswith("data:image/jpeg;base64,")

    listed = client.get("/chats", headers=teacher)
    assert listed.status_code == 200
    assert listed.json()["items"][0]["id"] == thread_id

    assert client.get("/chats", headers=student).json()["items"] == []
    assert client.get(f"/chats/{thread_id}", headers=student).status_code == 404
    assert client.delete(f"/chats/{thread_id}", headers=student).status_code == 404

    removed = client.delete(f"/chats/{thread_id}", headers=teacher)
    assert removed.status_code == 200
    assert client.get(f"/chats/{thread_id}", headers=teacher).status_code == 404
    assert client.get("/chats", headers=teacher).json()["items"] == []


def test_chat_rejects_empty_message_and_unknown_thread() -> None:
    teacher = auth_headers(client)
    created = client.post("/chats", headers=teacher, json={"title": "Тема"})
    thread_id = created.json()["id"]
    empty = client.post(f"/chats/{thread_id}/messages", headers=teacher, json={"role": "user", "text": "  "})
    assert empty.status_code == 422
    assert client.get("/chats/nope", headers=teacher).status_code == 404


def test_chat_stops_after_message_limit(monkeypatch) -> None:
    monkeypatch.setattr(chats, "MESSAGE_LIMIT", 1)
    teacher = auth_headers(client)
    thread_id = client.post("/chats", headers=teacher, json={"title": "Лимит"}).json()["id"]
    first = client.post(f"/chats/{thread_id}/messages", headers=teacher, json={"role": "user", "text": "Первое"})
    assert first.status_code == 200
    second = client.post(f"/chats/{thread_id}/messages", headers=teacher, json={"role": "user", "text": "Второе"})
    assert second.status_code == 409
