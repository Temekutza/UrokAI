from typing import Literal
from urllib.parse import unquote

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from features.archive import archive_files, archive_note
from features.documents import forward_compose, forward_document
from features.session import require_account

router = APIRouter()
MAX_BYTES = 20 * 1024 * 1024


async def _uploads(files: list[UploadFile]) -> list[tuple[str, bytes, str | None]]:
    if len(files) > 8:
        raise HTTPException(status_code=415, detail="Можно прикрепить не больше 8 файлов")
    uploads: list[tuple[str, bytes, str | None]] = []
    for upload in files:
        content = await upload.read()
        if len(content) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Файл больше 20 МБ")
        uploads.append((upload.filename or "document", content, upload.content_type))
    return uploads


def _ai_error(error: httpx.HTTPStatusError) -> HTTPException:
    detail = "AI недоступен"
    status = 502
    try:
        payload = error.response.json()
        detail = str(payload.get("detail") or detail)
        if error.response.status_code in {413, 415, 422}:
            status = error.response.status_code
    except Exception:
        pass
    return HTTPException(status_code=status, detail=detail)


@router.post("/documents")
async def documents(
    file: list[UploadFile] = File(...),
    prompt: str = Form(""),
    provider: Literal["ollama", "yandex", "local"] | None = Form(None),
    criterion: str = Form(""),
    account: dict[str, str] = Depends(require_account),
) -> dict[str, object]:
    uploads = await _uploads(file)
    archive_files(uploads, "source", account["id"])
    try:
        answer = forward_document(uploads, prompt, provider, criterion)
    except httpx.HTTPStatusError as error:
        raise _ai_error(error) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="AI недоступен") from error
    archive_note("document", prompt or uploads[0][0], str(answer.get("title") or ""), provider)
    return answer


@router.post("/compose")
async def compose(
    prompt: str = Form(...),
    provider: Literal["ollama", "yandex", "local"] | None = Form(None),
    slides: str = Form(""),
    draw: str = Form(""),
    file: list[UploadFile] = File(default=[]),
    account: dict[str, str] = Depends(require_account),
) -> Response:
    uploads = await _uploads(file)
    if uploads:
        archive_files(uploads, "source", account["id"])
    if not uploads and not slides.strip():
        raise HTTPException(status_code=415, detail="Прикрепите файл")
    asked = draw.strip().lower() in {"1", "true", "yes", "on"}
    try:
        content, disposition = forward_compose(uploads, prompt, provider, slides.strip() or None, draw=asked)
    except httpx.HTTPStatusError as error:
        raise _ai_error(error) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="AI недоступен") from error
    name = "urokai.pptx"
    if "filename*=" in disposition:
        encoded = disposition.split("filename*=UTF-8''", 1)[-1].split(";", 1)[0]
        name = unquote(encoded) or name
    archive_files(
        [(name, content, "application/vnd.openxmlformats-officedocument.presentationml.presentation")],
        "presentation",
        account["id"],
    )
    archive_note("presentation", prompt, name, provider)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": disposition},
    )
