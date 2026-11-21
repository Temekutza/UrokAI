from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
import pytest
from pypdf import PdfWriter

from main import app
from nodes import VisionError
from review import _bbox, render_pdf_pages, review_submission
from review_models import ReviewStatus

client = TestClient(app)


def image_bytes(width: int = 640, height: int = 480) -> bytes:
    output = BytesIO()
    Image.new("RGB", (width, height), "white").save(output, format="PNG")
    return output.getvalue()


def test_qwen_bbox_is_normalized_and_invalid_box_is_rejected() -> None:
    box = _bbox([100, 200, 600, 300])
    assert box is not None
    assert box.x == pytest.approx(0.1)
    assert box.y == pytest.approx(0.2)
    assert box.width == pytest.approx(0.5)
    assert box.height == pytest.approx(0.1)
    assert _bbox([-1, 20, 100, 200]) is None
    assert _bbox([900, 900, 1100, 1000]) is None


def test_mult_page_pdf_is_rendered_without_changing_source() -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=300, height=400)
    writer.add_blank_page(width=400, height=300)
    source = BytesIO()
    writer.write(source)
    original = source.getvalue()
    pages = render_pdf_pages(original, "work.pdf")
    assert len(pages) == 2
    assert pages[0][0] == "work.pdf-page-1.jpg"
    assert pages[1][0] == "work.pdf-page-2.jpg"
    assert original == source.getvalue()
    with Image.open(BytesIO(pages[0][1])) as image:
        assert image.size == (600, 800)


@pytest.mark.parametrize(
    ("status", "message"),
    [
        (ReviewStatus.VISION_SERVICE_UNAVAILABLE, "временно недоступен"),
        (ReviewStatus.VISION_TIMEOUT, "не ответил вовремя"),
        (ReviewStatus.MODEL_NOT_LOADED, "не загружена"),
        (ReviewStatus.RECOGNITION_INVALID_OUTPUT, "некорректный"),
    ],
)
def test_vision_failures_are_not_reported_as_bad_image(monkeypatch, status, message) -> None:
    def fail(*_args, **_kwargs):
        raise VisionError(status, "technical failure", retryable=True)

    monkeypatch.setattr("review.recognize", fail)
    monkeypatch.setattr(
        "review.recognize_fallback",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(RuntimeError("fallback unavailable")),
    )
    monkeypatch.setattr("review.ollama_json", lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError()))
    result = review_submission(
        "submission-1",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верный ответ"}],
        "Вычислите",
    )
    assert result.status == status
    assert message in result.suggested_reason
    assert result.issues == []
    assert result.suggested_grade is None


def test_vision_outage_uses_structured_ocr_fallback(monkeypatch) -> None:
    def fail(*_args, **_kwargs):
        raise VisionError(
            ReviewStatus.VISION_SERVICE_UNAVAILABLE,
            "technical failure",
            retryable=True,
        )

    monkeypatch.setattr("review.recognize", fail)
    monkeypatch.setattr(
        "review.recognize_fallback",
        lambda *_args, **_kwargs: {
            "text": "7 × 8 = 54",
            "blocks": [
                {
                    "text": "7 × 8 = 54",
                    "bbox": [0.1, 0.2, 0.5, 0.3],
                    "confidence": 0.65,
                    "source_engine": "yandex-handwritten",
                }
            ],
            "_source_engine": "yandex-ocr",
        },
    )
    monkeypatch.setattr(
        "review.ollama_json",
        lambda *_args, **_kwargs: {"suggested_grade": None, "issues": []},
    )

    result = review_submission(
        "submission-fallback",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верный ответ"}],
        "Вычислите",
    )

    assert result.status == "DRAFT_READY"
    assert result.blocks[0].source_engine == "yandex-handwritten"
    assert result.blocks[0].bbox is not None
    assert any("резервный OCR" in warning for warning in result.warnings)


def test_empty_model_output_is_invalid_not_bad_image(monkeypatch) -> None:
    monkeypatch.setattr("review.recognize", lambda *_args, **_kwargs: {})
    result = review_submission(
        "submission-empty",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верный ответ"}],
        "Вычислите",
    )
    assert result.status == "RECOGNITION_INVALID_OUTPUT"
    assert result.issues == []


def test_model_can_explicitly_mark_image_unreadable(monkeypatch) -> None:
    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {"status": "UNREADABLE", "unreadable": True},
    )
    result = review_submission(
        "submission-unreadable",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верный ответ"}],
        "Вычислите",
    )
    assert result.status == "NEEDS_BETTER_IMAGE"
    assert "качество" in result.suggested_reason


