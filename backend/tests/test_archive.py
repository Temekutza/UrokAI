from fastapi.testclient import TestClient

from api import documents as documents_route
from main import app
from tests.support import auth_headers

client = TestClient(app)


def test_saved_file_can_be_deleted(monkeypatch) -> None:
    teacher = auth_headers(client)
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
    items = client.get("/files", headers=teacher).json()["items"]
    assert items[0]["name"] == "note.txt"
    removed = client.delete(f"/files/{items[0]['id']}", headers=teacher)
    assert removed.status_code == 200
    assert client.get("/files", headers=teacher).json()["items"] == []
