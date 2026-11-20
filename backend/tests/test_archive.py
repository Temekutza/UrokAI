from fastapi.testclient import TestClient

from api import documents as documents_route
from main import app

client = TestClient(app)


def test_saved_file_can_be_deleted(monkeypatch) -> None:
    monkeypatch.setattr(
        documents_route,
        "forward_document",
        lambda *args, **kwargs: {"title": "Ответ", "text": "Дроби", "items": [], "steps": []},
    )
    response = client.post(
        "/documents",
        files={"file": ("note.txt", "Дроби".encode(), "text/plain")},
        data={"prompt": "Проверь"},
    )
    assert response.status_code == 200
    items = client.get("/files").json()["items"]
    assert items[0]["name"] == "note.txt"
    removed = client.delete(f"/files/{items[0]['id']}")
    assert removed.status_code == 200
    assert client.get("/files").json()["items"] == []