def test_missing_criteria_stops_before_grading(monkeypatch) -> None:
    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {"text": "12 + 7 = 19"},
    )
    monkeypatch.setattr("review.ollama_json", lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError()))
    result = review_submission("submission-2", [("work.png", image_bytes())], [], "Вычислите")
    assert result.status == "NEEDS_HUMAN_REVIEW"
    assert "Критерии" in result.suggested_reason
    assert result.blocks[0].recognition_status == "UNCERTAIN"


def test_issue_without_ocr_evidence_is_rejected(monkeypatch) -> None:
    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {
            "blocks": [{"text": "12 + 7 = 19", "bbox": [100, 200, 600, 300], "confidence": 0.9}]
        },
    )
    monkeypatch.setattr(
        "review.ollama_json",
        lambda *_args, **_kwargs: {
            "suggested_grade": 2,
            "issues": [
                {
                    "block_ids": ["page-1-block-1"],
                    "category": "calculation",
                    "student_evidence": "12 + 7 = 20",
                    "expected_result": "19",
                    "explanation": "Неверная сумма",
                    "rubric_criterion_id": "criterion-1",
                    "suggested_deduction": 1,
                }
            ],
        },
    )
    result = review_submission(
        "submission-3",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верное вычисление"}],
        "Вычислите",
    )
    assert result.status == "DRAFT_READY"
    assert result.issues == []
    assert any("доказательство отсутствует" in warning for warning in result.warnings)


def test_wrong_product_stays_in_transcription_and_expected_answer_is_separate(monkeypatch) -> None:
    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {"blocks": [{"text": "7 × 8 = 54", "bbox": [80, 90, 420, 180], "confidence": 0.93}]},
    )
    monkeypatch.setattr(
        "review.ollama_json",
        lambda *_args, **_kwargs: {
            "suggested_grade": 2,
            "issues": [{
                "block_ids": ["page-1-block-1"],
                "category": "calculation",
                "student_evidence": "7 × 8 = 54",
                "expected_result": "56",
                "explanation": "Произведение вычислено неверно.",
                "rubric_criterion_id": "criterion-1",
                "suggested_deduction": 1,
            }],
        },
    )
    result = review_submission(
        "submission-product",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верное произведение"}],
        "Вычислите",
    )
    assert result.transcription == "7 × 8 = 54"
    assert result.blocks[0].text == "7 × 8 = 54"
    assert result.issues[0].student_evidence == "7 × 8 = 54"
    assert result.issues[0].expected_result == "56"
    assert result.suggested_grade == 2
    assert result.status == "DRAFT_READY"


def test_unknown_criterion_is_rejected(monkeypatch) -> None:
    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {"blocks": [{"text": "7 × 8 = 54", "confidence": 0.9}]},
    )
    monkeypatch.setattr(
        "review.ollama_json",
        lambda *_args, **_kwargs: {
            "suggested_grade": 9,
            "issues": [{
                "block_ids": ["page-1-block-1"],
                "student_evidence": "7 × 8 = 54",
                "expected_result": "56",
                "explanation": "Ошибка",
                "rubric_criterion_id": "criterion-missing",
            }],
        },
    )
    result = review_submission(
        "submission-unknown",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верное произведение"}],
        "Вычислите",
    )
    assert result.issues == []
    assert result.suggested_grade is None
    assert any("нет блока или критерия" in warning for warning in result.warnings)


def test_grading_request_lists_fragments_instead_of_json(monkeypatch) -> None:
    captured: dict[str, str] = {}

    def capture(_instructions: str, user: str, max_tokens: int = 800) -> dict[str, object]:
        captured["user"] = user
        assert max_tokens == 900
        return {"suggested_grade": 4, "issues": []}

    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {
            "blocks": [
                {"text": "2/12 + 3/18 = 5/36", "bbox": [10, 20, 400, 80], "confidence": 0.9},
                {"text": "ход\nрешения", "bbox": [10, 100, 400, 180], "confidence": 0.8},
            ]
        },
    )
    monkeypatch.setattr("review.ollama_json", capture)
    result = review_submission(
        "submission-format",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верный ответ"}],
        "Сложи дроби",
    )
    assert result.suggested_grade == 4
    assert result.status == "DRAFT_READY"
    assert "page-1-block-1: 2/12 + 3/18 = 5/36" in captured["user"]
    assert "page-1-block-2: ход решения" in captured["user"]
    assert "от 1 до 5" in captured["user"]
    assert not captured["user"].lstrip().startswith("{")


