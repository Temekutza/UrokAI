from __future__ import annotations

import os
from typing import Literal

from dotenv import load_dotenv
from urllib.parse import quote

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

from documents import read_document
from nodes import embed, grade, node_status, recognize, recommend
from ollama import ollama_assist
from reply import local_assist
from slides import build_presentation
from yandex import yandex_assist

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


@app.post("/v1/assist")
def assist(body: AssistRequest) -> dict[str, object]:
    mode = chosen(body)
    if mode == "yandex":
        try:
            return yandex_assist(
                body.prompt,
                body.context,
                image_base64=body.image_base64,
                image_mime=body.image_mime,
                criterion=body.criterion,
                examples=body.examples,
                exercises=body.exercises,
            )
        except RuntimeError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
    if mode == "ollama":
        return ollama_assist(body.prompt, body.context)
    return local_assist(body.prompt, body.context)


def _answer(mode: str, prompt: str, context: str, criterion: str | None) -> dict[str, object]:
    if mode == "yandex":
        return yandex_assist(prompt, context, criterion=criterion or None)
    if mode == "ollama":
        return ollama_assist(prompt, context)
    return local_assist(f"{prompt}\n\n{context}")


async def _read_uploads(files: list[UploadFile]) -> tuple[str, list[str], list[tuple[str, str]]]:
    if not files:
        raise HTTPException(status_code=415, detail="Прикрепите файл")
    if len(files) > 8:
        raise HTTPException(status_code=415, detail="Можно прикрепить не больше 8 файлов")
    labeled: list[str] = []
    sources: list[tuple[str, str]] = []
    steps: list[str] = []
    for upload in files:
        data = await upload.read()
        name = upload.filename or "файл"
        try:
            extracted = read_document(name, data)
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
    text, steps, _sources = await _read_uploads(file)
    result: dict[str, object] = {
        "filename": file[0].filename or "",
        "kind": "documents" if len(file) > 1 else "document",
        "text": text,
        "steps": steps,
    }
    question = prompt.strip()
    if not question:
        return result
    mode = provider or default_provider()
    try:
        answer = _answer(mode, question, text, criterion.strip())
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    result.update(answer)
    result["steps"] = [*steps, *answer.get("steps", [])]
    return result


@app.post("/v1/compose")
async def compose(
    file: list[UploadFile] = File(...),
    prompt: str = Form(...),
    provider: Literal["ollama", "yandex", "local"] | None = Form(None),
) -> Response:
    if len(file) > 8:
        raise HTTPException(status_code=415, detail="Можно прикрепить не больше 8 файлов")
    uploads: list[tuple[str, bytes]] = []
    for upload in file:
        uploads.append((upload.filename or "файл", await upload.read()))
    if not uploads:
        raise HTTPException(status_code=415, detail="Прикрепите файл")
    mode = provider or default_provider()
    try:
        payload, title = build_presentation(mode, prompt.strip(), uploads)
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
            "X-UrokAI-Steps": "slides",
        },
    )
