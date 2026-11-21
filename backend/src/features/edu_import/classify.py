from __future__ import annotations

import re
from dataclasses import dataclass

_DATE = re.compile(r"\b\d{1,2}[./]\d{1,2}\b")
_LETTER = re.compile(r"(?<!\d)(\d{1,2})\s*([А-ЕA-E])(?!\d)", re.IGNORECASE)
_CLASS_WORD = re.compile(r"(?<!\d)(\d{1,2})\s*([А-ЕA-E])?\s*класс", re.IGNORECASE)
_RANGE = re.compile(r"(?<!\d)(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*класс", re.IGNORECASE)
_NUMBERED = re.compile(r"^\d+\.(?:pdf|jpe?g|png|gif|webp|tiff?)$", re.IGNORECASE)

_SUBJECTS = (
    ("литературное чтение", "Литературное чтение"),
    ("родной язык", "Родной язык"),
    ("русский язык", "Русский язык"),
    ("окружающий мир", "Окружающий мир"),
    ("обществознание", "Обществознание"),
    ("математи", "Математика"),
    ("литература", "Литература"),
    ("истори", "История"),
    ("географ", "География"),
    ("биологи", "Биология"),
)


@dataclass(frozen=True)
class Classification:
    class_name: str
    grade_number: int | None
    grade_letter: str
    grade_span: str
    class_confidence: str
    class_source: str
    subject: str
    subject_confidence: str
    subject_source: str
    topic: str
    topic_confidence: str
    topic_source: str
    pedagogical_type: str
    ui_type: str
    type_confidence: str
    type_source: str
    use: str
    ambiguous: bool

    def as_dict(self) -> dict[str, object]:
        return {
            "class_name": self.class_name,
            "grade_number": self.grade_number,
            "grade_letter": self.grade_letter,
            "grade_span": self.grade_span,
            "class_confidence": self.class_confidence,
            "class_source": self.class_source,
            "subject": self.subject,
            "subject_confidence": self.subject_confidence,
            "subject_source": self.subject_source,
            "topic": self.topic,
            "topic_confidence": self.topic_confidence,
            "topic_source": self.topic_source,
            "pedagogical_type": self.pedagogical_type,
            "ui_type": self.ui_type,
            "type_confidence": self.type_confidence,
            "type_source": self.type_source,
            "use": self.use,
            "ambiguous": self.ambiguous,
        }


def _letter(value: str) -> str:
    mapping = {"A": "А", "B": "В", "C": "С", "E": "Е"}
    upper = value.upper()
    return mapping.get(upper, upper)


def _grade(text: str) -> tuple[int | None, str, str, str, str]:
    span = _RANGE.search(text)
    if span:
        label = f"{int(span.group(1))}–{int(span.group(2))} классы"
        return None, "", label, "high", "диапазон классов в пути"
    found = _CLASS_WORD.search(text) or _LETTER.search(text)
    if not found:
        return None, "", "", "none", ""
    number = int(found.group(1))
    if not 1 <= number <= 11:
        return None, "", "", "low", "число вне диапазона школьных классов"
    letter = _letter(found.group(2) or "")
    if letter:
        return number, letter, "", "high", "номер и буква класса в имени папки или файла"
    return number, "", "", "medium", "указан номер параллели без буквы класса"


def _hits(segment: str) -> list[str]:
    folded = segment.casefold()
    found = [label for needle, label in _SUBJECTS if needle in folded]
    if "рус яз" in folded and "Русский язык" not in found:
        found.append("Русский язык")
    if "чтение" in folded and not any(label.startswith("Литератур") for label in found):
        found.append("Литературное чтение")
    return found


def _subject(text: str) -> tuple[str, str, str]:
    parts = [part for part in text.split("/") if part]
    for part in reversed(parts):
        found = _hits(part)
        if len(found) == 1:
            return found[0], "high", f"сегмент пути «{part}»"
        if len(found) > 1:
            continue
    return "", "none", ""


