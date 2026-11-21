import httpx
from fastapi.testclient import TestClient
import pytest

from main import app
from nodes import VisionError, recognize
from review_models import ReviewStatus

client = TestClient(app)


def test_remote_nodes_are_not_ready_without_address(monkeypatch) -> None:
    monkeypatch.delenv("VISION_BASE_URL", raising=False)
    monkeypatch.delenv("VISION_API_KEY", raising=False)
    monkeypatch.delenv("RECOMMEND_BASE_URL", raising=False)
    monkeypatch.delenv("RECOMMEND_API_KEY", raising=False)
    body = client.get("/health").json()
    assert body["nodes"]["grade"]["ready"] is True
    assert body["nodes"]["grade"]["where"] == "local"
    assert body["nodes"]["vision"]["ready"] is False
    assert body["nodes"]["recommend"]["ready"] is False


def test_vision_health_reports_configured_fallback(monkeypatch) -> None:
    monkeypatch.delenv("VISION_BASE_URL", raising=False)
    monkeypatch.delenv("VISION_API_KEY", raising=False)
    monkeypatch.setenv("YANDEX_API_KEY", "cloud-key")

    body = client.get("/health").json()["nodes"]["vision"]

    assert body["ready"] is False
    assert body["operational"] is True
    assert body["fallback"] == {"provider": "yandex-ocr", "configured": True}


def test_recognize_refuses_without_5070(monkeypatch) -> None:
    monkeypatch.delenv("VISION_BASE_URL", raising=False)
    monkeypatch.delenv("VISION_API_KEY", raising=False)
    response = client.post("/v1/recognize", json={"image_base64": "abc"})
    assert response.status_code == 503


def test_recognize_keeps_student_error(monkeypatch) -> None:
    captured: dict[str, object] = {}

    def fake_post(self, url, json=None, headers=None):
        captured["url"] = url
        captured["json"] = json
        captured["authorization"] = headers["Authorization"]
        request = httpx.Request("POST", url)
        return httpx.Response(
            200,
            json={"tasks": [{"recognized_text": "7 × 8 = 54", "uncertain": False}]},
            request=request,
        )

    monkeypatch.setenv("VISION_BASE_URL", "http://192.168.31.182:8787/v1/ocr")
    monkeypatch.setenv("VISION_API_KEY", "vision-key")
    monkeypatch.setattr(httpx.Client, "post", fake_post)
    response = client.post("/v1/recognize", json={"image_base64": "abc", "image_mime": "jpeg"})
    assert response.status_code == 200
    assert response.json()["tasks"][0]["recognized_text"] == "7 × 8 = 54"
    assert captured["url"] == "http://192.168.31.182:8787/v1/ocr"
    assert captured["authorization"] == "Bearer vision-key"
    assert captured["json"]["preserve_errors"] is True


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (httpx.ConnectError("connection refused"), ReviewStatus.VISION_SERVICE_UNAVAILABLE),
        (httpx.ReadTimeout("read timeout"), ReviewStatus.VISION_TIMEOUT),
    ],
)
def test_recognize_classifies_transport_failures(monkeypatch, error, expected_status) -> None:
    monkeypatch.setenv("VISION_BASE_URL", "http://vision.example.test")
    monkeypatch.setenv("VISION_API_KEY", "vision-key")
    monkeypatch.setattr(httpx.Client, "post", lambda *_args, **_kwargs: (_ for _ in ()).throw(error))

    with pytest.raises(VisionError) as caught:
        recognize("abc", "jpeg", "recognize")

    assert caught.value.status == expected_status
    assert caught.value.retryable is True


def test_recognize_classifies_missing_model(monkeypatch) -> None:
    def fake_post(*_args, **_kwargs):
        request = httpx.Request("POST", "http://vision.example.test/v1/ocr")
        return httpx.Response(404, text="model not found", request=request)

    monkeypatch.setenv("VISION_BASE_URL", "http://vision.example.test")
    monkeypatch.setenv("VISION_API_KEY", "vision-key")
    monkeypatch.setattr(httpx.Client, "post", fake_post)

    with pytest.raises(VisionError) as caught:
        recognize("abc", "jpeg", "recognize")

    assert caught.value.status == ReviewStatus.MODEL_NOT_LOADED


def test_recognize_classifies_invalid_json(monkeypatch) -> None:
    def fake_post(*_args, **_kwargs):
        request = httpx.Request("POST", "http://vision.example.test/v1/ocr")
        return httpx.Response(200, content=b"not-json", request=request)

    monkeypatch.setenv("VISION_BASE_URL", "http://vision.example.test")
    monkeypatch.setenv("VISION_API_KEY", "vision-key")
    monkeypatch.setattr(httpx.Client, "post", fake_post)

    with pytest.raises(VisionError) as caught:
        recognize("abc", "jpeg", "recognize")

    assert caught.value.status == ReviewStatus.RECOGNITION_INVALID_OUTPUT


def test_embed_calls_rag_embeddings(monkeypatch) -> None:
    captured: dict[str, object] = {}

    def fake_post(self, url, json=None, headers=None):
        captured["url"] = url
        captured["json"] = json
        request = httpx.Request("POST", url)
        vector = [0.1] * 1024 if json and json.get("texts") == ["дроби"] else [0.1, 0.2]
        return httpx.Response(
            200,
            json={"embeddings": [vector], "dimension": len(vector), "model": "qwen3-embedding:0.6b"},
            request=request,
        )

    monkeypatch.setenv("RECOMMEND_BASE_URL", "http://192.168.31.121:8088")
    monkeypatch.setenv("RECOMMEND_API_KEY", "recommend-key")
    monkeypatch.setattr(httpx.Client, "post", fake_post)
    response = client.post("/v1/embed", json={"text": "дроби"})
    assert response.status_code == 200
    assert response.json()["dimension"] == 1024
    assert len(response.json()["embedding"]) == 1024
    assert captured["url"] == "http://192.168.31.121:8088/embeddings"

    short = client.post("/v1/embed", json={"text": "короткий"})
    assert short.status_code == 503
    assert "1024" in short.json()["detail"]


def test_grade_quotes_student_answer(monkeypatch) -> None:
    def fake_text(instructions: str, user: str, max_tokens: int = 400) -> str:
        assert "не подменяй" in instructions
        assert "7 × 8 = 54" in user
        return "Ответ ученика: 7 × 8 = 54. Это неверно, верно 56."

    monkeypatch.setattr("nodes.ollama_text", fake_text)
    response = client.post(
        "/v1/grade",
        json={"prompt": "Проверь пример", "context": "7 × 8 = 54", "criterion": "7 × 8 = 56"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "ollama"
    assert "rtx-4090" in body["steps"]
    assert any("54" in item for item in body["items"])
