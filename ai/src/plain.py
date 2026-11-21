from __future__ import annotations

import re

STYLE = (
    "Пиши обычным русским текстом, как учитель записывает задание в тетради. "
    "Дроби пиши через косую черту: 1/2, 3/4. "
    "Варианты ответов начинай с русских букв: а), б), в), г). "
    "Не используй markdown, звёздочки, решётки, доллары, обратный слэш и формулы LaTeX."
)

_FRAC = re.compile(r"\\(?:c|d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}")
_SQRT = re.compile(r"\\sqrt\s*\{([^{}]*)\}")
_COMMAND = re.compile(r"\\[a-zA-Z]+")
_OPTION = re.compile(r"^([a-fA-F])\s*[).]\s*(.*)$")
_CHOICE = re.compile(r"^[а-е]\)")
_TAG = re.compile(r"<[^>\n]+>")
_FENCE = re.compile(r"```[a-zA-Z0-9]*")
_HEADING = re.compile(r"^\s*#{1,6}\s*")
_BULLET = re.compile(r"^\s*[-•]\s+")
_SLASH = re.compile(r"(\d+)\s*/\s*(\d+)")
_SPACES = re.compile(r"[ \t]{2,}")
_BEFORE_PUNCT = re.compile(r"\s+([,.;:!?])")
_OPEN = re.compile(r"\(\s+")
_CLOSE = re.compile(r"\s+\)")
_TIMES = re.compile(r"(?<=\d)\s*\*\s*(?=\d)")

_LETTERS = {"a": "а", "b": "б", "c": "в", "d": "г", "e": "д", "f": "е"}

_SYMBOLS = (
    (r"\times", "×"),
    (r"\cdot", "·"),
    (r"\div", ":"),
    (r"\pm", "±"),
    (r"\leq", "≤"),
    (r"\le", "≤"),
    (r"\geq", "≥"),
    (r"\ge", "≥"),
    (r"\neq", "≠"),
    (r"\ne", "≠"),
    (r"\approx", "≈"),
    (r"\ldots", "…"),
    (r"\dots", "…"),
    (r"\alpha", "альфа"),
    (r"\beta", "бета"),
    (r"\pi", "пи"),
    (r"\infty", "бесконечность"),
    (r"\left", ""),
    (r"\right", ""),
    (r"\quad", " "),
    (r"\qquad", " "),
    (r"\,", " "),
    (r"\;", " "),
    (r"\:", " "),
    (r"\!", ""),
    (r"\%", "%"),
)


def plain_text(value: str) -> str:
    text = value.replace("\u00a0", " ").replace("\u200b", "")
    if "$" in text or "\\" in text:
        text = _math(text)
    text = _TAG.sub("", text)
    text = text.replace("**", "").replace("__", "").replace("`", "")
    text = _TIMES.sub(" × ", text)
    text = text.replace("*", "")
    text = _HEADING.sub("", text)
    text = _BULLET.sub("", text)
    text = _SLASH.sub(r"\1/\2", text)
    text = _SPACES.sub(" ", text)
    text = _BEFORE_PUNCT.sub(r"\1", text)
    text = _OPEN.sub("(", text)
    text = _CLOSE.sub(")", text)
    text = _option(text.strip())
    return text.strip()


def plain_lines(raw: str) -> list[str]:
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = _FENCE.sub("", text)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"</p\s*>", "\n", text, flags=re.IGNORECASE)
    ready: list[str] = []
    for part in text.split("\n"):
        line = plain_text(part)
        if not line:
            continue
        if ready and ready[-1].endswith(":") and len(line) <= 120 and not _CHOICE.match(line):
            ready[-1] = f"{ready[-1]} {line}"
            continue
        ready.append(line)
    return ready


def _math(text: str) -> str:
    text = text.replace("$$", " ").replace("$", " ")
    text = text.replace(r"\(", " ").replace(r"\)", " ").replace(r"\[", " ").replace(r"\]", " ")
    for source, target in sorted(_SYMBOLS, key=lambda item: len(item[0]), reverse=True):
        text = text.replace(source, target)
    for _ in range(8):
        updated = _FRAC.sub(lambda match: f"{_piece(match.group(1))}/{_piece(match.group(2))}", text)
        if updated == text:
            break
        text = updated
    text = _SQRT.sub(lambda match: f"корень из {_piece(match.group(1))}", text)
    text = _COMMAND.sub("", text)
    return text.replace("{", "").replace("}", "").replace("\\", "")


def _piece(value: str) -> str:
    return " ".join(value.replace("\\", "").split())


def _option(line: str) -> str:
    match = _OPTION.match(line)
    if not match:
        return line
    letter = _LETTERS[match.group(1).lower()]
    rest = match.group(2).strip()
    return f"{letter}) {rest}".strip()
