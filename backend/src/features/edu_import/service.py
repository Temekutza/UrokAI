from __future__ import annotations

import csv
import hashlib
import json
import os
import shutil
import tempfile
import traceback
import zipfile
from pathlib import Path

from features.edu_import.catalog import build_inventory
from features.edu_import.classify import classify_path
from features.edu_import.content import docx_text, image_info, legacy_office, mime_for, pdf_info
from features.edu_import.limits import PILOT_MAX_PDF_PAGES, PILOT_MAX_SINGLE
from features.edu_import.sample import select_pilot
from features.edu_import.store import content_hash, file_hash, list_materials, rollback_batch, upsert_material
from features.edu_import.zipwalk import LocalEntry, hash_member, read_member

REPO = Path(__file__).resolve().parents[4]
ARCHIVE = REPO / "docs" / "data" / "Образование.zip"
CACHE = REPO / "backend" / "Образование"
REPORTS = REPO / "docs" / "import"
STATE = REPO / "backend" / "data" / "library"
BATCH = "pilot-1"


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _journal(event: dict[str, object]) -> None:
    STATE.mkdir(parents=True, exist_ok=True)
    with (STATE / "journal.jsonl").open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(event, ensure_ascii=False) + "\n")


def inventory(force: bool = False) -> dict[str, object]:
    target = REPORTS / "archive_inventory.json"
    if target.is_file() and not force:
        return json.loads(target.read_text(encoding="utf-8"))
    if not ARCHIVE.is_file():
        raise FileNotFoundError(ARCHIVE)
    payload = build_inventory(ARCHIVE, CACHE)
    _write(target, json.dumps(payload, ensure_ascii=False, indent=2))
    return payload


def write_encoding_report(payload: dict[str, object]) -> int:
    rows = []
    for entry in payload["entries"]:
        original = str(entry["original_archive_path"])
        proposed = str(entry["proposed_name"])
        if original == proposed and entry["encoding_status"] == "high" and entry["encoding_hypothesis"] in {"utf-8", "ascii"}:
            continue
        rows.append(entry)
    path = REPORTS / "encoding_report.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["Original path", "Proposed name", "Encoding hypothesis", "Confidence", "Action", "Reason"])
        for entry in rows:
            writer.writerow([
                entry["original_archive_path"], entry["proposed_name"], entry["encoding_hypothesis"],
                entry["encoding_status"], entry["encoding_action"], entry["encoding_reason"],
            ])
    return len(rows)


def write_classification_report(payload: dict[str, object]) -> tuple[int, int]:
    path = REPORTS / "classification_report.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    ambiguous = 0
    written = 0
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "path", "class_name", "class_confidence", "subject", "subject_confidence", "topic",
            "topic_confidence", "pedagogical_type", "ui_type", "type_confidence", "ambiguous", "evidence",
        ])
        for entry in payload["entries"]:
            if entry["is_dir"] or entry["problem"] in {"apple-metadata"}:
                continue
            classified = classify_path(str(entry["proposed_normalized_path"] or entry["proposed_name"]), str(entry["extension"]))
            if classified.ambiguous:
                ambiguous += 1
            writer.writerow([
                entry["proposed_normalized_path"] or entry["original_archive_path"],
                classified.class_name, classified.class_confidence, classified.subject, classified.subject_confidence,
                classified.topic, classified.topic_confidence, classified.pedagogical_type, classified.ui_type,
                classified.type_confidence, "yes" if classified.ambiguous else "no",
                " | ".join(part for part in (classified.class_source, classified.subject_source, classified.type_source) if part),
            ])
            written += 1
    return written, ambiguous


def _load_bytes(entry: dict[str, object]) -> bytes:
    if entry.get("zip_member"):
        with zipfile.ZipFile(str(entry["cache_path"])) as archive:
            return archive.read(str(entry["zip_member"]))
    local = LocalEntry(
        name_bytes=b"",
        method=int(entry["method"]),
        flag=int(entry["flag"]),
        crc=int(entry["archive_crc"]),
        compressed_size=int(entry["compressed_size"]),
        uncompressed_size=int(entry["uncompressed_size"]),
        header_offset=int(entry["header_offset"]),
        data_offset=int(entry["data_offset"]),
        complete=True,
    )
    return read_member(ARCHIVE, local, PILOT_MAX_SINGLE)


