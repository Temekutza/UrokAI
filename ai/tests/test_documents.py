from io import BytesIO

from docx import Document
from fastapi.testclient import TestClient
from PIL import Image

from documents import read_document
from main import app

client = TestClient(app)


def test_reads_text() -> None:
    result = read_document("work.txt", "Дроби 3/8".encode())
    assert result["kind"] == "text"
    assert result["text"] == "Дроби 3/8"


def test_reads_docx() -> None:
    document = Document()
    document.add_paragraph("Сравните 2/3 и 3/4")
    buffer = BytesIO()
    document.save(buffer)
    result = read_document("sheet.docx", buffer.getvalue())
    assert result["kind"] == "docx"
    assert "2/3" in str(result["text"])


def test_rejects_unknown_type() -> None:
    try:
        read_document("virus.exe", b"data")
    except ValueError as error:
        assert "PDF" in str(error)
    else:
        raise AssertionError("expected ValueError")


def test_image_goes_to_ocr(monkeypatch) -> None:
    def fail_cloud(_image: str) -> str:
        raise RuntimeError("vision down")

    def fake_recognize(image: str, mime: str) -> str:
        assert mime == "png"
        assert image
        return "ответ 5/8"

    monkeypatch.setattr("documents.cloud_page_text", fail_cloud)
    monkeypatch.setattr("documents.recognize", fake_recognize)
    image = BytesIO()
    Image.new("RGB", (8, 8), "white").save(image, format="PNG")
    result = read_document("scan.png", image.getvalue())
    assert result == {"kind": "image", "text": "ответ 5/8", "steps": ["ocr:handwritten"]}


def test_yandex_document_reads_with_qwen_before_ocr(monkeypatch) -> None:
    def fake_cloud(image: str) -> str:
        assert image
        return "параграф про дроби"

    def fail_ocr(*_args, **_kwargs):
        raise AssertionError("ocr не нужен")

    monkeypatch.setattr("documents.cloud_page_text", fake_cloud)
    monkeypatch.setattr("documents.recognize", fail_ocr)
    image = BytesIO()
    Image.new("RGB", (8, 8), "white").save(image, format="PNG")
    result = read_document("scan.png", image.getvalue(), "yandex")
    assert result == {"kind": "image", "text": "параграф про дроби", "steps": ["vision:qwen3.6-35b-a3b"]}


def test_unreadable_photo_is_not_graded(monkeypatch) -> None:
    def fail(*_args, **_kwargs):
        raise RuntimeError("ocr down")

    monkeypatch.setattr("documents.cloud_page_text", fail)
    monkeypatch.setattr("documents.recognize", fail)
    monkeypatch.setattr("documents._vision_text", fail)
    image = BytesIO()
    Image.new("RGB", (8, 8), "white").save(image, format="PNG")
    response = client.post(
        "/v1/documents",
        files={"file": ("scan.png", image.getvalue(), "image/png")},
        data={"prompt": "Проверь работу", "provider": "local"},
    )
    assert response.status_code == 422
    assert "NEEDS_HUMAN_REVIEW" in response.json()["detail"]


def test_upload_answers_from_document(monkeypatch) -> None:
    def fake_local(prompt: str, context: str | None = None) -> dict[str, object]:
        assert "Дроби" in (context or prompt)
        return {"title": "Вопросы", "items": ["Сравните"], "provider": "local", "steps": []}

    monkeypatch.setattr("main.local_assist", fake_local)
    response = client.post(
        "/v1/documents",
        files={"file": ("note.txt", "Дроби".encode(), "text/plain")},
        data={"prompt": "Составь вопросы", "provider": "local"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "Дроби"
    assert body["items"] == ["Сравните"]
    assert body["steps"] == ["text"]
