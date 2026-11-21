from io import BytesIO
from urllib.parse import unquote

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches

from documents import read_document
from main import app
from slides import DeckSlide, build_presentation, drop_picture_claim, illustrate, parse_deck, refresh_copy, render_deck, wants_drawing

client = TestClient(app)


@pytest.fixture(autouse=True)
def keep_compose_offline(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("main.illustrate", lambda slides, mode="yandex", draw=False: slides)
    monkeypatch.setattr("slides.commons_image", lambda _query: None)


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
    def fake(mode: str, instruction: str, files: list[tuple[str, bytes]], pictures: bool = False, draw: bool = False) -> tuple[bytes, str]:
        del pictures, draw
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


def test_compose_draws_a_slide_illustration(monkeypatch) -> None:
    def fake_draw(prompt: str) -> bytes:
        assert "Вулкан" in prompt
        assert "без букв" in prompt.lower()
        image = BytesIO()
        Image.new("RGB", (64, 64), (20, 90, 80)).save(image, format="JPEG")
        return image.getvalue()

    monkeypatch.setenv("YANDEX_API_KEY", "test-key")
    monkeypatch.setattr("slides.draw", fake_draw)
    monkeypatch.setattr("main.illustrate", illustrate)
    slides = '{"title":"Вулканы","slides":[{"title":"Вулкан","body":"Вулкан — это гора, из которой выходит магма."}]}'
    response = client.post("/v1/compose", data={"prompt": "Нарисуй иллюстрации к вулканам", "provider": "yandex", "slides": slides})
    assert response.status_code == 200
    assert response.headers["x-urokai-steps"] == "slides,alice-art"
    pictures = [
        shape
        for built in Presentation(BytesIO(response.content)).slides
        for shape in built.shapes
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE
    ]
    text = _deck_text(response.content)
    assert pictures
    assert "Текст урока и иллюстрации" in text


def test_compose_draws_local_slide_illustrations(monkeypatch) -> None:
    def fake_local(prompts: list[str]) -> list[bytes]:
        assert prompts and "Вулкан" in prompts[0]
        image = BytesIO()
        Image.new("RGB", (64, 64), (20, 90, 80)).save(image, format="JPEG")
        return [image.getvalue()]

    monkeypatch.setattr("slides.diffusion_images", fake_local)
    monkeypatch.setattr("main.illustrate", illustrate)
    slides = '{"title":"Вулканы","slides":[{"title":"Вулкан","body":"Вулкан — это гора, из которой выходит магма."}]}'
    response = client.post("/v1/compose", data={"prompt": "Нарисуй иллюстрации к вулканам", "provider": "ollama", "slides": slides})
    assert response.status_code == 200
    assert response.headers["x-urokai-steps"] == "slides,local-image"
    pictures = [
        shape
        for built in Presentation(BytesIO(response.content)).slides
        for shape in built.shapes
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE
    ]
    assert pictures
    assert "Текст урока и иллюстрации" in _deck_text(response.content)


def test_cloud_deck_falls_back_to_local_pictures(monkeypatch) -> None:
    def fake_local(prompts: list[str]) -> list[bytes]:
        assert "Осень" in prompts[0]
        image = BytesIO()
        Image.new("RGB", (64, 64), (180, 90, 20)).save(image, format="JPEG")
        return [image.getvalue()]

    monkeypatch.setenv("YANDEX_API_KEY", "test-key")
    monkeypatch.setattr("slides.draw", lambda _prompt: (_ for _ in ()).throw(RuntimeError("нет прав")))
    monkeypatch.setattr("slides.diffusion_images", fake_local)
    monkeypatch.setattr("main.illustrate", illustrate)
    slides = '{"title":"Осень","slides":[{"title":"Осень","body":"Осенью листья становятся жёлтыми."}]}'
    response = client.post("/v1/compose", data={"prompt": "Нарисуй иллюстрации к осени", "provider": "yandex", "slides": slides})
    assert response.status_code == 200
    assert response.headers["x-urokai-steps"] == "slides,local-image"
    assert "Текст урока и иллюстрации" in _deck_text(response.content)


def test_failed_drawing_keeps_the_text_deck(monkeypatch) -> None:
    def fail_draw(_prompt: str) -> bytes:
        raise AssertionError("обычный запрос не рисует")

    monkeypatch.setattr("slides.draw", fail_draw)
    monkeypatch.setattr("slides.diffusion_images", lambda _prompts: (_ for _ in ()).throw(AssertionError("обычный запрос не рисует")))
    monkeypatch.setattr("main.illustrate", illustrate)
    slides = '{"title":"Вулканы","slides":[{"title":"Вулкан","body":"Вулкан — это гора."}]}'
    response = client.post("/v1/compose", data={"prompt": "Вулканы", "provider": "local", "slides": slides})
    assert response.status_code == 200
    assert response.headers["x-urokai-steps"] == "slides"
    assert "изображен" not in _deck_text(response.content).lower()

    monkeypatch.setattr("slides.draw", lambda _prompt: (_ for _ in ()).throw(RuntimeError("нет картинки")))
    monkeypatch.setattr("slides.diffusion_images", lambda _prompts: (_ for _ in ()).throw(RuntimeError("нет модели")))
    drawn = client.post("/v1/compose", data={"prompt": "Нарисуй иллюстрации", "provider": "local", "slides": slides})
    assert drawn.status_code == 200
    assert drawn.headers["x-urokai-steps"] == "slides"
    assert "изображен" not in _deck_text(drawn.content).lower()


def test_file_deck_adds_local_illustrations(monkeypatch) -> None:
    def fake_local(prompts: list[str]) -> list[bytes]:
        assert prompts and "Дроби" in prompts[0]
        image = BytesIO()
        Image.new("RGB", (64, 64), (20, 90, 80)).save(image, format="JPEG")
        return [image.getvalue()]

    monkeypatch.setattr("slides.diffusion_images", fake_local)
    payload, _title = build_presentation(
        "local",
        "нарисуй иллюстрации",
        [("tema.txt", "Дроби\nДробь 3/8 показывает часть целого.".encode())],
        pictures=True,
    )
    text = _deck_text(payload)
    pictures = [
        shape
        for built in Presentation(BytesIO(payload)).slides
        for shape in built.shapes
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE
    ]
    assert pictures
    assert "Текст из исходных файлов и иллюстрации" in text


def test_text_file_cover_does_not_promise_pictures() -> None:
    payload, _title = build_presentation(
        "local",
        "",
        [("tema.txt", "Дроби\nДробь 3/8 показывает часть целого.".encode())],
    )
    text = _deck_text(payload)
    assert "Текст из исходных файлов" in text
    assert "изображен" not in text.lower()


def _jpeg(color: tuple[int, int, int] = (20, 90, 80)) -> bytes:
    image = BytesIO()
    Image.new("RGB", (64, 64), color).save(image, format="JPEG")
    return image.getvalue()


def _pictures(payload: bytes):
    return [
        shape
        for built in Presentation(BytesIO(payload)).slides
        for shape in built.shapes
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE
    ]


def test_drawing_is_requested_only_by_a_verb() -> None:
    assert wants_drawing("Нарисуй иллюстрации к вулканам")
    assert wants_drawing("Сгенерируй картинки")
    assert wants_drawing("сделай иллюстрации")
    assert wants_drawing("сделай мне картинки")
    assert not wants_drawing("сделай презентацию с картинками")
    assert not wants_drawing("Презентация с картинками")
    assert not wants_drawing("Картины передвижников")
    assert not wants_drawing("Вулканы")


def test_plain_deck_uses_commons(monkeypatch) -> None:
    def fake_commons(query: str):
        assert query in {"Вулкан", "Лава"}
        return _jpeg(), "Иван Иванов, CC BY-SA, Wikimedia Commons"

    monkeypatch.setattr("slides.commons_image", fake_commons)
    monkeypatch.setattr("slides.draw", lambda _prompt: (_ for _ in ()).throw(AssertionError("не рисовать")))
    monkeypatch.setattr("slides.diffusion_images", lambda _prompts: (_ for _ in ()).throw(AssertionError("не рисовать")))
    monkeypatch.setattr("main.illustrate", illustrate)
    slides = '{"title":"Вулканы","slides":[{"title":"Вулкан","body":"Вулкан — это гора."},{"title":"Лава","body":"Лава течёт вниз."}]}'
    response = client.post("/v1/compose", data={"prompt": "Вулканы", "provider": "yandex", "slides": slides})
    assert response.status_code == 200
    assert response.headers["x-urokai-steps"] == "slides,wikimedia"
    text = _deck_text(response.content)
    assert "Иван Иванов" in text
    assert len(_pictures(response.content)) == 2


def test_draw_flag_paints_every_empty_slide(monkeypatch) -> None:
    prompts: list[str] = []

    def fake_draw(prompt: str) -> bytes:
        prompts.append(prompt)
        assert "без букв" in prompt.lower()
        return _jpeg()

    monkeypatch.setenv("YANDEX_API_KEY", "test-key")
    monkeypatch.setattr("slides.draw", fake_draw)
    monkeypatch.setattr("slides.commons_image", lambda _query: (_ for _ in ()).throw(AssertionError("поиск не нужен")))
    monkeypatch.setattr("main.illustrate", illustrate)
    slides = '{"title":"Вулканы","slides":[{"title":"Вулкан","body":"Гора."},{"title":"Лава","body":"Поток."}]}'
    response = client.post(
        "/v1/compose",
        data={"prompt": "Вулканы", "provider": "yandex", "slides": slides, "draw": "1"},
    )
    assert response.status_code == 200
    assert response.headers["x-urokai-steps"] == "slides,alice-art"
    assert len(prompts) == 2
    assert len(_pictures(response.content)) == 2


def test_source_picture_stays_and_empty_slide_uses_commons(monkeypatch) -> None:
    source = _jpeg((180, 40, 40))

    def fake_commons(query: str):
        assert "Вулкан" in query
        return _jpeg((1, 2, 3)), "Автор, CC BY, Wikimedia Commons"

    monkeypatch.setattr("slides.commons_image", fake_commons)
    monkeypatch.setattr("slides.diffusion_images", lambda _prompts: (_ for _ in ()).throw(AssertionError("не рисовать")))
    deck = illustrate(
        [DeckSlide("Лицей", "текст", [source]), DeckSlide("Вулкан", "гора")],
        "local",
    )
    assert deck[0].images == [source]
    assert deck[1].images
    assert deck[1].images[0] != source
    assert "Автор" in deck[1].credits[0]
    payload = render_deck("Тема", deck, from_files=True, source_images=False)
    text = _deck_text(payload)
    assert "Автор" in text
    assert "Текст из исходных файлов и иллюстрации" in text


def test_file_picture_is_not_replaced(monkeypatch) -> None:
    image = BytesIO(_jpeg((180, 40, 40)))
    source = Presentation()
    kept = source.slides.add_slide(source.slide_layouts[6])
    box = kept.shapes.add_textbox(Inches(0.5), Inches(0.4), Inches(8), Inches(1.2))
    box.text_frame.text = "Лицей\nГоды учения в Царском Селе"
    kept.shapes.add_picture(image, Inches(1), Inches(2), Inches(2))
    empty = source.slides.add_slide(source.slide_layouts[6])
    empty.shapes.add_textbox(Inches(0.5), Inches(0.4), Inches(8), Inches(1)).text_frame.text = "Вулкан\nГора, из которой выходит магма"
    raw = BytesIO()
    source.save(raw)
    queries: list[str] = []

    def fake_commons(query: str):
        queries.append(query)
        return _jpeg(), "Автор, CC BY, Wikimedia Commons"

    monkeypatch.setattr("slides.commons_image", fake_commons)
    monkeypatch.setattr("slides.draw", lambda _prompt: (_ for _ in ()).throw(AssertionError("не рисовать")))
    payload, _title = build_presentation("local", "", [("old.pptx", raw.getvalue())], pictures=True)
    assert queries == ["Вулкан"]
    text = _deck_text(payload)
    assert "Царском Селе" in text
    assert "Автор" in text
    assert len(_pictures(payload)) == 2