def _inspect(name: str, data: bytes, budget: list[int]) -> dict[str, object]:
    extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    result: dict[str, object] = {"text": "", "status": "none", "width": None, "height": None, "pages": None}
    if extension == "pdf":
        STATE.mkdir(parents=True, exist_ok=True)
        handle, temporary = tempfile.mkstemp(suffix=".pdf", dir=STATE)
        os.write(handle, data)
        os.close(handle)
        try:
            probed = pdf_info(Path(temporary), budget)
        finally:
            Path(temporary).unlink(missing_ok=True)
        result.update(text=probed.get("text") or "", status=probed.get("status") or "failed", pages=probed.get("pages"))
    elif extension == "docx":
        probed = docx_text(data)
        result.update(text=probed.get("text") or "", status=probed.get("status") or "failed")
    elif extension in {"doc", "ppt", "xls"}:
        probed = legacy_office(data)
        result.update(status=probed.get("status") or "deferred")
    elif extension in {"jpg", "jpeg", "png", "webp", "gif"}:
        probed = image_info(data)
        result.update(width=probed.get("width"), height=probed.get("height"), status="none")
    return result


def _roles(files: list[dict[str, object]]) -> dict[str, str]:
    documents = [item for item in files if item["extension"] in {"pdf", "doc", "docx", "ppt", "pptx"}]
    images = [item for item in files if item["extension"] in {"jpg", "jpeg", "png", "webp", "gif"}]
    roles: dict[str, str] = {}
    if documents and images:
        roles[str(documents[0]["entry_id"])] = "primary_document"
        for item in documents[1:]:
            roles[str(item["entry_id"])] = "attachment"
        for item in images:
            roles[str(item["entry_id"])] = "illustration"
        return roles
    roles[str(files[0]["entry_id"])] = "primary_document"
    for item in files[1:]:
        roles[str(item["entry_id"])] = "scan_page" if item["extension"] in {"pdf", "jpg", "jpeg", "png"} else "attachment"
    return roles


def _format(extension: str) -> str:
    if extension == "pdf":
        return "pdf"
    if extension in {"jpg", "jpeg", "png", "webp", "gif"}:
        return "image"
    if extension in {"xls", "xlsx", "ods", "csv"}:
        return "spreadsheet"
    if extension in {"ppt", "pptx", "odp"}:
        return "presentation"
    return "document"


