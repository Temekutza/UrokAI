from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

_CYR = re.compile(r"[А-Яа-яЁё]")
_WORDS = (
    "класс", "математи", "русск", "литератур", "истори", "обществоз",
    "окружающ", "чтени", "диктант", "начальн", "школ", "язык", "тест",
    "природ", "предложен", "нумерац", "списыван", "финики", "посполит",
    "образован", "кейс", "главн", "член",
)


@dataclass(frozen=True)
class NameDecision:
    original: str
    proposed: str
    hypothesis: str
    confidence: str
    action: str
    reason: str


def _score(text: str) -> int:
    cyr = len(_CYR.findall(text))
    words = sum(4 for word in _WORDS if word in text.casefold())
    controls = sum(1 for char in text if ord(char) < 32 and char not in "\t")
    replacement = text.count("\ufffd")
    return cyr + words - controls * 8 - replacement * 12


def _decode(raw: bytes, encoding: str) -> str | None:
    try:
        return raw.decode(encoding)
    except UnicodeDecodeError:
        return None


def recover_name(raw: bytes, utf8_flag: bool) -> NameDecision:
    naive = raw.decode("utf-8" if utf8_flag else "cp437", errors="replace")
    if utf8_flag:
        text = _decode(raw, "utf-8")
        if text is not None:
            proposed = unicodedata.normalize("NFC", text)
            return NameDecision(naive, proposed, "utf-8", "high", "use_proposed", "В записи установлен флаг UTF-8")
        return NameDecision(naive, naive, "utf-8", "low", "keep_original", "Флаг UTF-8 есть, но байты имени не декодируются")

    decoded: list[tuple[int, str, str]] = []
    for encoding in ("utf-8", "cp866", "cp1251", "koi8-r", "cp437"):
        text = _decode(raw, encoding)
        if text is None:
            continue
        decoded.append((_score(unicodedata.normalize("NFC", text)), encoding, unicodedata.normalize("NFC", text)))
    if not decoded:
        return NameDecision(naive, naive, "unknown", "low", "keep_original", "Имя не декодируется ни в одной из проверенных кодировок")

    unique = {item[2] for item in decoded}
    if len(unique) == 1:
        text = decoded[0][2]
        return NameDecision(naive, text, "ascii", "high", "use_proposed", "Имя совпадает во всех проверенных кодировках")

    decoded.sort(key=lambda item: item[0], reverse=True)
    best_score, best_enc, best = decoded[0]
    second = decoded[1][0] if len(decoded) > 1 else -10_000
    margin = best_score - second
    cyr = len(_CYR.findall(best))
    if cyr >= 2 and margin >= 4 and best_score >= 6:
        return NameDecision(
            naive, best, best_enc, "high", "use_proposed",
            f"Байты имени лучше читаются как {best_enc}; набор флага UTF-8 нет",
        )
    if cyr >= 2 and best_score >= 4:
        return NameDecision(
            naive, best, best_enc, "medium", "review",
            f"Гипотеза {best_enc} правдоподобна, но отрыв от соседней кодировки мал",
        )
    return NameDecision(
        naive, naive, best_enc, "low", "keep_original",
        "Уверенного восстановления нет, для показа оставлено исходное декодирование",
    )


def display_name(decision: NameDecision) -> str:
    if decision.action == "keep_original":
        return decision.original
    return decision.proposed
