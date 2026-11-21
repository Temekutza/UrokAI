from __future__ import annotations

import json
import os
from io import BytesIO
from typing import Literal

from dotenv import load_dotenv
from urllib.parse import quote

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from PIL import Image
from pydantic import BaseModel, Field, field_validator

import base64
from pathlib import Path

from documents import IMAGE_SUFFIXES, photo_text, read_document
from fallback import attempt
from nodes import embed, grade, node_status, recognize, recommend
from diffusion import diffusion_image
from ollama import ollama_assist, ollama_image
from reply import local_assist
from review import MAX_PAGES, render_pdf_pages, review_submission
from slides import build_presentation, illustrate, render_deck, slides_from_payload, wants_drawing
from tools import clarification_text, cloud_task_card, run_tool, topic_of
from yandex import cloud_job, draw, picture_brief, picture_title, yandex_assist

load_dotenv()

app = FastAPI(title="UrokAI AI")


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


def default_provider() -> str:
    return os.environ.get("AI_PROVIDER", "local")


def chosen(body: AssistRequest) -> str:
    return body.provider or default_provider()


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "provider": default_provider(),
        "yandex": bool(os.environ.get("YANDEX_API_KEY", "").strip()),
        "nodes": node_status(),
    }


class GradeRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=8000)
    context: str | None = Field(default=None, max_length=8000)
    criterion: str | None = Field(default=None, max_length=8000)


class RecognizeRequest(BaseModel):
    prompt: str = Field(default="Перепиши ответ ученика как написан", max_length=8000)
    image_base64: str = Field(min_length=1, max_length=8_000_000)
    image_mime: Literal["jpeg", "png"] | None = None


class EmbedRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


class RecommendRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=8000)
    context: str | None = Field(default=None, max_length=8000)


@app.post("/v1/review")
async def review_work(
    submission_id: str = Form(..., min_length=1, max_length=120),
    assignment: str = Form("", max_length=8000),
    criteria: str = Form("[]", max_length=32_000),
    file: list[UploadFile] = File(...),
) -> dict[str, object]:
    if not file or len(file) > 8:
        raise HTTPException(status_code=415, detail="Нужно от 1 до 8 изображений")
    try:
        parsed = json.loads(criteria)
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Критерии должны быть JSON-массивом") from error
    if not isinstance(parsed, list) or any(not isinstance(item, dict) for item in parsed):
        raise HTTPException(status_code=422, detail="Критерии должны быть JSON-массивом объектов")
    uploads: list[tuple[str, bytes]] = []
    for upload in file:
        data = await upload.read()
        if not data or len(data) > 20 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Изображение пустое или больше 20 МБ")
        if upload.content_type == "application/pdf":
            try:
                uploads.extend(render_pdf_pages(data, upload.filename or "document.pdf"))
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
        elif upload.content_type in {"image/jpeg", "image/png", "image/webp"}:
            uploads.append((upload.filename or "page", data))
        else:
            raise HTTPException(status_code=415, detail="Review принимает JPG, PNG, WebP или PDF")
        if len(uploads) > MAX_PAGES:
            raise HTTPException(status_code=413, detail=f"В работе больше {MAX_PAGES} страниц")
    return review_submission(submission_id, uploads, parsed[:24], assignment).model_dump(mode="json")


def _node_call(action):
    try:
        return action()
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Узел не ответил") from error


@app.post("/v1/grade")
def grade_work(body: GradeRequest) -> dict[str, object]:
    return _node_call(lambda: grade(body.prompt, body.context, body.criterion))


@app.post("/v1/recognize")
def recognize_work(body: RecognizeRequest) -> dict[str, object]:
    return _node_call(lambda: recognize(body.image_base64, body.image_mime, body.prompt))


@app.post("/v1/embed")
def embed_text(body: EmbedRequest) -> dict[str, object]:
    return _node_call(lambda: embed(body.text))


@app.post("/v1/recommend")
def recommend_materials(body: RecommendRequest) -> dict[str, object]:
    return _node_call(lambda: recommend(body.prompt, body.context))


