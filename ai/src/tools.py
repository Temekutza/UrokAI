from __future__ import annotations

import re

from reply import _subject
from ollama import ollama_text
from plain import plain_text, plain_lines
from prompt_catalog import prompt as load_prompt
import yandex
from slides import drop_picture_claim, parse_deck
from yandex import complete_model

TOOLS = ("lesson", "test", "worksheet", "presentation")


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


_FILLER_STEM = re.compile(
    r"^(?:подготов|создав?|создай|состав|сдела|сгенерир|нужн|надо|хочу|помог|пожалуйст|урок|тест|контрольн|рабоч|презентац|"
    r"класс|ученик|школьник|какой|какую|какое|любой|любую|любое|любая|нибудь|выбор|выбер|начальн|младш|старш|"
    r"нов(?:ый|ую|ое|ой))"
)
_FILLER_WORD = re.compile(
    r"^(?:мне|нам|для|про|на|по|и|а|с|же|ещё|еще|лист|кл|нужен|нужна|нужно|"
    r"тема|тему|темы|теме|темой|темами|предмет|предмету|предмета|материал|материала|материалы|материалов)$"
)
_FILLER_ORDINAL = re.compile(
    r"^(?:перв|втор|трет|четв[её]рт|пят|шест|седьм|восьм|девят|десят|одиннадцат)(?:ый|ом|ого|ому|ым|ой|ая|ое|ые|ых)$"
)
_GRADE = re.compile(
    r"\d{1,2}\s*-?\s*(?:[а-яё]\s*)?(?:класс|кл(?![а-яё]))|\d{1,2}\s*-?[а-яё](?![а-яё])"
    r"|класс[а-яё]*\s*[:.\-—]?\s*\d{1,2}"
    r"|(?:перв|втор|трет|четв[её]рт|пят|шест|седьм|восьм|девят|десят|одиннадцат)[а-яё]*\s+класс"
    r"|начальн[а-яё]*\s+школ|средн[а-яё]*\s+(?:школ|класс)|старш[а-яё]*\s+(?:школ|класс)|дошкол|студент"
    r"|(?:для\s+)?(?:начальн|младш|старш)[а-яё]*",
    re.IGNORECASE,
)
_CLASS_MARK = re.compile(
    r"класс[а-яё]*\s*[:.\-—]?\s*(\d{1,2})(?!\d)"
    r"|(?<!\d)(\d{1,2})\s*-?\s*[а-яё]?\s*(?:класс|кл(?![а-яё]))",
    re.IGNORECASE,
)
_ORDINAL_GRADE = (
    ("одиннадцат", 11),
    ("десят", 10),
    ("девят", 9),
    ("восьм", 8),
    ("седьм", 7),
    ("шест", 6),
    ("пят", 5),
    ("четв", 4),
    ("трет", 3),
    ("втор", 2),
    ("перв", 1),
)
_OPEN_TOPIC = re.compile(
    r"люб(?:ую|ая|ое|ой)\s+тем|тем[а-яё]*\s+на\s+выбор|сам[а]?\s+выбер|как(?:ую|ой)(?:-|\s)?нибудь\s+тем|по\s+любой\s+теме",
    re.IGNORECASE,
)
_NOUN = {"lesson": "урок", "test": "тест", "worksheet": "рабочий лист", "presentation": "презентацию"}
_MATERIAL = re.compile(r"материал|конспект|презентац|файл|наработк|приложен|в диалоге", re.IGNORECASE)


_INSTRUCTION = re.compile(
    r"класс[а-яё]*,?\s*предмет[а-яё]*\s+и\s+тем[а-яё]*\s+не\s+переспрашивай[а-яё]*",
    re.IGNORECASE,
)


def _has_topic(prompt: str) -> bool:
    text = _INSTRUCTION.sub(" ", prompt)
    if re.search(r"[«\"][^»\"]{2,}[»\"]", text):
        return True
    words = re.findall(r"[а-яёa-z]+", text.lower())
    return any(
        len(word) >= 3 and not _FILLER_STEM.match(word) and not _FILLER_WORD.match(word) and not _FILLER_ORDINAL.match(word)
        for word in words
    )


def _grade_number(prompt: str) -> int | None:
    """Номер класса из «7 класс», «Класс: 7.» или «Класс: седьмой»."""
    match = _CLASS_MARK.search(prompt)
    if match:
        raw = match.group(1) or match.group(2) or ""
        number = int(raw)
        if 1 <= number <= 11:
            return number
    lowered = prompt.lower()
    for stem, number in _ORDINAL_GRADE:
        if re.search(rf"{stem}[а-яё]*\s+класс", lowered):
            return number
        if re.search(rf"класс[а-яё]*\s*[:.\-—]?\s*{stem}", lowered):
            return number
    return None


