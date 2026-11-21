from __future__ import annotations

import json
import os
from pathlib import Path

import httpx


def forward_review(
    submission_id: str,
    uploads: list[tuple[str, Path, str]],
    criteria: list[dict[str, object]],
    assignment: str,
) -> dict[str, object]:
    base = os.environ.get("AI_BASE_URL", "http://127.0.0.1:8100").rstrip("/")
    files = [
        ("file", (name, path.read_bytes(), media_type))
        for name, path, media_type in uploads
    ]
    data = {
        "submission_id": submission_id,
        "assignment": assignment,
        "criteria": json.dumps(criteria, ensure_ascii=False),
    }
    with httpx.Client(timeout=600) as client:
        response = client.post(f"{base}/v1/review", files=files, data=data)
        response.raise_for_status()
        body = response.json()
    if not isinstance(body, dict):
        raise RuntimeError("AI review вернул не JSON-объект")
    return body
