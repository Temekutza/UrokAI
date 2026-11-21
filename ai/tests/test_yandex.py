import base64
from io import BytesIO

import httpx
from fastapi.testclient import TestClient
from PIL import Image

from main import app
from yandex import art_image, cosine, draw, extract_text, lines, nearest, picture_brief, picture_title, recognize_blocks, yandex_assist


def test_extract_responses_text() -> None:
    payload = {
        "output": [
            {"type": "message", "content": [{"type": "output_text", "text": "Первый пункт"}]},
        ]
    }
    assert extract_text(payload) == "Первый пункт"


def test_nearest_uses_doc_and_query(monkeypatch) -> None:
    vectors = {
        ("query", "дроби"): [1.0, 0.0],
        ("doc", "общий знаменатель"): [0.9, 0.1],
        ("doc", "климат"): [0.0, 1.0],
    }

    def fake_embed(text: str, kind: str) -> list[float]:
        return vectors[(kind, text)]

    monkeypatch.setattr("yandex.embed", fake_embed)
    assert nearest("дроби", ["климат", "общий знаменатель"], 1) == ["общий знаменатель"]
    assert cosine([1.0, 0.0], [1.0, 0.0]) == 1.0


def test_cloud_text_calls_only_qwen(monkeypatch) -> None:
    calls: list[str] = []

    def fake_model(name: str, instructions: str, user_text: str, max_tokens: int) -> str:
        calls.append(name)
        return "Вопрос один\nВопрос два"

    monkeypatch.setattr("yandex.complete_model", fake_model)
    result = yandex_assist("Составь вопросы")
    assert calls == ["qwen3.6-35b-a3b"]
    assert result["steps"] == ["qwen3.6-35b"]
    assert lines("Вопрос один\nВопрос два") == result["items"]


def test_cloud_photo_reads_with_qwen_and_grades_with_deepseek(monkeypatch) -> None:
    calls: list[str] = []

    def fake_vision(image: str, prompt: str) -> dict[str, object]:
        assert image == "abcd"
        return {"blocks": [{"text": "3/8"}], "unreadable": False}

    def fake_json(
        name: str,
        instructions: str,
        user_text: str,
        max_tokens: int,
        reasoning: str = "none",
        temperature: float = 0.3,
    ) -> dict[str, object]:
        calls.append(name)
        assert name == "deepseek-v4.1-flash"
        assert "3/8" in user_text
        assert "знаменатель" in user_text
        return {
            "suggested_grade": 4,
            "issues": [
                {
                    "student_evidence": "3/8",
                    "explanation": "неверный знаменатель",
                    "expected_result": "5/8",
                }
            ],
        }

    def fail_model(*_args: object, **_kwargs: object) -> str:
        raise AssertionError("страницу читает Qwen vision, отдельный текстовый вызов не нужен")

    monkeypatch.setattr("yandex.recognize_vision", fake_vision)
    monkeypatch.setattr("yandex.complete_json", fake_json)
    monkeypatch.setattr("yandex.complete_model", fail_model)
    monkeypatch.setattr(
        "yandex.recognize",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("ocr не нужен")),
    )
    result = yandex_assist("проверь", image_base64="abcd", image_mime="jpeg", criterion="знаменатель")
    assert calls == ["deepseek-v4.1-flash"]
    assert result["steps"] == ["vision:qwen3.6-35b-a3b", "deepseek-v4.1-flash"]
    assert "ocr:handwritten" not in result["steps"]
    assert any("3/8" in str(item) and "5/8" in str(item) for item in result["items"])


def test_recognize_blocks_normalizes_geometry_and_preserves_engines(monkeypatch) -> None:
    def fake_response(_image: str, _mime: str, model: str = "handwritten"):
        text = "7 × 8 = 54" if model == "handwritten" else "="
        return {
            "result": {
                "textAnnotation": {
                    "width": "1000",
                    "height": "500",
                    "fullText": "7 × 8 = 54",
                    "blocks": [
                        {
                            "lines": [
                                {
                                    "text": text,
                                    "boundingBox": {
                                        "vertices": [
                                            {"x": "100", "y": "100"},
                                            {"x": "600", "y": "100"},
                                            {"x": "600", "y": "200"},
                                            {"x": "100", "y": "200"},
                                        ]
                                    },
                                }
                            ]
                        }
                    ],
                }
            }
        }

    monkeypatch.setattr("yandex._ocr_response", fake_response)
    result = recognize_blocks("abc", "jpeg")

    assert result["text"].startswith("7 × 8 = 54")
    assert result["blocks"][0]["bbox"] == [0.1, 0.2, 0.6, 0.4]
    assert {block["source_engine"] for block in result["blocks"]} == {
        "yandex-handwritten",
        "yandex-page",
    }


def test_class_hour_picture_keeps_the_subject() -> None:
    prompt = "Сгенерируй мне картинку на классный час"
    assert picture_title(prompt) == "Классный час"
    brief = picture_brief(prompt)
    assert "классный час" in brief
    assert "сгенерир" not in brief.lower()
    assert "без букв" in brief