def _has_grade(prompt: str) -> bool:
    return _grade_number(prompt) is not None or bool(_GRADE.search(prompt))


def missing_details(prompt: str) -> tuple[bool, bool]:
    """Чего не хватает в запросе: (тема, класс). «Любая тема» темой не считается."""
    open_topic = bool(_OPEN_TOPIC.search(prompt)) and not _has_topic(prompt)
    return (open_topic or not _has_topic(prompt), not _has_grade(prompt))


def audience_of(prompt: str) -> str:
    number = _grade_number(prompt)
    if number is not None:
        if number <= 4:
            return "primary"
        if number >= 10:
            return "senior"
        return "middle"
    text = prompt.lower()
    if re.search(r"начальн|младш|дошкол", text):
        return "primary"
    if re.search(r"старш", text):
        return "senior"
    if _GRADE.search(prompt):
        return "middle"
    return ""


def clarification_text(tool: str, prompt: str) -> str | None:
    """Текст уточнения, если нельзя собирать материал. Иначе None.

    Класс и тема обязательны всегда. Тему сервис не выбирает сам.
    Рабочий лист требует материал урока.
    """
    no_topic, no_grade = missing_details(prompt)
    if no_topic or no_grade:
        need = " и ".join(part for part, lacking in (("тему урока", no_topic), ("класс", no_grade)) if lacking)
        extra = ""
        if tool == "worksheet":
            extra = " Рабочий лист собирается только из материалов урока: назовите конспект, презентацию или файл."
        return (
            f"Чтобы подготовить {_NOUN.get(tool, 'материал')}, нужно узнать {need}. "
            "Предмет и тему сервис сам не выбирает."
            f"{extra} Например: «6 класс, биология, клетка»."
        )
    if tool == "worksheet" and not _MATERIAL.search(prompt):
        return (
            "Рабочий лист без материалов урока не собирается. "
            "Укажите конспект, презентацию или файл этого урока."
        )
    return None


def run_tool(
    mode: str,
    tool: str,
    prompt: str,
    context: str | None = None,
    image_base64: str | None = None,
) -> dict[str, object]:
    if tool not in TOOLS:
        raise ValueError("Неизвестный инструмент")
    topic = topic_of(prompt)
    if mode == "yandex":
        job = yandex.cloud_job(prompt, tool, has_image=bool(image_base64))
        if job == "photo-tasks" and image_base64:
            card_tool = tool if tool in ("test", "worksheet") else "test"
            return cloud_task_card(card_tool, prompt, context, topic, image_base64=image_base64)
        if tool in ("test", "worksheet"):
            return cloud_task_card(tool, prompt, context, topic)
        raw = complete_model("qwen3.6-35b-a3b", load_prompt(f"tools.{tool}"), _user(prompt, context), 2500 if tool == "test" else 1500)
        card = _from_model(tool, raw, topic)
        card["provider"] = "yandex"
        card["steps"] = ["qwen3.6-35b"]
    elif mode == "ollama":
        raw = ollama_text(load_prompt(f"tools.{tool}"), _user(prompt, context), 1200 if tool == "test" else 700)
        card = _from_model(tool, raw, topic)
        if tool == "test":
            _ensure_key(card, lambda questions: ollama_text(load_prompt("tools.test-key"), questions, 500))
        card["provider"] = "ollama"
    else:
        card = local_card(tool, topic)
        card["provider"] = "local"
    return card


_QUOTE = re.compile(r"«([^»]{8,180})»")
_TASK_LINE = re.compile(r"^(?:\d+[\).]|[а-г]\))")


def _samples(prompt: str, context: str | None, topic: str) -> list[str]:
    found: list[str] = []
    sources = [prompt]
    if context:
        for line in context.splitlines():
            if line.startswith("Учитель:"):
                sources.append(line.split(":", 1)[-1])
    folded = topic.casefold()
    for source in sources:
        for quote in _QUOTE.findall(source):
            text = " ".join(quote.split())
            if not text or text.casefold() == folded or text in found:
                continue
            found.append(text)
            if len(found) == 3:
                return found
    return found


def _context_tasks(context: str | None) -> list[str]:
    if not context:
        return []
    found: list[str] = []
    for line in context.splitlines():
        text = line.strip()
        if not text or text.startswith("Учитель:"):
            continue
        if text.startswith("Помощник:"):
            text = text.split(":", 1)[-1].strip()
        if "?" in text or _TASK_LINE.match(text):
            found.append(text)
    return found[:20]


