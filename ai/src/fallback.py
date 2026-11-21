from __future__ import annotations

import json

import httpx

ModelFailure = (
    RuntimeError,
    httpx.HTTPError,
    TimeoutError,
    OSError,
    KeyError,
    TypeError,
    json.JSONDecodeError,
)


def chain(preferred: str) -> list[str]:
    if preferred == "yandex":
        return ["yandex", "ollama", "local"]
    if preferred == "ollama":
        return ["ollama", "yandex", "local"]
    return ["local"]


def switch_note(preferred: str, used: str) -> str:
    if used == preferred:
        return ""
    if used == "local":
        return "Обе модели не ответили. Ниже черновик по вашему запросу."
    if preferred == "ollama":
        return "Локальная модель не ответила, переключились на облачную."
    return "Облачная модель не ответила, переключились на локальную."


def usable(result: dict[str, object]) -> bool:
    for key in ("items", "text", "slides", "sections"):
        value = result.get(key)
        if isinstance(value, str) and value.strip():
            return True
        if isinstance(value, list) and any(str(item).strip() for item in value):
            return True
    return False


def attempt(preferred: str, call) -> dict[str, object]:
    last: Exception | None = None
    for mode in chain(preferred):
        try:
            result = call(mode)
        except ModelFailure as error:
            last = error
            continue
        if not isinstance(result, dict) or not usable(result):
            last = RuntimeError("пустой ответ")
            continue
        used = str(result.get("provider") or mode)
        notice = switch_note(preferred, used)
        if notice:
            held = str(result.get("notice") or "").strip()
            result = {**result, "notice": f"{notice} {held}".strip(), "fallbackFrom": preferred}
        return result
    if last:
        raise RuntimeError(str(last)) from last
    raise RuntimeError("Модель не ответила")
