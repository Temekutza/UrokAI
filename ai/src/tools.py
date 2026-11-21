from __future__ import annotations

import re

from reply import _subject
from ollama import ollama_text
from plain import STYLE, plain_text, plain_lines
from slides import drop_picture_claim, parse_deck
from yandex import complete_model

TOOLS = ("lesson", "test", "worksheet", "presentation")

TOOL_INSTRUCTIONS = {
    "lesson": (
        "Собери план урока по-русски. Первая строка — название урока. "
        "Дальше отдельные строки: цель, три шага хода урока и практика. "
        + STYLE
    ),
    "test": (
        "Собери проверочный тест по-русски так, как учитель пишет его от руки. "
        "Первая строка — название. Дальше каждый вопрос с новой строки, пример в той же строке. "
        "Варианты — отдельными строками, и если они есть, то у каждого вопроса все четыре: а), б), в) и г). "
        "Последняя строка начинается со слова «Ключ:». "
        "Если число заданий не задано, сделай четыре. "
        "Образец: «Найдите сумму 1/2 + 1/4.» затем «а) 3/4», «б) 1/2», «в) 5/4», «г) 1/4» и «Ключ: 1 — а, 2 — б». "
        + STYLE
    ),
    "worksheet": (
        "Собери рабочий лист по-русски. Первая строка — название. "
        "Дальше четыре письменных задания обычными предложениями. "
        + STYLE
    ),
    "presentation": (
        "Верни только JSON: "
        '{"title":"название","slides":[{"title":"заголовок","body":"2–4 предложения"}]}. '
        "Слайдов от 4 до 6. В полях JSON только обычные русские предложения. "
        "Картинки, иллюстрации и фото не обещай: программа их не рисует. "
        "Не пиши в названии «с картинками» и не описывай слайд так, будто на нём уже есть изображение. "
        + STYLE
    ),
}

_ASKS_PICTURES = re.compile(
    r"(?iu)картинк|иллюстрац|с\s+изображен\w*|с\s+фотографи\w*|добав\w+\s+(?:картинк\w*|изображен\w*|иллюстрац\w*|фото\w*)"
)
PICTURE_NOTICE = "Нейросеть не генерирует картинки. В презентации только текст."


def topic_of(prompt: str) -> str:
    subject = _subject(prompt).strip()
    lowered = subject.lower()
    for prefix in (
        "подготовь урок",
        "подготовить урок",
        "создай тест",
        "создать тест",
        "подготовь рабочий лист",
        "создай рабочий лист",
        "подготовь презентацию",
        "создай презентацию",
    ):
        if lowered == prefix or lowered.startswith(prefix + " "):
            rest = subject[len(prefix) :].strip(" :—-")
            return drop_picture_claim(rest) or "новая тема"
    return drop_picture_claim(subject) or "новая тема"


def asks_for_pictures(prompt: str) -> bool:
    return bool(_ASKS_PICTURES.search(prompt))


def note_missing_pictures(card: dict[str, object], prompt: str) -> dict[str, object]:
    if card.get("tool") != "presentation" or not asks_for_pictures(prompt):
        return card
    current = str(card.get("notice") or "").strip()
    return {**card, "notice": f"{current} {PICTURE_NOTICE}".strip()}


def run_tool(mode: str, tool: str, prompt: str, context: str | None = None) -> dict[str, object]:
    if tool not in TOOLS:
        raise ValueError("Неизвестный инструмент")
    topic = topic_of(prompt)
    if mode == "yandex":
        raw = complete_model("qwen3.6-35b-a3b", TOOL_INSTRUCTIONS[tool], _user(prompt, context), 1500)
        card = _from_model(tool, raw, topic)
        card["provider"] = "yandex"
        card["steps"] = ["qwen3.6-35b"]
    elif mode == "ollama":
        raw = ollama_text(TOOL_INSTRUCTIONS[tool], _user(prompt, context), 700)
        card = _from_model(tool, raw, topic)
        card["provider"] = "ollama"
    else:
        card = local_card(tool, topic)
        card["provider"] = "local"
    return note_missing_pictures(card, prompt)


def local_card(tool: str, topic: str) -> dict[str, object]:
    if tool == "lesson":
        return _lesson(topic)
    if tool == "test":
        return _test(topic)
    if tool == "worksheet":
        return _worksheet(topic)
    return _presentation(topic)