def _teacher_source(prompt: str, context: str | None) -> str:
    """Тема и класс берутся из слов учителя, не из предыдущих ответов модели."""
    parts = [prompt]
    if context:
        for line in context.splitlines():
            if line.startswith("Учитель:"):
                parts.append(line.split(":", 1)[-1])
    return "\n".join(parts)


def _with_photo(context: str | None, image_base64: str, mime: str | None, prefer: str) -> str:
    prefix = context.strip() if context else ""
    try:
        seen = photo_text(base64.b64decode(image_base64), mime or "jpeg", prefer)
        found = f"Текст с фото:\n{seen}"
    except Exception:
        found = "Фото приложено, но текст с него не прочитался. Всё равно сделай то, что просит учитель."
    return f"{prefix}\n\n{found}".strip()


@app.post("/v1/assist")
def assist(body: AssistRequest) -> dict[str, object]:
    mode = chosen(body)

    if body.tool:
        question = clarification_text(body.tool, _teacher_source(body.prompt, body.context))
        if question:
            raise HTTPException(status_code=422, detail=question)

    def run(candidate: str) -> dict[str, object]:
        context = body.context
        image = None
        if body.image_base64:
            if candidate == "yandex":
                image = body.image_base64
            else:
                context = _with_photo(body.context, body.image_base64, body.image_mime, candidate)
        if body.tool:
            return run_tool(candidate, body.tool, body.prompt, context, image_base64=image)
        if candidate == "yandex":
            if image and cloud_job(body.prompt, has_image=True) == "photo-tasks":
                return cloud_task_card("test", body.prompt, context, topic_of(body.prompt), image_base64=image)
            return yandex_assist(
                body.prompt,
                context,
                image_base64=image,
                image_mime=body.image_mime,
                criterion=body.criterion,
                examples=body.examples,
                exercises=body.exercises,
            )
        if candidate == "ollama":
            return ollama_assist(body.prompt, context)
        return local_assist(body.prompt, context)

    try:
        return attempt(mode, run)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


def _answer(mode: str, prompt: str, context: str, criterion: str | None) -> dict[str, object]:
    if mode == "yandex":
        return yandex_assist(prompt, context, criterion=criterion or None)
    if mode == "ollama":
        return ollama_assist(prompt, context)
    return local_assist(prompt, context)


def _read_named(files: list[tuple[str, bytes]], prefer: str) -> tuple[str, list[str], list[tuple[str, str]]]:
    if not files:
        raise HTTPException(status_code=415, detail="Прикрепите файл")
    if len(files) > 8:
        raise HTTPException(status_code=415, detail="Можно прикрепить не больше 8 файлов")
    labeled: list[str] = []
    sources: list[tuple[str, str]] = []
    steps: list[str] = []
    for name, data in files:
        try:
            extracted = read_document(name, data, prefer)
        except ValueError as error:
            raise HTTPException(status_code=415, detail=f"{name}: {error}") from error
        text = str(extracted["text"])
        sources.append((name, text))
        labeled.append(f"Файл «{name}»:\n{text}")
        steps.extend(str(step) for step in extracted["steps"])
    joined = labeled[0].split("\n", 1)[-1] if len(labeled) == 1 else "\n\n".join(labeled)
    return joined, steps, sources


@app.post("/v1/documents")
async def documents(
    file: list[UploadFile] = File(...),
    prompt: str = Form(""),
    provider: Literal["ollama", "yandex", "local"] | None = Form(None),
    criterion: str = Form(""),
) -> dict[str, object]:
    mode = provider or default_provider()
    if not file:
        raise HTTPException(status_code=415, detail="Прикрепите файл")
    if len(file) > 8:
        raise HTTPException(status_code=415, detail="Можно прикрепить не больше 8 файлов")
    named = [(upload.filename or "файл", await upload.read()) for upload in file]
    question = prompt.strip()
    if (
        mode == "yandex"
        and question
        and len(named) == 1
        and Path(named[0][0]).suffix.lower() in IMAGE_SUFFIXES
        and cloud_job(question, has_image=True) == "photo-tasks"
    ):
        try:
            card = cloud_task_card(
                "test",
                question,
                None,
                topic_of(question),
                image_base64=base64.b64encode(named[0][1]).decode("ascii"),
            )
        except (RuntimeError, OSError, httpx.HTTPError):
            card = None
        if card:
            card["filename"] = named[0][0]
            card["kind"] = "document"
            card.setdefault("text", "")
            return card
    text, steps, _sources = _read_named(named, mode)
    result: dict[str, object] = {
        "filename": file[0].filename or "",
        "kind": "documents" if len(file) > 1 else "document",
        "text": text,
        "steps": steps,
    }
    question = prompt.strip()
    if not question:
        return result
    if not text.strip() and any(word in question.lower() for word in ("проверь", "проверка", "оцени")):
        raise HTTPException(
            status_code=422,
            detail="NEEDS_HUMAN_REVIEW: текст работы не распознан, оценивание не запускалось",
        )
    source = text.strip() or "Файл приложен, но текст из него не прочитался."
    try:
        answer = attempt(mode, lambda candidate: _answer(candidate, question, source, criterion.strip() or None))
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    result.update(answer)
    result["steps"] = [*steps, *answer.get("steps", [])]
    return result


class DrawRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=1000)
    provider: Literal["ollama", "yandex", "local"] | None = None

    @field_validator("prompt")
    @classmethod
    def prompt_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("prompt is empty")
        return stripped


def _draw_failure(error: Exception) -> str:
    response = getattr(error, "response", None)
    status = getattr(response, "status_code", None)
    if status == 403:
        return (
            "Ключ Яндекса не может рисовать картинки. "
            "Нужна роль ai.imageGeneration.user и область ключа yc.ai.imageGeneration.execute."
        )
    if isinstance(error, RuntimeError) and str(error).strip():
        return str(error)
    return "Не удалось нарисовать картинку"


def _chat_jpeg(data: bytes) -> bytes:
    image = Image.open(BytesIO(data))
    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    image.thumbnail((768, 768))
    output = BytesIO()
    image.save(output, format="JPEG", quality=80)
    return output.getvalue()


def _local_picture(prompt: str) -> bytes:
    try:
        return ollama_image(prompt)
    except RuntimeError as error:
        if "не установлена" not in str(error):
            raise
    return diffusion_image(prompt)


@app.post("/v1/draw")
def draw_picture(body: DrawRequest) -> dict[str, str]:
    painter = _local_picture if body.provider in ("ollama", "local") else draw
    try:
        image = _chat_jpeg(painter(picture_brief(body.prompt)))
    except (RuntimeError, OSError, httpx.HTTPError) as error:
        raise HTTPException(status_code=503, detail=_draw_failure(error)) from error
    return {"title": picture_title(body.prompt), "image": base64.b64encode(image).decode("ascii")}


def _asked_to_draw(prompt: str, flag: str) -> bool:
    return flag.strip().lower() in {"1", "true", "yes", "on"} or wants_drawing(prompt)


@app.post("/v1/compose")
async def compose(
    prompt: str = Form(...),
    provider: Literal["ollama", "yandex", "local"] | None = Form(None),
    slides: str = Form(""),
    draw: str = Form(""),
    file: list[UploadFile] = File(default=[]),
) -> Response:
    if len(file) > 8:
        raise HTTPException(status_code=415, detail="Можно прикрепить не больше 8 файлов")
    uploads: list[tuple[str, bytes]] = []
    for upload in file:
        uploads.append((upload.filename or "файл", await upload.read()))
    mode = provider or default_provider()
    asked = _asked_to_draw(prompt, draw)
    steps = "slides"
    illustrate.source = ""
    try:
        if slides.strip() and not uploads:
            title, deck = slides_from_payload(slides)
            deck = illustrate(deck, mode, draw=asked)
            payload = render_deck(title, deck)
        elif not uploads:
            raise HTTPException(status_code=415, detail="Прикрепите файл")
        else:
            payload, title = build_presentation(mode, prompt.strip(), uploads, pictures=True, draw=asked)
        source = getattr(illustrate, "source", "")
        if source:
            steps = f"slides,{source}"
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    download = quote(f"{title}.pptx")
    return Response(
        content=payload,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={
            "Content-Disposition": f"attachment; filename=urokai.pptx; filename*=UTF-8''{download}",
            "X-UrokAI-Steps": steps,
        },
    )