def _topic(text: str, subject: str, grade_number: int | None, letter: str) -> tuple[str, str, str]:
    cleaned = text
    cleaned = _RANGE.sub(" ", cleaned)
    cleaned = _CLASS_WORD.sub(" ", cleaned)
    cleaned = _DATE.sub(" ", cleaned)
    cleaned = re.sub(r"\bчтение\b", " ", cleaned, flags=re.IGNORECASE)
    drop = ("начальная школа", "образование", "класс", "тест", "диктант", "списывание")
    for word in drop:
        cleaned = re.sub(re.escape(word), " ", cleaned, flags=re.IGNORECASE)
    if grade_number and letter:
        cleaned = re.sub(rf"\b{grade_number}\s*{letter}\b", " ", cleaned, flags=re.IGNORECASE)
    for needle, _label in _SUBJECTS:
        cleaned = re.sub(rf"\w*{re.escape(needle)}\w*", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"[_\d.+]+", " ", cleaned)
    stop = {"рус", "яз", "мд", "пр", "ср", "ви", "класс", "тест"}
    words = [
        part for part in re.split(r"\s+", cleaned)
        if len(part) >= 4 and part.casefold() not in stop and not (part.isupper() and len(part) <= 4)
    ]
    if not words:
        return "", "none", ""
    topic = " ".join(words[:6]).strip(" -")
    if topic.casefold() == subject.casefold():
        return "", "none", ""
    return topic, "high", "остаток имени папки после класса, предмета и даты"


def _kind(text: str, extension: str, numbered: bool) -> tuple[str, str, str, str, str]:
    folded = text.casefold()
    if "презентац" in folded or extension in {"ppt", "pptx", "odp"}:
        return "presentation", "presentation", "high", "название или формат презентации", ""
    if "диктант" in folded:
        return "dictation", "dictation", "high", "в пути есть «диктант»", "classroom"
    if re.search(r"(^|[\s._-])тест\b", folded) or "тест" in folded:
        return "test", "test", "high", "в пути есть «тест»", "independent"
    if "самостоятельн" in folded or re.search(r"(^|[\s./_-])ср\b", folded):
        return "selfwork", "selfwork", "high", "самостоятельная работа", "independent"
    if "списыван" in folded:
        return "worksheet", "worksheet", "high", "в пути есть «списывание»", "classroom"
    if "провероч" in folded or re.search(r"(^|[\s./_-])пр\b", folded):
        return "test", "test", "medium", "проверочная работа", "classroom"
    if "методич" in folded:
        return "guide", "guide", "high", "методические рекомендации", ""
    if "контрол" in folded:
        return "control", "control", "medium", "контрольная работа", "classroom"
    if numbered and extension in {"pdf", "jpg", "jpeg", "png", "webp", "gif", "tif", "tiff"}:
        return "scan", "scan", "medium", "нумерованные страницы одного каталога", ""
    if extension in {"jpg", "jpeg", "png", "webp", "gif"}:
        return "illustration", "scan", "low", "изображение без явного педагогического типа", ""
    if extension in {"doc", "docx", "odt", "pdf"}:
        return "other", "other", "low", "документ без явного педагогического типа", ""
    return "other", "other", "none", "", ""


def classify_path(path: str, extension: str = "", numbered: bool | None = None) -> Classification:
    name = path.replace("\\", "/")
    base = name.rstrip("/").split("/")[-1]
    ext = extension or (base.rsplit(".", 1)[-1].lower() if "." in base else "")
    is_numbered = _NUMBERED.match(base) if numbered is None else numbered
    number, letter, span, class_confidence, class_source = _grade(name)
    class_name = f"{number}{letter}" if number and letter else ""
    subject, subject_confidence, subject_source = _subject(name)
    folder = name.rsplit("/", 1)[0] if "/" in name else name
    topic, topic_confidence, topic_source = _topic(folder, subject, number, letter)
    pedagogical, ui_type, type_confidence, type_source, use = _kind(name, ext, bool(is_numbered))
    ambiguous = (
        class_confidence in {"low", "medium"}
        or subject_confidence in {"low", "medium", "none"}
        or type_confidence in {"low", "none"}
    )
    return Classification(
        class_name=class_name,
        grade_number=number,
        grade_letter=letter,
        grade_span=span,
        class_confidence=class_confidence,
        class_source=class_source,
        subject=subject,
        subject_confidence=subject_confidence,
        subject_source=subject_source,
        topic=topic,
        topic_confidence=topic_confidence,
        topic_source=topic_source,
        pedagogical_type=pedagogical,
        ui_type=ui_type,
        type_confidence=type_confidence,
        type_source=type_source,
        use=use,
        ambiguous=ambiguous,
    )