def _task_brief(prompt: str, context: str | None, topic: str, extra_issued: list[str] | None = None) -> str:
    number = _grade_number(prompt)
    grade = f"{number} класс" if number else (audience_of(prompt) or "класс не указан")
    skill_match = re.search(r"(?iu)навык[:\s]+([^.\n]{3,80})", prompt)
    skill = skill_match.group(1).strip() if skill_match else topic
    samples = _samples(prompt, context, topic)
    issued = [*_context_tasks(context), *(extra_issued or [])]
    parts = [f"Тема: {topic}", f"Класс: {grade}", f"Навык: {skill}"]
    if samples:
        parts.append("Образцы задач:\n" + "\n".join(f"- {sample}" for sample in samples))
    else:
        parts.append("Образцы задач не переданы.")
    if issued:
        parts.append("Уже выданные задачи, не повторяй:\n" + "\n".join(f"- {item}" for item in issued[:30]))
    parts.append(f"Запрос учителя:\n{' '.join(prompt.split())}")
    if context:
        parts.append(f"Диалог:\n{context}")
    return "\n\n".join(parts)


def _issued_lines(batches: list[dict[str, object]]) -> list[str]:
    lines: list[str] = []
    for batch in batches:
        raw = batch.get("tasks")
        if not isinstance(raw, list):
            continue
        for item in raw:
            if not isinstance(item, dict):
                continue
            condition = " ".join(str(item.get("condition") or "").split())
            if condition:
                lines.append(condition)
    return lines


def _merge_tasks(batches: list[dict[str, object]], topic: str) -> dict[str, object]:
    tasks: list[object] = []
    title = ""
    for batch in batches:
        if not title:
            title = str(batch.get("title") or "")
        raw = batch.get("tasks")
        if not isinstance(raw, list):
            continue
        for item in raw:
            if isinstance(item, dict) and str(item.get("condition") or "").strip():
                tasks.append(item)
    if not tasks:
        raise RuntimeError("Модель не вернула задачи")
    return {"title": title or f"Задачи «{topic}»", "tasks": tasks}


def cloud_task_card(
    tool: str,
    prompt: str,
    context: str | None,
    topic: str,
    image_base64: str | None = None,
) -> dict[str, object]:
    """Qwen, Alice и DeepSeek вместе собирают пачку задач. DeepSeek ещё и проверяет ответы."""
    job = yandex.cloud_job(prompt, tool, has_image=bool(image_base64))
    hard = job == "hard" or yandex.is_hard(prompt)
    drill = job == "drill" or yandex.is_drill(prompt)
    steps: list[str] = []
    batches: list[dict[str, object]] = []
    brief = _task_brief(prompt, context, topic)
    if image_base64 and job == "photo-tasks":
        photo = yandex.vision_json(image_base64, load_prompt("tools.task-from-photo"), brief, 4000)
        batches.append(photo)
        steps.append(f"vision:{yandex.VISION_MODEL}")
    else:
        qwen_brief = brief
        if drill:
            qwen_brief += "\n\nСделай три опорные задачи. Массовый набор соберёт следующий шаг."
        main = yandex.complete_json(yandex.TASK_MODEL, load_prompt("tools.task-json"), qwen_brief, 2500)
        batches.append(main)
        steps.append("qwen3.6-35b")
    issued = _issued_lines(batches)
    if hard:
        hard_body = yandex.complete_json(
            yandex.GRADING_MODEL,
            load_prompt("tools.task-hard"),
            _task_brief(prompt, context, topic, issued),
            4000,
            reasoning="medium",
        )
        batches.append(hard_body)
        steps.append(yandex.GRADING_MODEL)
        issued = _issued_lines(batches)
    drill_brief = _task_brief(prompt, context, topic, issued)
    if drill:
        drill_brief += "\n\nСобери столько простых заданий, сколько просит учитель."
    else:
        drill_brief += "\n\nДобавь четыре простых задания того же шаблона."
    simple = yandex.complete_json(yandex.DRILL_MODEL, load_prompt("tools.task-drill"), drill_brief, 2500)
    batches.append(simple)
    steps.append(yandex.DRILL_MODEL)
    checked = yandex.verify_tasks(_merge_tasks(batches, topic))
    steps.append(f"verify:{yandex.GRADING_MODEL}")
    card = _card_from_tasks(tool, checked, topic)
    card["provider"] = "yandex"
    card["steps"] = steps
    return card