def test_grading_retries_when_model_copies_fragment(monkeypatch) -> None:
    calls = {"count": 0}

    def fake_json(_instructions: str, _user: str, max_tokens: int = 800) -> dict[str, object]:
        calls["count"] += 1
        if calls["count"] == 1:
            return {"block_id": "page-1-block-1", "text": "7 × 8 = 54"}
        return {
            "suggested_grade": 3,
            "issues": [{
                "block_ids": "page-1-block-1",
                "category": "calculation",
                "student_evidence": "7  ×  8 = 54",
                "expected_result": "56",
                "explanation": "Произведение вычислено неверно.",
                "rubric_criterion_id": "criterion-1",
                "suggested_deduction": 1,
            }],
        }

    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {"blocks": [{"text": "7 × 8 = 54", "bbox": [80, 90, 420, 180], "confidence": 0.93}]},
    )
    monkeypatch.setattr("review.ollama_json", fake_json)
    result = review_submission(
        "submission-retry",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верное произведение"}],
        "Вычислите",
    )
    assert calls["count"] == 2
    assert result.suggested_grade == 3
    assert result.issues[0].student_evidence == "7  ×  8 = 54"
    assert result.status == "DRAFT_READY"


def test_grading_retries_when_model_omits_grade(monkeypatch) -> None:
    calls = {"count": 0}

    def fake_json(_instructions: str, _user: str, max_tokens: int = 800) -> dict[str, object]:
        calls["count"] += 1
        if calls["count"] == 1:
            return {"suggested_grade": None, "issues": []}
        return {"suggested_grade": 4, "issues": []}

    monkeypatch.setattr(
        "review.recognize",
        lambda *_args, **_kwargs: {"blocks": [{"text": "12 + 7 = 19", "confidence": 0.9}]},
    )
    monkeypatch.setattr("review.ollama_json", fake_json)
    result = review_submission(
        "submission-grade",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верная сумма"}],
        "Вычислите",
    )
    assert calls["count"] == 2
    assert result.suggested_grade == 4
    assert result.issues == []
    assert result.status == "DRAFT_READY"


def test_long_page_keeps_grading_request_bounded() -> None:
    from review import _grading_user
    from review_models import RecognitionBlock, RecognitionStatus

    blocks = [
        RecognitionBlock(
            block_id=f"page-1-block-{index}",
            page_id="page-1",
            text="решение " * 80,
            reading_order=index - 1,
            recognition_status=RecognitionStatus.RECOGNIZED,
            source_engine="yandex-handwritten",
            source_image_version="corrected",
        )
        for index in range(1, 30)
    ]
    user = _grading_user("Задание", [{"id": "criterion-1", "label": "Ход решения"}], blocks)
    assert "page-1-block-1:" in user
    assert "не поместились" in user
    assert len(user) < 8000


def test_wrong_sum_is_explained_when_model_returns_no_issues(monkeypatch) -> None:
    monkeypatch.setattr("review.recognize", lambda *_args, **_kwargs: {"text": "24- 3- 21\n18 + 9 = 19"})
    monkeypatch.setattr(
        "review.ollama_json",
        lambda *_args, **_kwargs: {"suggested_grade": 2, "issues": []},
    )
    result = review_submission(
        "submission-sum",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Решение читается"}, {"id": "criterion-2", "label": "Показан ход решения"}],
        "Решите примеры",
    )
    assert result.suggested_grade == 3
    assert len(result.issues) == 1
    assert result.issues[0].student_evidence == "18 + 9 = 19"
    assert "27" in result.issues[0].explanation
    assert result.suggested_reason.startswith("В примере 18 + 9")
    assert "использован резервный OCR" not in result.suggested_reason


def test_correct_equation_does_not_become_an_issue(monkeypatch) -> None:
    monkeypatch.setattr("review.recognize", lambda *_args, **_kwargs: {"text": "24 - 3 = 21"})
    monkeypatch.setattr(
        "review.ollama_json",
        lambda *_args, **_kwargs: {"suggested_grade": None, "issues": []},
    )
    result = review_submission(
        "submission-correct",
        [("work.png", image_bytes())],
        [{"id": "criterion-1", "label": "Верное вычисление"}],
        "Решите пример",
    )
    assert result.issues == []
    assert result.suggested_grade == 5


def test_review_endpoint_rejects_fake_image() -> None:
    response = client.post(
        "/v1/review",
        files={"file": ("work.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        data={
            "submission_id": "submission-4",
            "criteria": '[{"id":"criterion-1","label":"Ответ"}]',
        },
    )
    assert response.status_code == 200
    assert response.json()["status"] == "NEEDS_BETTER_IMAGE"
    assert response.json()["issues"] == []