def _lesson(topic: str) -> dict[str, object]:
    lowered = topic.lower()
    if "дроб" in lowered:
        sections = [
            {"title": "Цель", "items": ["Ученики сравнивают дроби и объясняют ответ рисунком или общим знаменателем."]},
            {"title": "Ход урока", "items": [
                "Покажите дробь 3/8 на прямоугольнике и спросите, какая часть осталась.",
                "Сравните 2/3 и 3/4 вместе с классом.",
                "Разберите, сколько воды останется, если из 3/4 литра выпить 1/4.",
            ]},
            {"title": "Практика", "items": ["Ученики решают свой пример и объясняют каждый шаг."]},
        ]
    elif "климат" in lowered:
        sections = [
            {"title": "Цель", "items": ["Ученики объясняют, почему климат в городах России различается."]},
            {"title": "Ход урока", "items": [
                "Найдите на карте климатические пояса России.",
                "Сравните зиму в Якутске и в Санкт-Петербурге.",
                "Назовите два фактора: широту и близость океана.",
            ]},
            {"title": "Практика", "items": ["Ученики сравнивают два города на одной широте и объясняют различия."]},
        ]
    else:
        sections = [
            {"title": "Цель", "items": [f"Ученики формулируют главную мысль темы «{topic}» и подтверждают её примером."]},
            {"title": "Ход урока", "items": [
                f"Объясните тему «{topic}» одним коротким предложением.",
                "Разберите знакомый пример и свяжите его с новой мыслью.",
                "Задайте вопрос, на который нельзя ответить одним словом.",
            ]},
            {"title": "Практика", "items": ["Ученики объясняют новый пример своими словами."]},
        ]
    return _pack("lesson", _title("lesson", topic), sections)


def _test(topic: str) -> dict[str, object]:
    lowered = topic.lower()
    if "дроб" in lowered:
        questions = [
            "Закрасьте 3/8 прямоугольника. Какая дробь описывает незакрашенную часть?",
            "Сравните 2/3 и 3/4. Объясните ответ.",
            "Из 3/4 литра выпили 1/4 литра. Сколько осталось?",
        ]
        key = "Ключ: 5/8; 3/4 больше 2/3; осталось 1/2 литра."
    elif "климат" in lowered:
        questions = [
            "Какие климатические пояса проходят через Россию?",
            "Почему зимой в Якутске холоднее, чем в Санкт-Петербурге?",
            "Какие данные помогут сравнить июль в двух городах?",
        ]
        key = "Ключ: назовите пояса по карте, широту и океан, средние температуры."
    else:
        questions = [
            f"Сформулируйте главную мысль темы «{topic}» одним предложением.",
            "Приведите пример и объясните, как он связан с этой мыслью.",
            "Разберите новый пример и объясните свой ответ.",
        ]
        key = "Ключ: в ответе есть мысль, пример и объяснение."
    sections = [
        {"title": "Вопросы", "items": questions},
        {"title": "Ключ", "items": [key]},
    ]
    return _pack("test", _title("test", topic), sections)


def _worksheet(topic: str) -> dict[str, object]:
    lowered = topic.lower()
    if "дроб" in lowered:
        tasks = [
            "Разделите прямоугольник на 8 равных частей и закрасьте 3/8.",
            "Сравните 2/3 и 3/4. Запишите общий знаменатель.",
            "Решите: было 3/4 литра, выпили 1/4 литра. Сколько осталось?",
            "Нарисуйте свою дробь и подпишите её.",
        ]
    elif "климат" in lowered:
        tasks = [
            "Подпишите на контурной карте два климатических пояса России.",
            "Запишите, почему зимой в Якутске холоднее, чем у Балтики.",
            "Сравните июль в двух городах: что нужно узнать?",
            "Напишите одно предложение: что сильнее всего меняет климат места.",
        ]
    else:
        tasks = [
            f"Запишите главную мысль темы «{topic}» одним предложением.",
            "Приведите пример из жизни и свяжите его с этой мыслью.",
            "Решите короткое задание по теме и подпишите ответ.",
            "Отметьте, какой вопрос остался непонятным.",
        ]
    sections = [
        {"title": "Задания", "items": tasks},
        {"title": "Рефлексия", "items": ["Запишите, какое задание оказалось самым трудным и что помогло его выполнить."]},
    ]
    return _pack("worksheet", _title("worksheet", topic), sections)


