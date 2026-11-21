from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from features.archive import archive_note
from features.assistant import complete, draw_picture
from features.session import require_account

router = APIRouter()


class AssistRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=8000)
    context: str | None = Field(default=None, max_length=8000)
    provider: Literal["ollama", "yandex", "local"] | None = None
    image_base64: str | None = Field(default=None, max_length=8_000_000)
    image_mime: Literal["jpeg", "png"] | None = None
    criterion: str | None = Field(default=None, max_length=8000)
    examples: list[str] | None = Field(default=None, max_length=20)
    exercises: list[str] | None = Field(default=None, max_length=20)
    tool: Literal["lesson", "test", "worksheet", "presentation"] | None = None

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("prompt is empty")
        return stripped


@router.post("/assistant")
def assistant(body: AssistRequest) -> dict[str, object]:
    try:
        answer = complete(
            body.prompt,
            body.context,
            provider=body.provider,
            image_base64=body.image_base64,
            image_mime=body.image_mime,
            criterion=body.criterion,
            examples=body.examples,
            exercises=body.exercises,
            tool=body.tool,
        )
    except httpx.HTTPStatusError as error:
        detail = "AI недоступен"
        try:
            detail = str(error.response.json().get("detail") or detail)
        except Exception:
            pass
        raise HTTPException(status_code=502, detail=detail) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="AI недоступен") from error
    items = answer.get("items")
    text = "\n".join(str(item) for item in items) if isinstance(items, list) else None
    archive_note("assistant", body.prompt, text, body.provider)
    return answer


class DrawBody(BaseModel):
    prompt: str = Field(min_length=1, max_length=1000)
    provider: Literal["ollama", "yandex", "local"] | None = None

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("prompt is empty")
        return stripped


@router.post("/draw")
def draw(body: DrawBody, account: dict[str, str] = Depends(require_account)) -> dict[str, str]:
    del account
    try:
        return draw_picture(body.prompt, body.provider)
    except httpx.HTTPStatusError as error:
        detail = "Не удалось нарисовать картинку"
        try:
            detail = str(error.response.json().get("detail") or detail)
        except Exception:
            pass
        raise HTTPException(status_code=502, detail=detail) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="Не удалось нарисовать картинку") from error