def test_art_image_reads_jpeg_and_reports_model_error() -> None:
    encoded = base64.b64encode(b"jpeg").decode()
    assert art_image({"done": True, "response": {"image": encoded}}) == b"jpeg"
    assert art_image({"done": False, "id": "op"}) is None
    try:
        art_image({"done": True, "error": {"message": "запрещено"}})
    except RuntimeError as error:
        assert "запрещено" in str(error)
    else:
        raise AssertionError("ошибка генерации должна останавливать разбор")


def test_draw_asks_alice_art_for_a_square(monkeypatch) -> None:
    encoded = base64.b64encode(b"jpeg-bytes").decode()
    seen: dict[str, object] = {}

    class Image:
        b64_json = encoded

    class Images:
        def generate(self, **kwargs: object) -> object:
            seen.update(kwargs)
            return type("Result", (), {"data": [Image()]})()

    class Client:
        def __init__(self) -> None:
            self.images = Images()

    monkeypatch.setenv("YANDEX_API_KEY", "test-key")
    monkeypatch.setenv("YANDEX_FOLDER_ID", "folder")
    monkeypatch.setattr("yandex._art_client", Client)
    assert draw("вулкан") == b"jpeg-bytes"
    assert str(seen["model"]).endswith("/aliceai-image-art-3.0/latest")
    assert seen["size"] == "1024x1024"
    assert seen["prompt"] == "вулкан"
    assert seen["response_format"] == "b64_json"


def test_draw_endpoint_explains_missing_permission(monkeypatch) -> None:
    request = httpx.Request("POST", "https://llm.api.cloud.yandex.net/foundationModels/v1/imageGenerationAsync")
    response = httpx.Response(403, request=request, json={"message": "PermissionDenied"})

    def denied(_prompt: str) -> bytes:
        raise httpx.HTTPStatusError("denied", request=request, response=response)

    monkeypatch.setattr("main.draw", denied)
    result = TestClient(app).post("/v1/draw", json={"prompt": "Сделай картинку осень"})
    assert result.status_code == 503
    assert "ai.imageGeneration.user" in result.json()["detail"]


def test_draw_endpoint_uses_the_local_model(monkeypatch) -> None:
    def fake_local(prompt: str) -> bytes:
        assert "осень" in prompt
        image = BytesIO()
        Image.new("RGB", (8, 8), (180, 90, 20)).save(image, format="JPEG")
        return image.getvalue()

    def fail_cloud(_prompt: str) -> bytes:
        raise AssertionError("локальный запрос не должен идти в Яндекс")

    monkeypatch.setattr("main.ollama_image", fake_local)
    monkeypatch.setattr("main.draw", fail_cloud)
    response = TestClient(app).post("/v1/draw", json={"prompt": "Сделай картинку осень", "provider": "ollama"})
    assert response.status_code == 200
    assert response.json()["title"] == "Осень"


def test_draw_endpoint_explains_a_missing_local_model(monkeypatch) -> None:
    def missing(_prompt: str) -> bytes:
        raise RuntimeError("Локальная модель для картинок не установлена (x/flux2-klein:4b-bf16).")

    monkeypatch.setattr("main.ollama_image", missing)
    monkeypatch.setattr("main.diffusion_image", missing)
    response = TestClient(app).post("/v1/draw", json={"prompt": "Сделай картинку осень", "provider": "local"})
    assert response.status_code == 503
    assert "не установлена" in response.json()["detail"]


def test_draw_endpoint_falls_back_to_the_local_gpu(monkeypatch) -> None:
    def missing(_prompt: str) -> bytes:
        raise RuntimeError("Локальная модель для картинок не установлена (x/flux2-klein:4b-bf16).")

    def fake_diffusion(prompt: str) -> bytes:
        assert "осень" in prompt
        image = BytesIO()
        Image.new("RGB", (8, 8), (180, 90, 20)).save(image, format="JPEG")
        return image.getvalue()

    monkeypatch.setattr("main.ollama_image", missing)
    monkeypatch.setattr("main.diffusion_image", fake_diffusion)
    response = TestClient(app).post("/v1/draw", json={"prompt": "Сделай картинку осень", "provider": "ollama"})
    assert response.status_code == 200
    assert response.json()["title"] == "Осень"


def test_draw_endpoint_returns_a_class_hour_picture(monkeypatch) -> None:
    def fake_draw(prompt: str) -> bytes:
        assert "классный час" in prompt
        assert "без букв" in prompt
        image = BytesIO()
        Image.new("RGB", (8, 8), (20, 90, 80)).save(image, format="JPEG")
        return image.getvalue()

    monkeypatch.setattr("main.draw", fake_draw)
    response = TestClient(app).post("/v1/draw", json={"prompt": "Сгенерируй мне картинку на классный час"})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Классный час"
    assert base64.b64decode(body["image"]).startswith(b"\xff\xd8")


def _task(condition: str, answer: str, *, options: list[str] | None = None, solution: str = "") -> dict[str, object]:
    return {
        "condition": condition,
        "options": options or [],
        "answer": answer,
        "criterion": "короткая проверка",
        "solution": solution,
    }


