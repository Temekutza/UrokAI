from __future__ import annotations

import os

import httpx


def _files(uploads: list[tuple[str, bytes, str | None]]) -> list[tuple[str, tuple[str, bytes, str]]]:
    return [
        ("file", (name, content, content_type or "application/octet-stream"))
        for name, content, content_type in uploads
    ]


def forward_document(
    uploads: list[tuple[str, bytes, str | None]],
    prompt: str,
    provider: str | None,
    criterion: str,
) -> dict[str, object]:
    base = os.environ.get("AI_BASE_URL", "http://127.0.0.1:8100").rstrip("/")
    data = {"prompt": prompt, "criterion": criterion}
    if provider:
        data["provider"] = provider
    with httpx.Client(timeout=300) as client:
        response = client.post(f"{base}/v1/documents", files=_files(uploads), data=data)
        response.raise_for_status()
        return response.json()


def forward_compose(
    uploads: list[tuple[str, bytes, str | None]],
    prompt: str,
    provider: str | None,
    slides: str | None = None,
    draw: bool = False,
) -> tuple[bytes, str]:
    base = os.environ.get("AI_BASE_URL", "http://127.0.0.1:8100").rstrip("/")
    data = {"prompt": prompt}
    if provider:
        data["provider"] = provider
    if slides:
        data["slides"] = slides
    if draw:
        data["draw"] = "1"
    files = _files(uploads) if uploads else None
    with httpx.Client(timeout=600) as client:
        response = client.post(f"{base}/v1/compose", files=files, data=data)
        response.raise_for_status()
        disposition = response.headers.get("content-disposition", "attachment; filename=urokai.pptx")
        return response.content, disposition
