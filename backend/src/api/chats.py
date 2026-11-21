from __future__ import annotations

import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator

from features.chats import ChatLimit, ChatNotFound, add_message, create_chat, delete_chat, list_chats, read_chat
from features.session import require_account

router = APIRouter()
_THREAD_ID = re.compile(r"^[a-f0-9]{32}$")
_TOOLS = {"reply", "lesson", "test", "worksheet", "presentation", "review", "materials", "upload", "classes"}
_JPEG = re.compile(r"^data:image/jpeg;base64,[A-Za-z0-9+/=]+$")
Line = Annotated[str, Field(max_length=8000)]


class SectionIn(BaseModel):
    title: str = Field(default="", max_length=500)
    items: list[Line] = Field(default_factory=list, max_length=80)


class SlideIn(BaseModel):
    title: str = Field(default="", max_length=500)
    body: str = Field(default="", max_length=8000)


class CardIn(BaseModel):
    tool: Literal["lesson", "test", "worksheet", "presentation"]
    title: str = Field(min_length=1, max_length=500)
    items: list[Line] = Field(default_factory=list, max_length=80)
    sections: list[SectionIn] = Field(default_factory=list, max_length=20)
    slides: list[SlideIn] = Field(default_factory=list, max_length=20)
    provider: str = Field(default="", max_length=40)
    notice: str = Field(default="", max_length=1000)
    draw: bool = False


class CreateChat(BaseModel):
    title: str = Field(default="", max_length=500)


class MessageIn(BaseModel):
    role: Literal["user", "assistant", "card"]
    text: str = Field(default="", max_length=8000)
    title: str = Field(default="", max_length=500)
    items: list[Line] = Field(default_factory=list, max_length=80)
    tool: str = Field(default="reply", max_length=40)
    provider: str = Field(default="", max_length=40)
    elapsed_ms: int = Field(default=0, ge=0, le=3_600_000, alias="elapsedMs")
    notice: str = Field(default="", max_length=1000)
    image: str = Field(default="", max_length=1_500_000)
    card: CardIn | None = None

    model_config = {"populate_by_name": True}

    @model_validator(mode="after")
    def check_role(self) -> MessageIn:
        if self.role == "user" and not self.text.strip():
            raise ValueError("Пустое сообщение")
        if self.role == "assistant" and not self.title.strip():
            raise ValueError("Пустой ответ")
        if self.role == "card" and (self.card is None or not self.card.title.strip()):
            raise ValueError("Нет карточки")
        return self

    @field_validator("tool")
    @classmethod
    def known_tool(cls, value: str) -> str:
        return value if value in _TOOLS else "reply"

    @field_validator("image")
    @classmethod
    def jpeg_picture(cls, value: str) -> str:
        if value and not _JPEG.fullmatch(value):
            raise ValueError("Нужна картинка JPEG")
        return value


def _lines(values: list[str], limit: int = 40) -> list[str]:
    lines: list[str] = []
    for value in values:
        line = value.strip()
        if not line:
            continue
        lines.append(line[:4000])
        if len(lines) >= limit:
            break
    return lines


def _payload(body: MessageIn) -> dict[str, object]:
    if body.role == "user":
        return {"role": "user", "text": body.text.strip()[:4000]}
    if body.role == "assistant":
        stored: dict[str, object] = {
            "role": "assistant",
            "title": body.title.strip()[:300],
            "items": _lines(body.items),
            "tool": body.tool,
            "provider": body.provider.strip(),
            "elapsedMs": body.elapsed_ms,
        }
        if body.notice.strip():
            stored["notice"] = body.notice.strip()[:1000]
        if body.image:
            stored["image"] = body.image
        return stored
    card = body.card
    assert card is not None
    stored_card: dict[str, object] = {
        "tool": card.tool,
        "title": card.title.strip()[:300],
        "items": _lines(card.items),
        "sections": [
            {"title": section.title.strip()[:300], "items": _lines(section.items)}
            for section in card.sections
            if section.title.strip() or section.items
        ],
        "slides": [
            {"title": (slide.title.strip() or "Слайд")[:300], "body": slide.body.strip()[:4000]}
            for slide in card.slides
            if slide.title.strip() or slide.body.strip()
        ],
        "provider": card.provider.strip(),
    }
    if card.notice.strip():
        stored_card["notice"] = card.notice.strip()[:1000]
    if card.draw:
        stored_card["draw"] = True
    return {"role": "card", "elapsedMs": body.elapsed_ms, "card": stored_card}


def _missing() -> HTTPException:
    return HTTPException(status_code=404, detail="Чат не найден.")


def _known(thread_id: str) -> None:
    if not _THREAD_ID.fullmatch(thread_id):
        raise HTTPException(status_code=404, detail="Чат не найден.")


@router.get("/chats")
def chats(account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    return {"items": list_chats(account["id"])}


@router.post("/chats")
def open_chat(body: CreateChat, account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    return create_chat(account["id"], body.title)


@router.get("/chats/{thread_id}")
def chat(thread_id: str, account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    _known(thread_id)
    try:
        return read_chat(account["id"], thread_id)
    except ChatNotFound as error:
        raise _missing() from error


@router.delete("/chats/{thread_id}")
def remove_chat(thread_id: str, account: dict[str, str] = Depends(require_account)) -> dict[str, bool]:
    _known(thread_id)
    try:
        delete_chat(account["id"], thread_id)
    except ChatNotFound as error:
        raise _missing() from error
    return {"ok": True}


@router.post("/chats/{thread_id}/messages")
def append(thread_id: str, body: MessageIn, account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    _known(thread_id)
    try:
        return add_message(account["id"], thread_id, _payload(body))
    except ChatNotFound as error:
        raise _missing() from error
    except ChatLimit as error:
        raise HTTPException(status_code=409, detail="В чате слишком много сообщений.") from error
