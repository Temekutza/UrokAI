from __future__ import annotations

from features.edu_import.limits import PILOT_MAX_FILES, PILOT_MAX_SINGLE, PILOT_MAX_UNCOMPRESSED

# Пути проверены по реальному каталогу. Это не первые файлы архива, а разные классы, предметы и форматы.
RULES: list[dict[str, object]] = [
    {"id": "case", "title": "Кейс", "paths": ["Образование/Кейс.pdf"], "reason": "PDF с обычным текстом и корректным именем UTF-8"},
    {"id": "phoenicia", "title": "Финикия", "paths": [
        "история и обществознание/5А класс Финикия 08.10/1.pdf",
        "история и обществознание/5А класс Финикия 08.10/2.pdf",
    ], "reason": "Связанный комплект сканов одного задания, класс 5А"},
    {"id": "speech", "title": "Речь Посполитая", "paths": [
        "история и обществознание/7Г тест Речь посполитая ВИ/1.pdf",
    ], "reason": "Скан теста, класс 7Г"},
    {"id": "society", "title": "Обществознание: тест", "paths": [
        "история и обществознание/9А обществознание тест + письм вопрос/1.pdf",
    ], "reason": "Предмет указан в папке, класс 9А"},
    {"id": "history-6", "title": "История, 6Б", "paths": ["история и обществознание/6Б история 08.10/1.pdf"], "reason": "История, класс 6Б"},
    {"id": "history-9", "title": "История, 9А", "paths": ["история и обществознание/9А история/1.pdf"], "reason": "История, класс 9А"},
    {"id": "russian-photos", "title": "Русский язык — фотографии", "paths": [
        "русский язык и литература/4Г русский язык 06.10/1.jpg",
        "русский язык и литература/4Г русский язык 06.10/10.jpg",
        "русский язык и литература/4Г русский язык 06.10/10..jpg",
    ], "reason": "Серия фотографий и пара похожих имён с разным CRC"},
    {"id": "literature-5", "title": "Литература, 5В", "paths": ["русский язык и литература/5В литература 09.10/1.pdf"], "reason": "Литература, класс 5В"},
    {"id": "native-5", "title": "Родной язык, 5В", "paths": ["русский язык и литература/5В родной язык 07.10/2.pdf"], "reason": "Родной язык, класс 5В"},
    {"id": "literature-8", "title": "Литература, 8В", "folder": "русский язык и литература/8В Литература 07.10", "limit": 1, "reason": "Один файл из подборки 8В"},
    {"id": "math-expr", "title": "Числовые выражения", "paths": [
        "начальная школа 1/Математика 2 Б. Числовые выражения/СР + и - в 100.docx",
    ], "folder_images": "начальная школа 1/Математика 2 Б. Числовые выражения", "image_limit": 2,
     "reason": "DOCX и две иллюстрации одной папки, математика, 2Б"},
    {"id": "sentences", "title": "Деформированные предложения", "paths": [
        "начальная школа 1/Русский язык 2 Б/Деформированные предложения. Точки.docx",
    ], "reason": "DOCX по русскому языку, 2Б"},
    {"id": "vocab", "title": "Словарный диктант", "paths": ["начальная школа 1/Русский язык 4 А/Словарный диктант.docx"], "reason": "Диктант, русский язык, 4А"},
    {"id": "math-dict", "title": "Нумерация многозначных чисел", "paths": [
        "начальная школа 1/Математический диктант 4 А/МД. Нумерация многозначных  чисел.docx",
    ], "reason": "Математический диктант, 4А"},
    {"id": "weather", "title": "Явления природы", "paths": [
        "начальная школа 1/Окружающий мир 2 Б/ПР Явления природы. Температура и термометр. Что такое погода.docx",
    ], "reason": "Окружающий мир, 2Б, DOCX"},
    {"id": "dictation-doc", "title": "Диктант", "paths": ["начальная школа 2/ДИКТАНТ ПО РУС ЯЗ 2А/Диктант.doc"], "reason": "Старый DOC без конвертации, 2А"},
    {"id": "nature-doc", "title": "Природа и рукотворный мир", "paths": [
        "начальная школа 2/окружающий мир 2А/Тест. Природа и рукотворный мир.doc",
    ], "reason": "Старый DOC, окружающий мир, 2А"},
    {"id": "math-2a", "title": "Математика, 2А", "folder": "начальная школа 2/математика 2А", "limit": 2, "reason": "Два изображения из вложенного архива начальной школы"},
    {"id": "world-4", "title": "Окружающий мир, 4А", "folder": "начальная школа 1/Окружающий мир 4 А", "limit": 1, "reason": "Изображение, окружающий мир, 4А"},
    {"id": "reading-2", "title": "Чтение, 2А", "folder": "начальная школа 2/чтение 2А/", "limit": 1, "reason": "Изображение по чтению, 2А"},
]


