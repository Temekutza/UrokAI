from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import Cookie, Header, HTTPException

from features.archive import cabinet_dir

_MAX_AGE = 14 * 24 * 3600


_cached_secret: bytes | None = None


def clear_session_secret() -> None:
    global _cached_secret
    _cached_secret = None


def _secret() -> bytes:
    global _cached_secret
    if _cached_secret is not None:
        return _cached_secret
    configured = os.environ.get("SESSION_SECRET")
    if configured:
        _cached_secret = configured.encode()
        return _cached_secret
    path = cabinet_dir().parent / "session.key"
    if path.exists():
        _cached_secret = path.read_bytes()
        return _cached_secret
    key = secrets.token_hex(32).encode()
    path.write_bytes(key)
    _cached_secret = key
    return key


def issue_token(account: dict[str, str]) -> str:
    payload = {
        "id": account["id"],
        "role": account["role"],
        "name": account["name"],
        "studentId": account.get("studentId", ""),
        "classId": account.get("classId", ""),
        "exp": int(time.time()) + _MAX_AGE,
    }
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
    signature = hmac.new(_secret(), body.encode(), hashlib.sha256).hexdigest()
    return f"{body}.{signature}"


def read_token(token: str) -> dict[str, str] | None:
    body, separator, signature = token.partition(".")
    if not separator or not body or not signature:
        return None
    expected = hmac.new(_secret(), body.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        return None
    try:
        payload = json.loads(base64.urlsafe_b64decode(body.encode()))
    except (ValueError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict) or int(payload.get("exp") or 0) < time.time():
        return None
    role = payload.get("role")
    if role not in {"teacher", "student"} or not payload.get("id"):
        return None
    return {
        "id": str(payload["id"]),
        "role": role,
        "name": str(payload.get("name") or ""),
        "studentId": str(payload.get("studentId") or ""),
        "classId": str(payload.get("classId") or ""),
    }


def require_account(
    authorization: str | None = Header(default=None),
    urokai_session: str | None = Cookie(default=None),
) -> dict[str, str]:
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif urokai_session:
        token = urokai_session
    account = read_token(token) if token else None
    if account is None:
        raise HTTPException(status_code=401, detail="Нужен вход.")
    return account
