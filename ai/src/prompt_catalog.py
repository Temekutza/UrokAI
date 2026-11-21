from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "prompts"


class PromptError(RuntimeError):
    pass


@lru_cache(maxsize=1)
def _catalog() -> dict[str, dict[str, object]]:
    path = ROOT / "catalog.json"
    if not path.is_file():
        raise PromptError(f"Каталог промптов не найден: {path}")
    raw = json.loads(path.read_text(encoding="utf-8"))
    items = raw.get("prompts") if isinstance(raw, dict) else None
    if not isinstance(items, list):
        raise PromptError("catalog.json должен содержать список prompts")
    catalog: dict[str, dict[str, object]] = {}
    for item in items:
        if not isinstance(item, dict) or not item.get("id"):
            raise PromptError("Запись каталога без id")
        prompt_id = str(item["id"])
        if prompt_id in catalog:
            raise PromptError(f"Повторный id промпта: {prompt_id}")
        catalog[prompt_id] = item
    return catalog


def _entry(prompt_id: str) -> dict[str, object]:
    catalog = _catalog()
    if prompt_id not in catalog:
        raise PromptError(f"Неизвестный промпт: {prompt_id}")
    return catalog[prompt_id]


@lru_cache(maxsize=None)
def _file_text(relative: str) -> str:
    path = (ROOT / relative).resolve()
    if not path.is_relative_to(ROOT.resolve()):
        raise PromptError(f"Файл промпта вне каталога: {relative}")
    if not path.is_file():
        raise PromptError(f"Файл промпта не найден: {relative}")
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        raise PromptError(f"Пустой промпт: {relative}")
    return text


def prompt_ids() -> list[str]:
    return list(_catalog())


def prompt_version(prompt_id: str) -> str:
    version = _entry(prompt_id).get("version")
    if not isinstance(version, str) or not version.strip():
        raise PromptError(f"У промпта {prompt_id} нет версии")
    return version


def prompt(prompt_id: str, *, subject: str | None = None) -> str:
    entry = _entry(prompt_id)
    relative = entry.get("file")
    if not isinstance(relative, str) or not relative.strip():
        raise PromptError(f"У промпта {prompt_id} нет файла")
    text = _file_text(relative)
    if entry.get("append_style"):
        style_file = _entry("shared.style").get("file")
        if not isinstance(style_file, str) or not style_file.strip():
            raise PromptError("У промпта shared.style нет файла")
        text = f"{text} {_file_text(style_file)}"
    if "{subject}" in text:
        if subject is None:
            raise PromptError(f"Промпт {prompt_id} требует subject")
        text = text.replace("{subject}", subject)
    elif subject is not None:
        raise PromptError(f"Промпт {prompt_id} не принимает subject")
    return text
