import pytest

from prompt_catalog import PromptError, _catalog, _file_text, prompt, prompt_ids, prompt_version
from review_prompts import (
    GRADING_PROMPT,
    GRADING_PROMPT_VERSION,
    RECOGNITION_PROMPT,
    RECOGNITION_PROMPT_VERSION,
)


def test_every_catalog_prompt_loads() -> None:
    ids = prompt_ids()
    assert ids
    for prompt_id in ids:
        text = prompt(prompt_id, subject="тема") if prompt_id.startswith("images.") else prompt(prompt_id)
        assert text.strip()
        assert prompt_version(prompt_id)


def test_review_wrapper_matches_catalog() -> None:
    assert RECOGNITION_PROMPT_VERSION == "recognition-v3"
    assert GRADING_PROMPT_VERSION == "grading-v3"
    assert prompt_version("review.recognition") == RECOGNITION_PROMPT_VERSION
    assert prompt_version("review.grading") == GRADING_PROMPT_VERSION
    assert RECOGNITION_PROMPT == prompt("review.recognition")
    assert GRADING_PROMPT == prompt("review.grading")


def test_grading_keeps_issue_contract() -> None:
    text = prompt("review.grading")
    for field in ("issues", "student_evidence", "block_ids", "suggested_grade", "rubric_criterion_id"):
        assert field in text
    assert "Дефект фото" in text


def test_grade_list_and_image_phrases() -> None:
    assert "не подменяй" in prompt("review.grade-list")
    assert "без букв" in prompt("images.school", subject="классный час")
    assert "без букв" in prompt("images.slide", subject="дроби")
    lesson = prompt("tools.lesson")
    assert lesson.startswith("Собери план урока")
    assert "Пиши обычным русским текстом" in lesson


def test_unknown_prompt_and_missing_file_fail() -> None:
    with pytest.raises(PromptError, match="Неизвестный промпт"):
        prompt("missing.prompt")
    catalog = _catalog()
    original = catalog["documents.verbatim"]["file"]
    catalog["documents.verbatim"]["file"] = "documents/missing.txt"
    try:
        with pytest.raises(PromptError, match="не найден"):
            prompt("documents.verbatim")
    finally:
        catalog["documents.verbatim"]["file"] = original
        _file_text.cache_clear()
