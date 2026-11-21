from io import BytesIO
from urllib.parse import unquote

from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches

from documents import read_document
from main import app
from slides import DeckSlide, build_presentation, drop_picture_claim, parse_deck, refresh_copy, render_deck

client = TestClient(app)


def test_roundtrip_reads_pptx_text() -> None:
    payload = render_deck("Пушкин", [DeckSlide("Лицей", "Годы учения в Царском Селе")])
    extracted = read_document("old.pptx", payload)
    assert extracted["kind"] == "pptx"
    assert "Царском Селе" in str(extracted["text"])


def test_parse_deck_ignores_markdown_fence() -> None:
    raw = """```json
    {"title":"Пушкин","slides":[{"title":"Лицей","points":["1811–1817"]}]}
    ```"""
    title, slides = parse_deck(raw)
    assert title == "Пушкин"
    assert slides == [("Лицей", "1811–1817")]


def test_restyle_keeps_source_text_and_picture() -> None:
    image = BytesIO()
    Image.new("RGB", (80, 50), (180, 40, 40)).save(image, format="PNG")
    source = Presentation()
    slide = source.slides.add_slide(source.slide_layouts[6])
    box = slide.shapes.add_textbox(Inches(0.5), Inches(0.4), Inches(8), Inches(1.2))
    box.text_frame.text = "Лицей\nГоды учения в Царском Селе и подробный рассказ, который нужно оставить"
    slide.shapes.add_picture(BytesIO(image.getvalue()), Inches(1), Inches(2), Inches(2))
    raw = BytesIO()
    source.save(raw)
    payload, _title = build_presentation("local", "обнови оформление", [("old.pptx", raw.getvalue())])
    presentation = Presentation(BytesIO(payload))
    text = "\n".join(
        shape.text_frame.text
        for built in presentation.slides
        for shape in built.shapes
        if getattr(shape, "has_text_frame", False)
    )
    pictures = [
        shape
        for built in presentation.slides
        for shape in built.shapes
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE
    ]
    assert "Царском Селе" in text
    assert "изображения из исходных файлов" in text
    assert pictures


def test_short_model_answer_keeps_original(monkeypatch) -> None:
    monkeypatch.setattr(
        "slides.complete_model",
        lambda *args, **kwargs: '{"title":"t","slides":[{"title":"Лицей","body":"коротко"}]}',
    )
    original = "Годы учения в Царском Селе. " * 12
    slides = refresh_copy(
        "yandex",
        "обнови факты",
        [DeckSlide("Лицей", original)],
    )
    assert original in slides[0].body


def test_compose_from_slides_without_files() -> None:
    slides = '{"title":"Дроби","slides":[{"title":"Части целого","body":"Дробь 3/8 показывает три части из восьми."}]}'
    response = client.post("/v1/compose", data={"prompt": "Дроби", "provider": "local", "slides": slides})
    assert response.status_code == 200
    assert response.content.startswith(b"PK")
    presentation = Presentation(BytesIO(response.content))
    text = "\n".join(
        shape.text_frame.text
        for built in presentation.slides
        for shape in built.shapes
        if getattr(shape, "has_text_frame", False)
    )
    assert "3/8" in text
    assert "Текст урока" in text
    assert "изображен" not in text.lower()


def test_compose_returns_pptx(monkeypatch) -> None:
    def fake(mode: str, instruction: str, files: list[tuple[str, bytes]]) -> tuple[bytes, str]:
        assert mode == "yandex"
        assert "обнови" in instruction
        assert files[0][0] == "old.txt"
        return render_deck("Пушкин", [DeckSlide("Лицей", "Обновлённый факт")]), "Пушкин"

    monkeypatch.setattr("main.build_presentation", fake)
    response = client.post(
        "/v1/compose",
        files={"file": ("old.txt", "Пушкин родился в 1799 году".encode(), "text/plain")},
        data={"prompt": "обнови факты", "provider": "yandex"},
    )
    assert response.status_code == 200
    assert response.content.startswith(b"PK")
    presentation = Presentation(BytesIO(response.content))
    assert len(presentation.slides) == 2


def _deck_text(payload: bytes) -> str:
    presentation = Presentation(BytesIO(payload))
    return "\n".join(
        shape.text_frame.text
        for built in presentation.slides
        for shape in built.shapes
        if getattr(shape, "has_text_frame", False)
    )


def test_picture_claim_is_removed_from_generated_title() -> None:
    assert drop_picture_claim("Презентация с картинками") == "Презентация"
    assert drop_picture_claim("Презентация «Дроби с картинками»") == "Презентация «Дроби»"
    assert drop_picture_claim("Картины передвижников") == "Картины передвижников"
    slides = '{"title":"Презентация с картинками","slides":[{"title":"Вулкан","body":"Вулкан — это гора, из которой выходит магма."}]}'
    response = client.post("/v1/compose", data={"prompt": "с картинками", "provider": "local", "slides": slides})
    assert response.status_code == 200
    filename = unquote(response.headers["content-disposition"])
    assert "картинк" not in filename.lower()
    text = _deck_text(response.content)
    assert "Вулкан" in text
    assert "Текст урока" in text
    assert "изображен" not in text.lower()


def test_text_file_cover_does_not_promise_pictures() -> None:
    payload, _title = build_presentation(
        "local",
        "",
        [("tema.txt", "Дроби\nДробь 3/8 показывает часть целого.".encode())],
    )
    text = _deck_text(payload)
    assert "Текст из исходных файлов" in text
    assert "изображен" not in text.lower()
