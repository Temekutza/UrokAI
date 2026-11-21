import base64

from ollama import ollama_image


class Response:
    def __init__(self, status: int, payload: dict[str, object]) -> None:
        self.status_code = status
        self.payload = payload

    def json(self) -> dict[str, object]:
        return self.payload


class Client:
    def __init__(self, timeout: int) -> None:
        assert timeout == 240
        self.posts: list[tuple[str, dict[str, object]]] = []

    def __enter__(self) -> "Client":
        return self

    def __exit__(self, *_args: object) -> bool:
        return False

    def get(self, url: str) -> Response:
        assert url.endswith("/api/ps")
        return Response(200, {"models": [{"name": "intime-qwen3-32b:latest"}]})

    def post(self, url: str, json: dict[str, object]) -> Response:
        self.posts.append((url, json))
        if url.endswith("/api/show"):
            return Response(200, {"capabilities": ["image"]})
        if json.get("keep_alive") == 0:
            return Response(200, {"done": True})
        return Response(200, {"image": base64.b64encode(b"png-bytes").decode()})


def test_ollama_image_frees_the_text_model_and_reads_the_picture(monkeypatch) -> None:
    client = Client(240)

    monkeypatch.setattr("ollama.httpx.Client", lambda timeout: client)
    assert ollama_image("осень") == b"png-bytes"
    generate = next(payload for url, payload in client.posts if url.endswith("/api/generate") and "prompt" in payload)
    assert generate["model"] == "x/flux2-klein:4b-bf16"
    assert generate["prompt"] == "осень"
    assert generate["width"] == 768
    assert generate["steps"] == 4
    released = [payload["model"] for _url, payload in client.posts if payload.get("keep_alive") == 0]
    assert released == ["intime-qwen3-32b:latest", "x/flux2-klein:4b-bf16"]


def test_ollama_image_explains_a_missing_model(monkeypatch) -> None:
    class Missing(Client):
        def post(self, url: str, json: dict[str, object]) -> Response:
            assert url.endswith("/api/show")
            return Response(404, {"error": "model 'x/flux2-klein:4b-bf16' not found"})

    monkeypatch.setattr("ollama.httpx.Client", lambda timeout: Missing(timeout))
    try:
        ollama_image("осень")
    except RuntimeError as error:
        assert "не установлена" in str(error)
        assert "x/flux2-klein:4b-bf16" in str(error)
    else:
        raise AssertionError("отсутствие модели должно останавливать рисование")