def _card_from_tasks(tool: str, body: dict[str, object], topic: str) -> dict[str, object]:
    raw_tasks = body.get("tasks")
    tasks = [item for item in raw_tasks if isinstance(item, dict)] if isinstance(raw_tasks, list) else []
    if not tasks:
        raise RuntimeError("Модель не вернула задачи")
    title = plain_text(str(body.get("title") or "")) or _title(tool, topic)
    questions: list[str] = []
    keys: list[str] = []
    criteria: list[str] = []
    letters = "абвг"
    number = 0
    for task in tasks:
        condition = plain_text(str(task.get("condition") or ""))
        if not condition:
            continue
        number += 1
        block = [condition]
        options = task.get("options")
        if isinstance(options, list):
            for index, option in enumerate(options[:4]):
                text = plain_text(str(option))
                if not text:
                    continue
                if re.match(r"(?iu)^[а-г]\)", text):
                    block.append(text)
                else:
                    letter = letters[index] if index < len(letters) else str(index + 1)
                    block.append(f"{letter}) {text}")
        solution = plain_text(str(task.get("solution") or ""))
        if solution:
            block.append(f"Решение: {solution}")
        questions.extend(block)
        answer = plain_text(str(task.get("answer") or ""))
        if answer:
            keys.append(f"{number} — {answer}")
        criterion = plain_text(str(task.get("criterion") or ""))
        if criterion:
            criteria.append(f"{number}. {criterion}")
    if not questions:
        raise RuntimeError("Модель не вернула задачи")
    sections: list[dict[str, object]] = [{"title": "Вопросы", "items": questions}]
    if keys:
        sections.append({"title": "Ключ", "items": [f"Ключ: {'; '.join(keys)}"]})
    if criteria:
        sections.append({"title": "Критерий", "items": criteria})
    return _pack(tool, title, sections)


_KEY_START = re.compile(r"^\s*(?:ключ|ответы)\b", re.IGNORECASE)
_KEY_HEAD = re.compile(r"^\s*(?:ключ|ответы)\s*[:.\-—]?\s*", re.IGNORECASE)


def split_key(items: list[str]) -> tuple[list[str], str]:
    """Отделяет вопросы от ключа. Ключ собирается в одну строку «Ключ: 1 — б; 2 — а»."""
    for index, line in enumerate(items):
        if not _KEY_START.match(line):
            continue
        parts = [_KEY_HEAD.sub("", line, count=1).strip(), *[item.strip() for item in items[index + 1 :]]]
        parts = [part.rstrip(";, ") for part in parts if part]
        return items[:index], f"Ключ: {'; '.join(parts)}" if parts else ""
    return items, ""