def _usable(row: dict[str, object]) -> bool:
    return not row["is_dir"] and bool(row["complete"]) and not row["problem"] and row["processing_status"] == "pending"


def _by_path(rows: list[dict[str, object]]) -> dict[str, dict[str, object]]:
    found: dict[str, dict[str, object]] = {}
    for row in rows:
        path = str(row["proposed_normalized_path"])
        if path and _usable(row):
            found[path] = row
    return found


def _images(folder: str, index: dict[str, dict[str, object]], limit: int) -> list[dict[str, object]]:
    prefix = folder.rstrip("/") + "/"
    chosen = [
        row for path, row in sorted(index.items())
        if path.startswith(prefix) and str(row["extension"]) in {"jpg", "jpeg", "png", "webp"}
    ]
    return chosen[:limit]


def select_pilot(rows: list[dict[str, object]]) -> list[dict[str, object]]:
    index = _by_path(rows)
    groups: list[dict[str, object]] = []
    used: set[str] = set()
    total_files = 0
    total_bytes = 0
    missing: list[str] = []
    for rule in RULES:
        picked: list[dict[str, object]] = []
        for path in rule.get("paths", []):
            row = index.get(str(path))
            if row is None:
                collapsed = " ".join(str(path).split())
                row = next((item for key, item in index.items() if " ".join(key.split()) == collapsed), None)
            if row is None:
                missing.append(str(path))
                continue
            if row["entry_id"] in used:
                continue
            if int(row["uncompressed_size"]) > PILOT_MAX_SINGLE:
                missing.append(str(path) + " (слишком большой)")
                continue
            picked.append(row)
        folder = rule.get("folder")
        if folder:
            picked.extend(
                row for row in _images(str(folder), index, int(rule.get("limit", 1)))
                if row["entry_id"] not in used and row not in picked
            )
            if not any(str(row["proposed_normalized_path"]).startswith(str(folder).rstrip("/")) for row in picked):
                prefix = str(folder).rstrip("/") + "/"
                extra = [
                    row for path, row in sorted(index.items())
                    if path.startswith(prefix) and row["entry_id"] not in used and int(row["uncompressed_size"]) <= PILOT_MAX_SINGLE
                ]
                picked.extend(extra[: int(rule.get("limit", 1))])
        if rule.get("folder_images"):
            picked.extend(
                row for row in _images(str(rule["folder_images"]), index, int(rule.get("image_limit", 0)))
                if row["entry_id"] not in used and row not in picked
            )
        if not picked:
            continue
        room = PILOT_MAX_FILES - total_files
        accepted: list[dict[str, object]] = []
        for row in picked:
            size = int(row["uncompressed_size"])
            if len(accepted) >= room or total_bytes + size > PILOT_MAX_UNCOMPRESSED:
                break
            accepted.append(row)
            total_bytes += size
        if not accepted:
            continue
        total_files += len(accepted)
        for row in accepted:
            used.add(str(row["entry_id"]))
        groups.append({
            "id": rule["id"],
            "title": rule["title"],
            "reason": rule["reason"],
            "files": accepted,
        })
        if total_files >= PILOT_MAX_FILES:
            break
    return [{"groups": groups, "missing": missing, "files": total_files, "uncompressed_bytes": total_bytes}][0]