def _presentation(topic: str) -> dict[str, object]:
    lowered = topic.lower()
    if "дроб" in lowered:
        slides = [
            ("Что такое дробь", "Дробь показывает часть целого. У 3/8 число 8 — на сколько равных частей делим, число 3 — сколько частей взяли."),
            ("Рисунок", "Прямоугольник делят на 8 равных частей и закрашивают 3. Незакрашенная часть — 5/8."),
            ("Сравнение", "Чтобы сравнить 2/3 и 3/4, приводят дроби к общему знаменателю."),
            ("Задача", "Было 3/4 литра воды, выпили 1/4 литра. Осталось 1/2 литра."),
        ]
    elif "климат" in lowered:
        slides = [
            ("Климат", "Климат — это обычная погода места за много лет, а не один день."),
            ("Карта России", "Через Россию проходят несколько климатических поясов. На севере солнце греет слабее."),
            ("Два города", "Зимой в Якутске холоднее, чем в Санкт-Петербурге: дальше от океана и сильнее континентальный климат."),
            ("Задание", "Сравните два города на одной широте и назовите, что меняет их климат."),
        ]
    else:
        slides = [
            ("Тема", f"Сегодня разбираем «{topic}»: одну главную мысль и пример, который её подтверждает."),
            ("Главная мысль", f"Сформулируйте тему «{topic}» так, чтобы её можно было объяснить соседу по парте."),
            ("Пример", "Возьмите знакомую ситуацию и покажите, как она связана с этой мыслью."),
            ("Итог", "Ученик называет мысль, приводит пример и объясняет ответ своими словами."),
        ]
    return _pack_slides(_title("presentation", topic), slides)


def _from_model(tool: str, raw: str, topic: str) -> dict[str, object]:
    if tool == "presentation":
        try:
            title, slides = parse_deck(raw)
        except (ValueError, TypeError):
            lines = _lines(raw)
            if len(lines) < 2:
                return _presentation(topic)
            slides = [(line, "") for line in lines[1:]]
            title = lines[0]
        if not slides:
            return _presentation(topic)
        return _pack_slides(title, slides)
    lines = _lines(raw)
    if len(lines) < 2:
        return local_card(tool, topic)
    title = lines[0][:140]
    items = lines[1:]
    if tool == "lesson":
        sections = _spread(["Цель", "Ход урока", "Практика"], items)
    elif tool == "test":
        sections = [
            {"title": "Вопросы", "items": items[:-1] or items},
            {"title": "Ключ", "items": [items[-1] if len(items) > 1 else "Проверьте ответ и коротко объясните его."]},
        ]
    else:
        sections = [
            {"title": "Задания", "items": items},
            {"title": "Рефлексия", "items": ["Отметьте, какое задание оказалось самым трудным."]},
        ]
    return _pack(tool, title, sections)


def _spread(names: list[str], items: list[str]) -> list[dict[str, object]]:
    if len(items) <= len(names):
        return [{"title": name, "items": [items[min(index, len(items) - 1)]]} for index, name in enumerate(names)]
    size = max(1, len(items) // len(names))
    sections: list[dict[str, object]] = []
    for index, name in enumerate(names):
        start = index * size
        chunk = items[start:] if index == len(names) - 1 else items[start : start + size]
        sections.append({"title": name, "items": chunk or [items[-1]]})
    return sections


def _pack(tool: str, title: str, sections: list[dict[str, object]]) -> dict[str, object]:
    items: list[str] = []
    cleaned: list[dict[str, object]] = []
    for section in sections:
        lines = [plain_text(str(line)) for line in section["items"]]
        lines = [line for line in lines if line]
        cleaned.append({"title": plain_text(str(section["title"])) or str(section["title"]), "items": lines})
        for line in lines:
            if line not in items:
                items.append(line)
    return {"tool": tool, "title": plain_text(title)[:180] or title[:180], "items": items[:40], "sections": cleaned, "slides": []}


def _pack_slides(title: str, slides: list[tuple[str, str]]) -> dict[str, object]:
    packed = [
        {"title": (plain_text(heading) or "Слайд")[:140], "body": plain_text(body)[:1200]}
        for heading, body in slides[:8]
    ]
    clean_title = drop_picture_claim(plain_text(title))[:180] or "Презентация"
    items = [f"{slide['title']}. {slide['body']}".strip(" .") if slide["body"] else str(slide["title"]) for slide in packed]
    return {
        "tool": "presentation",
        "title": clean_title,
        "items": items[:12],
        "sections": [],
        "slides": packed,
    }


def _title(tool: str, topic: str) -> str:
    names = {
        "lesson": "План урока",
        "test": "Тест",
        "worksheet": "Рабочий лист",
        "presentation": "Презентация",
    }
    if topic == "новая тема":
        return names[tool]
    return f"{names[tool]} «{topic[:80]}»"


def _user(prompt: str, context: str | None) -> str:
    text = " ".join(prompt.split())
    if context:
        return f"{text}\n\nКонтекст: {context}"
    return text


def _lines(raw: str) -> list[str]:
    return plain_lines(raw)
