from __future__ import annotations

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class RecognitionStatus(StrEnum):
    RECOGNIZED = "RECOGNIZED"
    UNCERTAIN = "UNCERTAIN"
    UNREADABLE = "UNREADABLE"


class VerificationStatus(StrEnum):
    VERIFIED_SUGGESTION = "VERIFIED_SUGGESTION"
    UNCERTAIN = "UNCERTAIN"
    REJECTED = "REJECTED"
    TEACHER_CONFIRMED = "TEACHER_CONFIRMED"
    TEACHER_EDITED = "TEACHER_EDITED"


class LocationStatus(StrEnum):
    LOCATED = "LOCATED"
    UNLOCATED = "UNLOCATED"


class ReviewStatus(StrEnum):
    VISION_SERVICE_UNAVAILABLE = "VISION_SERVICE_UNAVAILABLE"
    VISION_TIMEOUT = "VISION_TIMEOUT"
    MODEL_NOT_LOADED = "MODEL_NOT_LOADED"
    RECOGNITION_INVALID_OUTPUT = "RECOGNITION_INVALID_OUTPUT"
    NEEDS_BETTER_IMAGE = "NEEDS_BETTER_IMAGE"
    NEEDS_HUMAN_REVIEW = "NEEDS_HUMAN_REVIEW"
    DRAFT_READY = "DRAFT_READY"
    FAILED = "FAILED"


class NormalizedBox(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(gt=0, le=1)
    height: float = Field(gt=0, le=1)

    @model_validator(mode="after")
    def inside_page(self) -> "NormalizedBox":
        if self.x + self.width > 1.000001 or self.y + self.height > 1.000001:
            raise ValueError("bbox leaves the original page")
        return self


class RecognitionBlock(BaseModel):
    block_id: str = Field(min_length=1, max_length=120)
    page_id: str = Field(min_length=1, max_length=120)
    region_type: Literal[
        "answer", "question", "formula", "table", "drawing", "teacher_mark", "unknown"
    ] = "unknown"
    text: str = Field(max_length=20_000)
    alternatives: list[str] = Field(default_factory=list, max_length=8)
    bbox: NormalizedBox | None = None
    polygon: list[tuple[float, float]] | None = None
    reading_order: int = Field(ge=0)
    recognition_status: RecognitionStatus
    recognition_confidence: float | None = Field(default=None, ge=0, le=1)
    source_engine: str = Field(min_length=1, max_length=120)
    source_image_version: Literal["original", "corrected", "enhanced", "crop"]
    transform_metadata: dict[str, object] = Field(default_factory=dict)


class ReviewIssue(BaseModel):
    issue_id: str = Field(min_length=1, max_length=120)
    submission_id: str = Field(min_length=1, max_length=120)
    page_id: str = Field(min_length=1, max_length=120)
    question_id: str | None = Field(default=None, max_length=120)
    block_ids: list[str] = Field(min_length=1, max_length=20)
    category: Literal[
        "calculation",
        "rule_application",
        "spelling",
        "punctuation",
        "content",
        "formatting",
        "missing_answer",
    ]
    student_evidence: str = Field(min_length=1, max_length=4_000)
    expected_result: str = Field(min_length=1, max_length=4_000)
    explanation: str = Field(min_length=1, max_length=4_000)
    rubric_criterion_id: str = Field(min_length=1, max_length=120)
    suggested_deduction: float = Field(ge=0)
    recognition_status: RecognitionStatus
    verification_status: VerificationStatus
    location_status: LocationStatus
    bbox: NormalizedBox | None = None
    polygon: list[tuple[float, float]] | None = None
    review_required: bool = True

    @model_validator(mode="after")
    def location_is_consistent(self) -> "ReviewIssue":
        if self.location_status == LocationStatus.LOCATED and not (self.bbox or self.polygon):
            raise ValueError("located issue has no geometry")
        if self.recognition_status != RecognitionStatus.RECOGNIZED:
            self.verification_status = VerificationStatus.UNCERTAIN
            self.review_required = True
        return self


class ReviewResult(BaseModel):
    submission_id: str
    status: ReviewStatus
    pages: list[dict[str, object]] = Field(default_factory=list)
    blocks: list[RecognitionBlock] = Field(default_factory=list)
    issues: list[ReviewIssue] = Field(default_factory=list)
    transcription: str = ""
    suggested_grade: int | None = Field(default=None, ge=1, le=5)
    suggested_reason: str = ""
    review_required: bool = True
    model_versions: dict[str, str] = Field(default_factory=dict)
    prompt_versions: dict[str, str] = Field(default_factory=dict)
    warnings: list[str] = Field(default_factory=list)
    timings_ms: dict[str, int] = Field(default_factory=dict)