def _ensure_key(card: dict[str, object], make) -> None:
    sections = card.get("sections")
    if isinstance(sections, list) and any(str(section.get("title")) == "Ключ" for section in sections):
        return
    questions: list[str] = []
    if isinstance(sections, list) and sections:
        questions = [str(item) for item in sections[0].get("items", [])]
    if not questions:
        raise RuntimeError("В тесте нет вопросов")
    answers = _lines(make("\n".join(questions)))
    _questions, key = split_key(answers)
    if not key and answers:
        key = f"Ключ: {'; '.join(answers)}"
    if not key:
        raise RuntimeError("Модель не подготовила ответы к тесту")
    card["sections"] = [*sections, {"title": "Ключ", "items": [plain_text(key)]}]
    items = list(card.get("items", []))
    items.append(plain_text(key))
    card["items"] = items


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
    band = audience_of(topic)
    if "дроб" in lowered and band == "primary":
        sections = [
            {"title": "Цель", "items": ["Ученики делят предмет на равные части и называют половину и четверть."]},
            {"title": "Ход урока", "items": [
                "Разрежьте яблоко пополам и спросите, как называется каждая часть.",
                "Закрасьте половину квадрата и подпишите 1/2.",
                "Сложите две четверти и покажите, что получилась половина.",
            ]},
            {"title": "Практика", "items": ["Ученики рисуют круг, делят его на 4 части и закрашивают одну."]},
        ]
    elif "дроб" in lowered and band == "senior":
        sections = [
            {"title": "Цель", "items": ["Ученики сравнивают дроби через общий знаменатель и объясняют, почему способ верен."]},
            {"title": "Ход урока", "items": [
                "Докажите, что 2/3 < 3/4, не опираясь только на рисунок.",
                "Разберите смешанное число 7/4 и запишите его двумя способами.",
                "Найдите ошибку в чужом приведении к общему знаменателю и исправьте её.",
            ]},
            {"title": "Практика", "items": ["Ученики решают сравнение и письменно обосновывают каждый шаг."]},
        ]
    elif "дроб" in lowered:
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
    elif band == "primary":
        sections = [
            {"title": "Цель", "items": [f"Ученики называют тему «{topic}» своими словами и показывают её на рисунке."]},
            {"title": "Ход урока", "items": [
                f"Покажите тему «{topic}» на одном предмете, который дети видят в классе.",
                "Задайте вопрос, на который можно ответить одним коротким словом.",
                "Повторите ответ хором и попросите одного ученика показать его.",
            ]},
            {"title": "Практика", "items": ["Ученики рисуют ответ и подписывают одно слово."]},
        ]
    elif band == "senior":
        sections = [
            {"title": "Цель", "items": [f"Ученики формулируют тезис по теме «{topic}» и защищают его аргументом."]},
            {"title": "Ход урока", "items": [
                f"Сформулируйте тезис по теме «{topic}» и запишите, из чего он следует.",
                "Разберите контрпример и уточните границу тезиса.",
                "Сравните два объяснения и выберите то, которое можно проверить.",
            ]},
            {"title": "Практика", "items": ["Ученики письменно обосновывают ответ в нескольких шагах."]},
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
    band = audience_of(topic)
    if "дроб" in lowered and band == "primary":
        questions = [
            "Яблоко разрезали пополам. Как называется одна часть?",
            "Закрасьте половину квадрата. Какую дробь вы записали?",
            "Две четверти круга сложили вместе. Какая часть круга получилась?",
        ]
        key = "Ключ: половина, 1/2; 1/2; 1/2."
    elif "дроб" in lowered and band == "senior":
        questions = [
            "Докажите, что 2/3 < 3/4, и запишите общий знаменатель.",
            "Представьте 7/4 смешанным числом и проверьте обратным действием.",
            "Где ошибка: 1/2 + 1/3 = 2/5? Исправьте и объясните.",
        ]
        key = "Ключ: 8/12 < 9/12; 1 целая 3/4; верно 5/6, складывают числители только при общем знаменателе."
    elif "дроб" in lowered:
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
    elif band == "primary":
        questions = [
            f"Назовите тему «{topic}» одним словом, которое вы видите на рисунке.",
            "Покажите ответ на предмете в классе.",
            "Выберите из двух картинок ту, которая подходит к теме.",
        ]
        key = "Ключ: короткое слово по рисунку; показ предмета; верная картинка."
    elif band == "senior":
        questions = [
            f"Сформулируйте тезис по теме «{topic}» и укажите, из чего он следует.",
            "Приведите контрпример и уточните, где тезис перестаёт работать.",
            "Сравните два объяснения и обоснуйте выбор.",
        ]
        key = "Ключ: тезис и основание; граница примера; выбранное объяснение с проверкой."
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
    band = audience_of(topic)
    if "дроб" in lowered and band == "primary":
        tasks = [
            "Нарисуйте яблоко и разделите его пополам.",
            "Закрасьте половину квадрата и подпишите 1/2.",
            "Разделите круг на 4 части и закрасьте одну.",
            "Сложите две четверти и запишите, какая часть получилась.",
        ]
    elif "дроб" in lowered and band == "senior":
        tasks = [
            "Докажите сравнение 2/3 и 3/4 через общий знаменатель.",
            "Запишите 7/4 смешанным числом и выполните проверку.",
            "Исправьте 1/2 + 1/3 = 2/5 и объясните причину ошибки.",
            "Сформулируйте правило сложения дробей так, чтобы его можно было проверить на новом примере.",
        ]
    elif "дроб" in lowered:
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
    elif band == "primary":
        tasks = [
            f"Нарисуйте тему «{topic}» и подпишите одним словом.",
            "Обведите на рисунке то, о чём говорит тема.",
            "Покажите ответ соседу и назовите его вслух.",
            "Выберите из двух рисунков подходящий.",
        ]
    elif band == "senior":
        tasks = [
            f"Запишите тезис по теме «{topic}» и основание, из которого он следует.",
            "Приведите контрпример и укажите границу тезиса.",
            "Сравните два объяснения и выберите проверяемое.",
            "Запишите, какой шаг доказательства остался слабым.",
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
        questions, key = split_key(items)
        if not questions:
            return local_card(tool, topic)
        sections = [{"title": "Вопросы", "items": questions}]
        if key:
            sections.append({"title": "Ключ", "items": [key]})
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