def test_cloud_generation_uses_qwen_alice_and_deepseek(monkeypatch) -> None:
    calls: list[str] = []

    def fake_json(
        name: str,
        instructions: str,
        user_text: str,
        max_tokens: int,
        reasoning: str = "none",
        temperature: float = 0.3,
    ) -> dict[str, object]:
        calls.append(name)
        if "verdict" in instructions:
            return {
                "title": "Тест",
                "tasks": [_task("Сколько будет 2/3 + 1/3?", "б", options=["1/3", "1", "2/3", "3/3"]) | {"verdict": "исправлено"}],
            }
        if name == "aliceai-llm-flash":
            assert "не повторяй" in user_text or "Уже выданные" in user_text
            return {"title": "Тренажёр", "tasks": [_task("Назовите половину яблока.", "1/2")]}
        if name == "deepseek-v4.1-flash":
            assert reasoning == "medium"
            return {
                "title": "Сложные",
                "tasks": [_task("Докажите, что 2/3 < 3/4.", "8/12 < 9/12", solution="приведите к знаменателю 12")],
            }
        assert name == "qwen3.6-35b-a3b"
        assert "Навык:" in user_text
        assert "Образцы задач не переданы." in user_text
        return {
            "title": "Тест",
            "tasks": [_task("Сколько будет 2/3 + 1/3?", "а", options=["1/3", "1", "2/3", "3/3"])],
        }

    monkeypatch.setattr("yandex.complete_json", fake_json)
    client = TestClient(app)
    ordinary = client.post(
        "/v1/assist",
        json={"prompt": "Создай тест по теме «Клетка», 6 класс", "provider": "yandex", "tool": "test"},
    )
    assert ordinary.status_code == 200
    body = ordinary.json()
    assert calls == ["qwen3.6-35b-a3b", "aliceai-llm-flash", "deepseek-v4.1-flash"]
    assert body["steps"] == ["qwen3.6-35b", "aliceai-llm-flash", "verify:deepseek-v4.1-flash"]
    key = body["sections"][1]["items"][0]
    assert "1 — б" in key
    assert "1 — а" not in key

    calls.clear()
    math = client.post(
        "/v1/assist",
        json={"prompt": "Создай тест по дробям, 5 класс", "provider": "yandex", "tool": "test"},
    ).json()
    assert calls[0] == "qwen3.6-35b-a3b"
    assert calls.count("deepseek-v4.1-flash") == 2
    assert "aliceai-llm-flash" in calls
    assert "verify:deepseek-v4.1-flash" in math["steps"]
    assert any(str(item).startswith("Решение:") for item in math["items"])

    calls.clear()
    drill = client.post(
        "/v1/assist",
        json={
            "prompt": "Собери 10 домашних вариантов по теме «Клетка», 6 класс, конспект урока",
            "provider": "yandex",
            "tool": "worksheet",
        },
    ).json()
    assert calls[0] == "qwen3.6-35b-a3b"
    assert "aliceai-llm-flash" in calls
    assert drill["steps"][-1] == "verify:deepseek-v4.1-flash"
    assert drill["tool"] == "worksheet"


def test_photo_tasks_go_through_qwen_vision(monkeypatch) -> None:
    seen: list[str] = []

    def fake_vision(image: str, instructions: str, user_text: str, max_tokens: int = 4000) -> dict[str, object]:
        seen.append("vision")
        assert image == "abcd"
        assert "странице" in instructions or "фото" in instructions
        return {
            "title": "По странице",
            "tasks": [_task("Как растения дышат?", "а", options=["жабрами", "листьями", "корнями", "корой"])],
        }

    def fake_json(
        name: str,
        instructions: str,
        user_text: str,
        max_tokens: int,
        reasoning: str = "none",
        temperature: float = 0.3,
    ) -> dict[str, object]:
        seen.append(name)
        if "verdict" in instructions:
            return {
                "title": "По странице",
                "tasks": [
                    _task("Как растения дышат?", "б", options=["жабрами", "листьями", "корнями", "корой"])
                    | {"verdict": "исправлено"}
                ],
            }
        return {"title": "Тренажёр", "tasks": [_task("Назовите газ фотосинтеза.", "углекислый газ")]}

    monkeypatch.setattr("yandex.vision_json", fake_vision)
    monkeypatch.setattr("yandex.complete_json", fake_json)
    response = TestClient(app).post(
        "/v1/assist",
        json={
            "prompt": "составь 5 задач по этому параграфу в том же стиле",
            "provider": "yandex",
            "image_base64": "abcd",
            "image_mime": "jpeg",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert seen[0] == "vision"
    assert "aliceai-llm-flash" in seen
    assert body["steps"][0] == "vision:qwen3.6-35b-a3b"
    assert body["steps"][-1] == "verify:deepseek-v4.1-flash"
    assert "1 — б" in body["sections"][1]["items"][0]
    assert "1 — а" not in body["sections"][1]["items"][0]
