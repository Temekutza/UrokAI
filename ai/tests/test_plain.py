from plain import plain_lines, plain_text
from tools import _from_model


def test_school_fraction_stays_readable() -> None:
    assert plain_text("Сравните 2/3 и 3/4.") == "Сравните 2/3 и 3/4."
    assert plain_text(r"$\sqrt{16} \times 2$") == "корень из 16 × 2"


def test_markup_test_reads_like_a_teacher_sheet() -> None:
    raw = """**Проверочный тест по математике для 6 класса на тему: «Сложение и вычитание дробей с разными знаменателями»**
### **Уровень А (базовый) – 4 задания**
Найдите сумму дробей:
$ \\frac{1}{2} + \\frac{1}{4} $.
a) $ \\frac{3}{4} $
b) $ \\frac{2}{6} $
c) $ 1 $
d) $ \\frac{1}{8} $
Выполните вычитание:
$ \\frac{5}{6} - \\frac{1}{3} $.
a) $ \\frac{4}{3} $
b) $ \\frac{1}{2} $
"""
    card = _from_model("test", raw, "дроби")
    items = card["items"]
    blob = "\n".join(str(item) for item in items)
    assert card["title"] == "Проверочный тест по математике для 6 класса на тему: «Сложение и вычитание дробей с разными знаменателями»"
    assert "**" not in str(card["title"])
    for mark in ("**", "$", "\\", "#", "frac"):
        assert mark not in blob
    assert items == [
        "Уровень А (базовый) – 4 задания",
        "Найдите сумму дробей: 1/2 + 1/4.",
        "а) 3/4",
        "б) 2/6",
        "в) 1",
        "г) 1/8",
        "Выполните вычитание: 5/6 - 1/3.",
        "а) 4/3",
        "б) 1/2",
    ]
    assert plain_lines(raw)[1:] == items


def test_plain_lines_are_stable() -> None:
    source = "Найдите сумму дробей:\n$ \\frac{1}{2} + \\frac{1}{4} $.\nа) 3/4"
    once = plain_lines(source)
    assert plain_lines("\n".join(once)) == once
