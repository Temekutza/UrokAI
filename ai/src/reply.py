from __future__ import annotations


def _questions(subject: str) -> list[str]:
    lowered = subject.lower()
    if "климат россии" in lowered:
        return [
            "Какие климатические пояса проходят через Россию? Покажите их на карте.",
            "Почему зимой в Якутске холоднее, чем в Санкт-Петербурге? Назовите два фактора.",
            "Сравните средние температуры июля в двух городах. Какие данные помогут объяснить разницу?",
        ]
    if "дроб" in lowered:
        return [
            "Разделите прямоугольник на восемь равных частей и закрасьте 3/8. Какая дробь описывает незакрашенную часть?",
            "Сравните 2/3 и 3/4. Объясните ответ с помощью рисунка или общего знаменателя.",
            "У Лены было 3/4 литра воды. Она выпила 1/4 литра. Сколько воды осталось?",
        ]
    return [
        f"Предложите ученикам сформулировать главную мысль темы «{subject}» в одном предложении.",
        "Попросите привести пример и объяснить, как он связан с этой мыслью.",
        "Завершите короткой проверкой: предложите новый пример и попросите ученика объяснить свой ответ.",
    ]


def _explanation(subject: str) -> list[str]:
    lowered = subject.lower()
    if "климат россии" in lowered:
        return [
            "Климат — это обычная погода в месте, которую наблюдают много лет.",
            "На севере России солнце греет слабее, поэтому там холоднее. Океан, горы и ветры тоже меняют климат.",
            "Представьте два города: один возле океана, другой в глубине страны. Океан нагревается и остывает медленно, поэтому зимой у берега обычно теплее.",
        ]
    if "дроб" in lowered:
        return [
            "Дробь показывает часть целого. У дроби 3/8 число 8 показывает, на сколько равных частей поделено целое, а число 3 показывает, сколько частей взяли.",
            "Представьте пиццу, разделённую на 8 равных кусков. Если съесть 3, останется 5/8 пиццы.",
        ]
    return [
        f"Сначала сформулируйте основную идею темы «{subject}» одним коротким предложением.",
        "Свяжите идею с предметом или ситуацией, которую ученики уже знают.",
        "Покажите решение на одном простом примере и предложите объяснить его своими словами.",
    ]


def _subject(prompt: str) -> str:
    text = " ".join(prompt.split())
    for left, right in (("«", "»"), ("“", "”"), ('"', '"')):
        start = text.find(left)
        end = text.find(right, start + 1) if start >= 0 else -1
        if start >= 0 and end > start:
            return text[start + 1 : end].rstrip(".!?…")
    lowered = text.lower()
    for marker in ("по теме", "на тему", "по материалу"):
        index = lowered.find(marker)
        if index >= 0:
            return text[index + len(marker) :].strip().rstrip(".!?…")
    return text.rstrip(".!?…")


def _requested_tool(lowered: str) -> str | None:
    if "рабоч" in lowered and "лист" in lowered:
        return "worksheet"
    if "презентац" in lowered:
        return "presentation"
    if "урок" in lowered and "вопрос" not in lowered:
        return "lesson"
    if "тест" in lowered and "вопрос" not in lowered:
        return "test"
    return None


def local_assist(prompt: str, context: str | None = None) -> dict[str, object]:
    text = " ".join(prompt.split())
    subject = _subject(text)
    if context:
        subject = f"{subject}. Контекст: {context}".strip()
    lowered = text.lower()
    making = any(word in lowered for word in ("подготов", "создай", "составь", "сделай"))
    if not any(word in lowered for word in ("оцен", "провер")) or making:
        tool = _requested_tool(lowered)
        if tool:
            from tools import local_card, note_missing_pictures, topic_of

            card = note_missing_pictures(local_card(tool, topic_of(text)), text)
            card["provider"] = "local"
            if context and context.strip():
                items = list(card["items"])
                items.append(f"Учтён приложенный текст: {context.strip()[:180]}")
                card["items"] = items
            return card
    if "упрощённое объяснение" in lowered or "упрощенное объяснение" in lowered:
        title = "Простое объяснение"
        items = _explanation(subject)
    else:
        asked = "?" in text or lowered.startswith(("почему", "как ", "что ", "зачем", "когда", "где ", "сколько"))
        items = _explanation(subject) if asked else _questions(subject)
        if asked:
            title = "Ответ"
            items = [*items, "Если нужно, сразу соберу по этому урок, тест или рабочий лист."]
        elif "подготовь тест" in lowered or lowered.startswith("тест"):
            title = "Тест с открытыми вопросами"
            items = [*items, "Проверьте каждый ответ и кратко обоснуйте его."]
        elif "рабочий лист" in lowered:
            title = "Рабочий лист"
            items = [*items, "Запишите, что помогло выполнить задания и какой вопрос остался."]
        elif "оцен" in lowered or "провер" in lowered:
            title = "Черновик проверки"
            items = [
                "Отметьте, что в работе совпало с условием.",
                "Назовите одну ошибку и короткий шаг, как её исправить.",
                "Предложите оценку и одну фразу ученику.",
            ]
        else:
            title = "Вопросы для урока"
    return {"title": title, "items": items, "provider": "local"}
