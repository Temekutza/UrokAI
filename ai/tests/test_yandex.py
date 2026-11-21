from yandex import cosine, extract_text, lines, nearest, recognize_blocks, yandex_assist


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


def test_cloud_photo_runs_ocr_qwen_and_deepseek(monkeypatch) -> None:
    calls: list[str] = []

    def fake_recognize(image: str, mime: str) -> str:
        assert image == "abcd"
        assert mime == "jpeg"
        return "3/8"

    def fake_model(name: str, instructions: str, user_text: str, max_tokens: int) -> str:
        calls.append(name)
        return "балл 4"

    monkeypatch.setattr("yandex.recognize", fake_recognize)
    monkeypatch.setattr("yandex.complete_model", fake_model)
    result = yandex_assist("проверь", image_base64="abcd", image_mime="jpeg", criterion="знаменатель")
    assert calls == ["qwen3.6-35b-a3b", "deepseek-v4.1-flash"]
    assert result["steps"] == ["ocr:handwritten", "qwen3.6-35b", "deepseek-v4.1-flash"]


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