def pilot(*, dry_run: bool = False, force_inventory: bool = False) -> dict[str, object]:
    payload = inventory(force=force_inventory)
    encoding_rows = write_encoding_report(payload)
    classified, ambiguous = write_classification_report(payload)
    selection = select_pilot(list(payload["entries"]))
    free = shutil.disk_usage(REPO).free
    if free < int(selection["uncompressed_bytes"]) + 64 * 1024 * 1024:
        raise RuntimeError("Недостаточно свободного места для пилотной распаковки")
    manifest_groups = []
    imported = skipped = failed = 0
    budget = [0, PILOT_MAX_PDF_PAGES]
    for group in selection["groups"]:
        files = list(group["files"])
        roles = _roles(files)
        file_rows = []
        if dry_run:
            for item in files:
                file_rows.append({
                    "entry_id": item["entry_id"], "path": item["proposed_normalized_path"],
                    "role": roles[str(item["entry_id"])], "bytes": item["uncompressed_size"], "status": "selected",
                })
            manifest_groups.append({**{key: group[key] for key in ("id", "title", "reason")}, "files": file_rows, "status": "selected"})
            continue
        _journal({"material": group["id"], "status": "processing"})
        try:
            assets = []
            texts: list[str] = []
            statuses: list[str] = []
            for item in files:
                data = _load_bytes(item)
                digest = content_hash(data)
                probed = _inspect(str(item["normalized_filename"]), data, budget)
                if probed.get("text"):
                    texts.append(str(probed["text"]))
                statuses.append(str(probed["status"]))
                assets.append({
                    "entry_id": item["entry_id"],
                    "role": roles[str(item["entry_id"])],
                    "original_name": item["normalized_filename"],
                    "archive_path": item["proposed_normalized_path"],
                    "content": data,
                    "sha256": digest,
                    "media_type": mime_for(str(item["extension"])),
                    "width": probed.get("width"),
                    "height": probed.get("height"),
                    "page_count": probed.get("pages"),
                })
                file_rows.append({
                    "entry_id": item["entry_id"], "path": item["proposed_normalized_path"],
                    "role": roles[str(item["entry_id"])], "bytes": len(data), "sha256": digest, "status": "read",
                    "text_status": probed["status"],
                })
            primary = next(item for item in files if roles[str(item["entry_id"])] == "primary_document")
            classified_item = classify_path(str(primary["proposed_normalized_path"]), str(primary["extension"]))
            if any(status == "extracted" for status in statuses):
                text_status = "extracted"
            elif any(status == "scanned" for status in statuses):
                text_status = "scanned"
            elif any(status == "deferred" for status in statuses):
                text_status = "deferred"
            else:
                text_status = "none"
            source_text = "\n\n".join(texts)[:8000]
            description = source_text[:240] if source_text else {
                "scanned": "Скан без распознанного текста.",
                "deferred": "Файл сохранён. Текст старого формата не извлекался.",
                "none": "Файл сохранён без текстового слоя.",
            }.get(text_status, "Файл сохранён.")
            key = "lib-" + hashlib.sha256("|".join(sorted(str(item["entry_id"]) for item in files)).encode()).hexdigest()[:16]
            outcome = upsert_material({
                "material_key": key,
                "batch_id": BATCH,
                "title": group["title"],
                "description": description,
                "class_name": classified_item.class_name,
                "subject": classified_item.subject,
                "topic": classified_item.topic,
                "material_type": classified_item.ui_type,
                "pedagogical_type": classified_item.pedagogical_type,
                "format": _format(str(primary["extension"])),
                "use": classified_item.use,
                "source_text": source_text,
                "text_status": text_status,
                "confidence_json": json.dumps(classified_item.as_dict(), ensure_ascii=False),
                "source_archive": ARCHIVE.name,
            }, assets)
            status = "imported" if outcome in {"imported", "unchanged"} else outcome
            if outcome == "unchanged":
                skipped += 1
            else:
                imported += 1
            _journal({"material": group["id"], "status": status, "key": key})
            manifest_groups.append({
                "id": group["id"], "title": group["title"], "reason": group["reason"], "material_key": key,
                "status": status, "text_status": text_status, "class_name": classified_item.class_name,
                "subject": classified_item.subject, "topic": classified_item.topic, "type": classified_item.ui_type,
                "files": file_rows,
            })
        except Exception as exc:
            failed += 1
            _journal({"material": group["id"], "status": "failed", "error": str(exc)})
            manifest_groups.append({
                "id": group["id"], "title": group["title"], "reason": group["reason"], "status": "failed",
                "error": str(exc), "files": file_rows,
            })
            traceback.print_exc()
    manifest = {
        "batch_id": BATCH,
        "dry_run": dry_run,
        "limits": {"files": 30, "uncompressed_bytes": 300 * 1024 * 1024, "pdf_pages": PILOT_MAX_PDF_PAGES},
        "selected_files": selection["files"],
        "selected_bytes": selection["uncompressed_bytes"],
        "missing": selection["missing"],
        "encoding_rows": encoding_rows,
        "classified_rows": classified,
        "ambiguous_rows": ambiguous,
        "imported_materials": imported,
        "unchanged_materials": skipped,
        "failed_materials": failed,
        "pdf_pages_read": budget[0],
        "groups": manifest_groups,
    }
    _write(REPORTS / "pilot_manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
    if not dry_run:
        _write_pilot_report(payload, manifest)
        _write_rollout(payload)
    return manifest


def _write_pilot_report(payload: dict[str, object], manifest: dict[str, object]) -> None:
    counts = payload["counts"]
    lines = [
        "# Пилотный импорт «Образование.zip»",
        "",
        f"- Записей в инвентаризации: {counts['entries']}.",
        f"- Файлов: {counts['files']}, каталогов: {counts['directories']}.",
        f"- Несжатый объём учтённых записей: {counts['uncompressed_bytes']} байт.",
        f"- Вложенных архивов, у которых прочитан каталог: {counts['nested_archives_opened']}.",
        f"- Повреждённых или оборванных записей: {counts['incomplete']}.",
        f"- Подозрительных записей (служебные Apple, опасные типы): {counts['suspicious']}.",
        f"- Выбрано файлов пилота: {manifest['selected_files']} ({manifest['selected_bytes']} байт).",
        f"- Новых карточек за этот запуск: {manifest['imported_materials']}.",
        f"- Повторно найдены и не продублированы: {manifest['unchanged_materials']}.",
        f"- Карточек в партии после запуска: {manifest['imported_materials'] + manifest['unchanged_materials']}.",
        f"- Групп с ошибкой: {manifest['failed_materials']}.",
        f"- Страниц PDF, отданных в чтение текста: {manifest['pdf_pages_read']}.",
        "",
        "## Пропуски выборки",
        "",
    ]
    missing = manifest["missing"] or ["Нет"]
    lines.extend(f"- {item}" for item in missing)
    lines.extend(["", "## Группы", ""])
    for group in manifest["groups"]:
        lines.append(f"- {group['title']}: {group['status']} — {group['reason']}")
        for item in group["files"]:
            lines.append(f"  - {item['path']} ({item['role']}, {item.get('text_status', item['status'])})")
    lines.extend([
        "",
        "## Ограничения",
        "",
        "- Полный архив не импортировался.",
        "- У внешнего ZIP нет центрального каталога: он обойдён по локальным заголовкам.",
        "- Последняя запись «математика 1.zip» оборвана и не распаковывалась.",
        "- Файлы «ГЕОГРАФИЯ.zip» и «математика 2.zip» лежат рядом на диске, но их нет среди целых записей этого ZIP. Они не импортировались.",
        "- Вложенные ZIP читались из копий, у которых CRC-32 совпал с дескриптором архива.",
        "- Старые DOC не конвертировались. OCR не запускался.",
        "- Точных дублей по паре CRC-32 и размер: " + str(len(payload["duplicate_crc_groups"])) + ".",
        "",
    ])
    _write(REPORTS / "pilot_import_report.md", "\n".join(lines))


def _write_rollout(payload: dict[str, object]) -> None:
    counts = payload["counts"]
    text = f"""# План полного импорта

Полный импорт сейчас не разрешён. Ниже оценка по уже прочитанному каталогу, без распаковки оставшихся файлов.

## Объём

- Внешний файл: {payload['archive_bytes']} байт.
- Учтённый несжатый объём целых записей, включая вложенные архивы: {counts['uncompressed_bytes']} байт.
- Сжатый объём этих записей: {counts['compressed_bytes']} байт.
- Файлов к обработке, если открывать уже прочитанные вложенные архивы: {counts['files']}.
- Оборванная запись занимает хвост архива. Её нельзя добрать из этого ZIP.

На диске сейчас достаточно места для пилота. Для полного прохода нужен запас не меньше несжатого объёма плюс превью и текст. Практическая оценка: 3–4 ГБ свободных, потому что вложенные ZIP при проверке целостности временно читаются целиком.

## Порядок пакетов

1. Повторить инвентаризацию. Не вызывать `extractall`.
2. Импортировать материалы пакетами по каталогам: одна папка — один учебный комплект, если внутри только нумерованные страницы.
3. DOC/DOCX и одноимённые фотографии связывать только внутри одной папки.
4. Служебные `._`, `.DS_Store` и `__MACOSX` не импортировать.
5. Отложить оборванный `математика 1.zip`, пока не появится целый архив.
6. Не подключать файлы с диска, чей CRC не совпал с записью ZIP.

## Узкие места

- Внешний архив сжат deflate и не имеет центрального каталога. Повторное чтение большого вложенного ZIP требует полной распаковки потока.
- Основная масса файлов — JPEG и одностраничные PDF-сканы. Текст для поиска появится только после отдельного OCR, который в пилот не входил.
- SQLite кабинета выдержит тысячи карточек. Для полного каталога уместнее PostgreSQL, уже предусмотренный backend: таблицы `library_materials` и `library_assets` описаны в `migrations/003_library.sql`.

## Возобновление и дубликаты

- Ключ материала считается из идентификаторов записей архива. Повторный импорт той же группы не создаёт вторую карточку, если SHA-256 файлов совпал.
- Журнал лежит в `backend/data/library/journal.jsonl`.
- Откат пилота удаляет только строки партии `pilot-1` и их файлы в хранилище кабинета. Исходный ZIP не меняется.
- Автоматически объединять можно лишь точные совпадения SHA-256. Похожие имена вроде `10.jpg` и `10..jpg` остаются разными файлами.

## Кодировки

- У внешнего архива имена уже в UTF-8, но флаг UTF-8 не выставлен.
- У вложенных архивов имена в CP866, а стандартный читатель показывает их как CP437.
- В пилоте восстановление CP866 получило высокую уверенность на проверенных путях. Сомнительные имена нельзя подменять автоматически: для них действие `keep_original`.

## Что не делать до отдельного разрешения

- Не распаковывать оставшиеся сотни файлов.
- Не запускать OCR на все сканы.
- Не удалять предполагаемые дубликаты.
"""
    _write(REPORTS / "rollout_plan.md", text)


def verify() -> dict[str, object]:
    manifest_path = REPORTS / "pilot_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    payload = json.loads((REPORTS / "archive_inventory.json").read_text(encoding="utf-8"))
    indexed = {str(entry["entry_id"]): entry for entry in payload["entries"]}
    checked = mismatched = 0
    for group in manifest["groups"]:
        if group.get("status") not in {"imported", "unchanged"}:
            continue
        for item in group["files"]:
            entry = indexed[str(item["entry_id"])]
            data = _load_bytes(entry)
            digest = content_hash(data)
            checked += 1
            if digest != item.get("sha256"):
                mismatched += 1
    stored = list_materials()
    stored_mismatch = 0
    from features.edu_import.store import open_asset

    for material in stored:
        for asset in material["assets"]:
            path, _name, _media = open_asset(int(asset["id"]))
            if file_hash(path) != _asset_hash(int(asset["id"])):
                stored_mismatch += 1
    cache_checks = []
    for entry in payload["entries"]:
        if entry.get("cache_path") and str(entry["archive_id"]) == "obrazovanie" and str(entry["extension"]) == "zip" and entry["complete"]:
            local = LocalEntry(
                b"", int(entry["method"]), int(entry["flag"]), int(entry["archive_crc"]),
                int(entry["compressed_size"]), int(entry["uncompressed_size"]),
                int(entry["header_offset"]), int(entry["data_offset"]), True,
            )
            digest = hash_member(ARCHIVE, local)
            file_digest = file_hash(Path(str(entry["cache_path"])))
            cache_checks.append({"path": Path(str(entry["cache_path"])).name, "match": digest == file_digest})
    result = {
        "reread": checked,
        "reread_mismatch": mismatched,
        "stored_mismatch": stored_mismatch,
        "materials": len(stored),
        "cache_sha256": cache_checks,
    }
    _write(STATE / "verify.json", json.dumps(result, ensure_ascii=False, indent=2))
    return result


def _asset_hash(asset_id: int) -> str:
    from sqlalchemy import select

    from db.models import LibraryAsset
    from features.archive import connect

    session = connect()
    try:
        row = session.scalar(select(LibraryAsset).where(LibraryAsset.asset_id == asset_id))
        if row is None:
            raise FileNotFoundError(asset_id)
        return row.sha256
    finally:
        session.close()


def status() -> dict[str, object]:
    journal = STATE / "journal.jsonl"
    lines = journal.read_text(encoding="utf-8").splitlines() if journal.is_file() else []
    return {"materials": len(list_materials()), "journal_events": len(lines), "batch": BATCH}


def rollback() -> int:
    count = rollback_batch(BATCH)
    _journal({"status": "rollback", "materials": count})
    return count
