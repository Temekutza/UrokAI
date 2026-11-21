from __future__ import annotations

import base64
import os
import re
import time
import uuid
from io import BytesIO
from typing import Any

import httpx
import pypdfium2 as pdfium
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import ValidationError

from nodes import VisionError, recognize
from ollama import ollama_json
from review_models import (
    LocationStatus,
    NormalizedBox,
    RecognitionBlock,
    RecognitionStatus,
    ReviewIssue,
    ReviewResult,
    ReviewStatus,
    VerificationStatus,
)
from review_prompts import (
    GRADING_PROMPT,
    GRADING_PROMPT_VERSION,
    RECOGNITION_PROMPT,
    RECOGNITION_PROMPT_VERSION,
)
from yandex import recognize_blocks as recognize_fallback
from yandex import GRADING_MODEL as GRADING_CLOUD_MODEL
from yandex import grade_json as grade_cloud
from yandex import recognize_vision as recognize_cloud

Image.MAX_IMAGE_PIXELS = 50_000_000
MAX_PAGES = 8


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _bbox(value: object) -> NormalizedBox | None:
    if not isinstance(value, list) or len(value) != 4:
        return None
    numbers = [_number(item) for item in value]
    if any(item is None for item in numbers):
        return None
    x1, y1, x2, y2 = (float(item) for item in numbers if item is not None)
    scale = 1000.0 if max(abs(x1), abs(y1), abs(x2), abs(y2)) > 1 else 1.0
    x1, y1, x2, y2 = x1 / scale, y1 / scale, x2 / scale, y2 / scale
    try:
        return NormalizedBox(x=x1, y=y1, width=x2 - x1, height=y2 - y1)
    except ValidationError:
        return None


def prepare_image(data: bytes) -> tuple[bytes, str, dict[str, object]]:
    try:
        with Image.open(BytesIO(data)) as source:
            source.verify()
        with Image.open(BytesIO(data)) as source:
            oriented = ImageOps.exif_transpose(source)
            width, height = oriented.size
            if width < 64 or height < 64:
                raise ValueError("Изображение слишком маленькое")
            if width * height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("Изображение превышает безопасное разрешение")
            image = oriented.convert("RGB")
            output = BytesIO()
            image.save(output, format="JPEG", quality=95, subsampling=0)
            metadata = {
                "original_width": source.width,
                "original_height": source.height,
                "prepared_width": width,
                "prepared_height": height,
                "orientation_applied": (source.width, source.height) != (width, height),
                "transform": "exif_transpose",
            }
            return output.getvalue(), "jpeg", metadata
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Повреждённое или небезопасное изображение") from error


def render_pdf_pages(data: bytes, name: str) -> list[tuple[str, bytes]]:
    try:
        document = pdfium.PdfDocument(data)
    except Exception as error:
        raise ValueError("Повреждённый или неподдерживаемый PDF") from error
    try:
        page_count = len(document)
        if page_count < 1:
            raise ValueError("PDF не содержит страниц")
        if page_count > MAX_PAGES:
            raise ValueError(f"PDF содержит больше {MAX_PAGES} страниц")
        rendered: list[tuple[str, bytes]] = []
        for index in range(page_count):
            page = document[index]
            bitmap = page.render(scale=2, rev_byteorder=True, limit_image_cache=True)
            try:
                image = bitmap.to_pil().convert("RGB").copy()
                output = BytesIO()
                image.save(output, format="JPEG", quality=95, subsampling=0)
                rendered.append((f"{name}-page-{index + 1}.jpg", output.getvalue()))
            finally:
                bitmap.close()
                page.close()
        return rendered
    finally:
        document.close()


def _blocks(body: dict[str, Any], page_id: str, transform: dict[str, object]) -> list[RecognitionBlock]:
    candidates = body.get("blocks")
    if not isinstance(candidates, list):
        candidates = body.get("tasks")
    result: list[RecognitionBlock] = []
    if isinstance(candidates, list):
        for index, raw in enumerate(candidates):
            if not isinstance(raw, dict):
                continue
            text = str(raw.get("recognized_text") or raw.get("text") or "").strip()
            if not text:
                continue
            box = _bbox(raw.get("bbox") or raw.get("box"))
            confidence = _number(raw.get("confidence"))
            source_engine = str(
                raw.get("source_engine") or body.get("_source_engine") or "qwen3-vl"
            )
            result.append(
                RecognitionBlock(
                    block_id=f"{page_id}-block-{index + 1}",
                    page_id=page_id,
                    region_type="answer",
                    text=text,
                    alternatives=[
                        str(item) for item in raw.get("alternatives", [])[:8] if isinstance(item, str)
                    ],
                    bbox=box,
                    reading_order=index,
                    recognition_status=(
                        RecognitionStatus.UNCERTAIN
                        if confidence is not None and confidence < 0.5
                        else RecognitionStatus.RECOGNIZED
                    ),
                    recognition_confidence=confidence if confidence is None or 0 <= confidence <= 1 else None,
                    source_engine=source_engine,
                    source_image_version="corrected",
                    transform_metadata=transform,
                )
            )
    if result:
        return result
    text = str(body.get("text") or "").strip()
    if not text:
        return []
    return [
        RecognitionBlock(
            block_id=f"{page_id}-block-1",
            page_id=page_id,
            region_type="unknown",
            text=text,
            reading_order=0,
            recognition_status=RecognitionStatus.UNCERTAIN,
            source_engine=str(body.get("_source_engine") or "qwen3-vl"),
            source_image_version="corrected",
            transform_metadata=transform,
        )
    ]


_LOCATE_MIN_RATIO = 0.6
_LOCATE_MIN_CHARS = 4
_LOCATE_BACKTRACK = 0.08
_ROW_GAP = 0.05
_ROW_MAX_HEIGHT = 0.05


def _match_key(text: str) -> str:
    folded = text.casefold().replace("−", "-").replace("–", "-").replace("×", "x").replace("⃗", "")
    return re.sub(r"[\s→]+", "", folded)


def _located_rows(ocr_blocks: list[dict[str, Any]]) -> list[tuple[str, list[float]]]:
    lines = [
        (str(item.get("text") or ""), item["bbox"])
        for item in ocr_blocks
        if isinstance(item, dict) and isinstance(item.get("bbox"), list) and len(item["bbox"]) == 4
    ]
    rows: list[tuple[str, list[float]]] = list(lines)
    by_y = sorted(lines, key=lambda item: ((item[1][1] + item[1][3]) / 2, item[1][0]))
    row_groups: list[list[tuple[str, list[float]]]] = []
    for line in by_y:
        center = (line[1][1] + line[1][3]) / 2
        if row_groups and abs(center - (row_groups[-1][-1][1][1] + row_groups[-1][-1][1][3]) / 2) < 0.02:
            row_groups[-1].append(line)
        else:
            row_groups.append([line])
    pieces: list[tuple[str, list[float]] | None] = []
    for row in row_groups:
        row.sort(key=lambda item: item[1][0])
        for index, line in enumerate(row):
            if index and line[1][0] - row[index - 1][1][2] > _ROW_GAP:
                pieces.append(None)
            pieces.append(line)
        pieces.append(None)
    group: list[tuple[str, list[float]]] = []
    for line in [*pieces, None]:
        if line is not None:
            group.append(line)
            continue
        if len(group) > 1:
            boxes = [item[1] for item in group]
            rows.append(
                (
                    " ".join(item[0] for item in sorted(group, key=lambda item: item[1][0])),
                    [
                        min(box[0] for box in boxes),
                        min(box[1] for box in boxes),
                        max(box[2] for box in boxes),
                        max(box[3] for box in boxes),
                    ],
                )
            )
        group = []
    return [row for row in rows if row[1][3] - row[1][1] <= _ROW_MAX_HEIGHT]


def _padded(box: list[float]) -> list[float]:
    pad_y = (box[3] - box[1]) * 0.4
    pad_x = 0.01
    return [
        max(0.0, box[0] - pad_x),
        max(0.0, box[1] - pad_y),
        min(1.0, box[2] + pad_x),
        min(1.0, box[3] + pad_y),
    ]


def _locate_blocks(
    blocks: list[RecognitionBlock], ocr_blocks: list[dict[str, Any]]
) -> list[RecognitionBlock]:
    from difflib import SequenceMatcher

    rows = [(_match_key(text), box) for text, box in _located_rows(ocr_blocks)]
    located: list[RecognitionBlock] = []
    last_y = 0.0
    for block in blocks:
        key = _match_key(block.text)
        best: tuple[float, list[float]] | None = None
        for row_key, box in rows:
            if len(key) < _LOCATE_MIN_CHARS or not row_key:
                continue
            if (box[1] + box[3]) / 2 < last_y - _LOCATE_BACKTRACK:
                continue
            ratio = SequenceMatcher(None, key, row_key).ratio()
            if best is None or ratio > best[0]:
                best = (ratio, box)
        box = _bbox(_padded(best[1])) if best and best[0] >= _LOCATE_MIN_RATIO else None
        if box and best:
            last_y = (best[1][1] + best[1][3]) / 2
        located.append(block.model_copy(update={"bbox": box}) if box else block)
    return located


def _dominant_status(statuses: list[ReviewStatus]) -> ReviewStatus | None:
    for status in (
        ReviewStatus.MODEL_NOT_LOADED,
        ReviewStatus.VISION_SERVICE_UNAVAILABLE,
        ReviewStatus.VISION_TIMEOUT,
        ReviewStatus.RECOGNITION_INVALID_OUTPUT,
        ReviewStatus.FAILED,
        ReviewStatus.NEEDS_BETTER_IMAGE,
    ):
        if status in statuses:
            return status
    return None


def recognize_pages(
    files: list[tuple[str, bytes]],
) -> tuple[list[dict[str, object]], list[RecognitionBlock], list[str], ReviewStatus | None]:
    pages: list[dict[str, object]] = []
    blocks: list[RecognitionBlock] = []
    warnings: list[str] = []
    failures: list[ReviewStatus] = []
    for index, (name, data) in enumerate(files[:MAX_PAGES]):
        page_id = f"page-{index + 1}"
        page_started = time.monotonic()
        try:
            prepared, mime, transform = prepare_image(data)
        except ValueError as error:
            pages.append({"page_id": page_id, "name": name, "status": ReviewStatus.NEEDS_BETTER_IMAGE})
            warnings.append(f"{name}: {error}")
            failures.append(ReviewStatus.NEEDS_BETTER_IMAGE)
            continue
        preprocessing_ms = int((time.monotonic() - page_started) * 1000)
        inference_started = time.monotonic()
        encoded = base64.b64encode(prepared).decode("ascii")
        try:
            body = recognize(encoded, mime, RECOGNITION_PROMPT)
            found = _blocks(body, page_id, transform)
        except VisionError as error:
            vision_error = error
            found = []
        except (RuntimeError, OSError, httpx.HTTPError) as error:
            pages.append({"page_id": page_id, "name": name, "status": ReviewStatus.FAILED})
            warnings.append(f"{name}: непредвиденная ошибка распознавания ({type(error).__name__})")
            failures.append(ReviewStatus.FAILED)
            continue
        else:
            vision_error = None
        if vision_error is not None:
            try:
                body = recognize_cloud(encoded, RECOGNITION_PROMPT)
                found = _blocks(body, page_id, transform)
            except (RuntimeError, OSError, httpx.HTTPError, ValueError):
                found = []
            if found:
                try:
                    geometry = recognize_fallback(encoded, mime).get("blocks") or []
                except (RuntimeError, OSError, httpx.HTTPError):
                    geometry = []
                found = _locate_blocks(found, geometry)
                marked = sum(1 for block in found if block.bbox)
                warnings.append(
                    f"{name}: основной vision-сервис недоступен ({vision_error.status}); "
                    "страницу прочитала Qwen3.6 в Yandex AI Studio, "
                    + (
                        f"места на фото найдены по Yandex OCR для {marked} из {len(found)} строк"
                        if marked
                        else "без разметки на фото"
                    )
                )
        if vision_error is not None and not found:
            try:
                body = recognize_fallback(encoded, mime)
                found = _blocks(body, page_id, transform)
                warnings.append(
                    f"{name}: основной vision-сервис недоступен ({vision_error.status}); "
                    "использован резервный OCR"
                )
            except (RuntimeError, OSError, httpx.HTTPError) as fallback_error:
                pages.append(
                    {
                        "page_id": page_id,
                        "name": name,
                        "status": vision_error.status,
                        "preprocessing_ms": preprocessing_ms,
                        "inference_ms": int((time.monotonic() - inference_started) * 1000),
                        "retryable": vision_error.retryable,
                    }
                )
                warnings.append(
                    f"{name}: основной vision-сервис и резервный OCR недоступны "
                    f"({type(fallback_error).__name__})"
                )
                failures.append(vision_error.status)
                continue
        inference_ms = int((time.monotonic() - inference_started) * 1000)
        if not found:
            explicit_unreadable = body.get("unreadable") is True or str(body.get("status") or "").upper() in {
                "UNREADABLE",
                "NEEDS_BETTER_IMAGE",
            }
            status = (
                ReviewStatus.NEEDS_BETTER_IMAGE
                if explicit_unreadable
                else ReviewStatus.RECOGNITION_INVALID_OUTPUT
            )
            pages.append(
                {
                    "page_id": page_id,
                    "name": name,
                    "status": status,
                    "preprocessing_ms": preprocessing_ms,
                    "inference_ms": inference_ms,
                }
            )
            warnings.append(
                f"{name}: "
                + ("модель отметила страницу как нечитаемую" if explicit_unreadable else "модель не вернула OCR-блоки")
            )
            failures.append(status)
            continue
        pages.append(
            {
                "page_id": page_id,
                "name": name,
                "status": "RECOGNIZED" if found else "UNREADABLE",
                "width": transform["original_width"],
                "height": transform["original_height"],
                "preprocessing_ms": preprocessing_ms,
                "inference_ms": inference_ms,
            }
        )
        blocks.extend(found)
    return pages, blocks, warnings, _dominant_status(failures)


_GRADING_CHAR_BUDGET = 6500


def _grading_user(
    assignment: str,
    criteria: list[dict[str, object]],
    blocks: list[RecognitionBlock],
) -> str:
    criterion_lines = "\n".join(
        f"- {item.get('id')}: {item.get('label')}" for item in criteria if item.get("id")
    )
    fragment_lines: list[str] = []
    omitted = 0
    used = 0
    for block in blocks:
        line = f"{block.block_id}: {block.text.replace(chr(10), ' ')}"
        if used + len(line) > _GRADING_CHAR_BUDGET:
            omitted += 1
            continue
        fragment_lines.append(line)
        used += len(line) + 1
    omitted_note = (
        f"\nЕщё {omitted} фрагментов не поместились в запрос и не оцениваются."
        if omitted
        else ""
    )
    task = assignment.strip() or "Не указано"
    return (
        f"Задание:\n{task}\n\n"
        f"Критерии:\n{criterion_lines}\n\n"
        "Фрагменты работы. Строка начинается с id фрагмента, дальше дословный текст ученика:\n"
        f"{chr(10).join(fragment_lines)}{omitted_note}\n\n"
        "Обрывки слов считай ошибкой распознавания, а не ошибкой ученика. "
        "Если фрагменты есть, suggested_grade обязан быть целым от 1 до 5, null запрещён. "
        "issues оставь пустым, если нельзя дословно процитировать ошибку ученика по критерию. "
        "Не снижай оценку только из-за плохого распознавания, если ход решения виден. "
        "В explanation не упоминай id критериев и блоков.\n"
        "Ответ — один JSON-объект с полями suggested_grade, issues, matches_assignment и work_task. "
        "matches_assignment — false, если работа решает другую задачу или написана на другую тему, чем задание. "
        "work_task — что на самом деле выполняет ученик, до 120 символов. "
        "Не копируй фрагмент работы как ответ."
    )


def _suggested_grade(raw: dict[str, object]) -> int | None:
    grade = raw.get("suggested_grade")
    if isinstance(grade, int) and not isinstance(grade, bool) and 1 <= grade <= 5:
        return grade
    return None


def _evidence_in_block(evidence: str, text: str) -> bool:
    if evidence and evidence in text:
        return True
    folded_evidence = " ".join(evidence.split())
    folded_text = " ".join(text.split())
    return bool(folded_evidence) and folded_evidence in folded_text


def _grader_json(user: str, used: set[str]) -> dict[str, object]:
    try:
        raw = grade_cloud(GRADING_PROMPT, user)
        used.add(f"{GRADING_CLOUD_MODEL}-ai-studio")
        return raw
    except (RuntimeError, OSError, httpx.HTTPError, ValueError):
        raw = ollama_json(GRADING_PROMPT, user, max_tokens=900)
        used.add(os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest"))
        return raw


def _grade(
    submission_id: str,
    blocks: list[RecognitionBlock],
    criteria: list[dict[str, object]],
    assignment: str,
    used: set[str] | None = None,
    meta: dict[str, object] | None = None,
) -> tuple[list[ReviewIssue], int | None, list[str]]:
    used = used if used is not None else set()
    block_map = {block.block_id: block for block in blocks}
    criterion_ids = {str(item["id"]) for item in criteria if item.get("id")}
    user = _grading_user(assignment, criteria, blocks)
    try:
        raw = _grader_json(user, used)
    except Exception as error:
        return [], None, [f"Оценивание недоступно: {error}"]
    if meta is not None:
        meta["matches_assignment"] = raw.get("matches_assignment") is not False
        meta["work_task"] = " ".join(str(raw.get("work_task") or "").split())[:160]
    if not isinstance(raw.get("issues"), list):
        try:
            raw = _grader_json(
                f"{user}\nПредыдущий ответ не содержал массив issues. "
                "Верни JSON с suggested_grade и issues. Не копируй фрагмент.",
                used,
            )
        except Exception as error:
            return [], _suggested_grade(raw), [f"Оценивание недоступно: {error}"]
    candidates = raw.get("issues")
    if not isinstance(candidates, list):
        return [], _suggested_grade(raw), ["Модель оценивания не вернула массив issues"]
    if blocks and _suggested_grade(raw) is None and not candidates:
        try:
            retried = _grader_json(
                f"{user}\nФрагменты непустые. Верни suggested_grade целым от 1 до 5, не null.",
                used,
            )
        except Exception:
            retried = None
        if isinstance(retried, dict) and isinstance(retried.get("issues"), list):
            raw = retried
            candidates = retried["issues"]
        elif isinstance(retried, dict) and _suggested_grade(retried) is not None:
            raw = {**raw, "suggested_grade": retried["suggested_grade"]}
    issues, warnings = _validated_issues(submission_id, candidates, block_map, criterion_ids)
    grade = _suggested_grade(raw)
    if grade is not None and grade < 5 and not issues:
        try:
            retried = _grader_json(
                f"{user}\nТы предложил оценку {grade}, но не назвал ни одной ошибки. "
                "Процитируй каждую ошибку ученика дословно из фрагментов в issues "
                "или поставь 5, если ошибок нет.",
                used,
            )
        except Exception:
            retried = None
        if isinstance(retried, dict) and isinstance(retried.get("issues"), list):
            retried_issues, retried_warnings = _validated_issues(
                submission_id, retried["issues"], block_map, criterion_ids
            )
            retried_grade = _suggested_grade(retried)
            if retried_issues or retried_grade == 5:
                return retried_issues, retried_grade, retried_warnings
    return issues, grade, warnings


def _validated_issues(
    submission_id: str,
    candidates: list[object],
    block_map: dict[str, RecognitionBlock],
    criterion_ids: set[str],
) -> tuple[list[ReviewIssue], list[str]]:
    issues: list[ReviewIssue] = []
    warnings: list[str] = []
    seen: set[tuple[str, str, str]] = set()
    for index, candidate in enumerate(candidates[:50]):
        if not isinstance(candidate, dict):
            continue
        raw_ids = candidate.get("block_ids", [])
        if isinstance(raw_ids, str):
            raw_ids = [raw_ids]
        elif not isinstance(raw_ids, list):
            raw_ids = []
        linked = [str(item) for item in raw_ids if str(item) in block_map]
        evidence = str(candidate.get("student_evidence") or "").strip()
        criterion_id = str(candidate.get("rubric_criterion_id") or "")
        if not linked or criterion_id not in criterion_ids:
            warnings.append(f"Замечание {index + 1} отклонено: нет блока или критерия")
            continue
        if not any(_evidence_in_block(evidence, block_map[block_id].text) for block_id in linked):
            warnings.append(f"Замечание {index + 1} отклонено: доказательство отсутствует в OCR")
            continue
        first = block_map[linked[0]]
        dedupe = (criterion_id, evidence, str(candidate.get("category") or ""))
        if dedupe in seen:
            continue
        seen.add(dedupe)
        try:
            issue = ReviewIssue(
                issue_id=f"issue-{uuid.uuid4().hex[:12]}",
                submission_id=submission_id,
                page_id=first.page_id,
                block_ids=linked,
                category=candidate.get("category", "content"),
                student_evidence=evidence,
                expected_result=str(candidate.get("expected_result") or "").strip(),
                explanation=str(candidate.get("explanation") or "").strip(),
                rubric_criterion_id=criterion_id,
                suggested_deduction=candidate.get("suggested_deduction", 0),
                recognition_status=first.recognition_status,
                verification_status=(
                    VerificationStatus.VERIFIED_SUGGESTION
                    if first.recognition_status == RecognitionStatus.RECOGNIZED
                    else VerificationStatus.UNCERTAIN
                ),
                location_status=LocationStatus.LOCATED if first.bbox else LocationStatus.UNLOCATED,
                bbox=first.bbox,
                review_required=True,
            )
        except ValidationError as error:
            warnings.append(f"Замечание {index + 1} отклонено схемой: {error.errors()[0]['msg']}")
            continue
        issues.append(issue)
    return issues, warnings


_GAP = r"[^\S\n]*"
_EQUATION = re.compile(
    rf"(?<!\d)(\d{{1,6}}){_GAP}([+\-−–—*×xх/÷:]){_GAP}(\d{{1,6}}){_GAP}={_GAP}(\d{{1,6}})(?!\d)"
)
_DASH_EQUALS = re.compile(
    rf"(?<!\d)(\d{{1,6}}){_GAP}([+\-−–]){_GAP}(\d{{1,6}}){_GAP}[\-−–]{_GAP}(\d{{1,6}})(?!\d)"
)


def _apply_operator(operator: str, left: int, right: int) -> int | None:
    if operator == "+":
        return left + right
    if operator in {"-", "−", "–", "—"}:
        return left - right
    if operator in {"*", "×", "x", "х"}:
        return left * right
    if operator in {"/", "÷", ":"} and right != 0 and left % right == 0:
        return left // right
    return None


def _expression_value(text: str) -> float | None:
    import ast

    expression = (
        text.replace(",", ".").replace("−", "-").replace("–", "-")
        .replace("×", "*").replace("·", "*").replace("÷", "/").replace(":", "/")
    )
    while "|" in expression:
        replaced = re.sub(r"\|([^|]+)\|", r"abs(\1)", expression)
        if replaced == expression:
            return None
        expression = replaced
    if not re.fullmatch(r"[\d.+\-*/() abs]+", expression):
        return None
    try:
        tree = ast.parse(expression.strip(), mode="eval")
    except SyntaxError:
        return None

    def value(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return value(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            inner = value(node.operand)
            return -inner if isinstance(node.op, ast.USub) else inner
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
            left, right = value(node.left), value(node.right)
            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
            return left / right
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id == "abs"
            and len(node.args) == 1
            and not node.keywords
        ):
            return abs(value(node.args[0]))
        raise ValueError("unsupported")

    try:
        return value(tree)
    except (ValueError, ZeroDivisionError):
        return None


def _equation_holds(text: str) -> bool:
    """True only when every side of a written numeric chain evaluates to the same value."""
    parts = [part.strip() for part in text.split("=")]
    if len(parts) < 2 or any(not part for part in parts):
        return False
    values = [_expression_value(part) for part in parts]
    if any(item is None for item in values):
        return False
    decimals = max((len(found) for part in parts for found in re.findall(r"[.,](\d+)", part)), default=0)
    tolerance = (0.5 * 10 ** -decimals if decimals else 0.0) + 1e-9
    return all(abs(item - values[0]) <= tolerance for item in values if item is not None)


def _equation_grade(correct: int, total: int) -> int:
    if total <= 0 or correct == total:
        return 5
    ratio = correct / total
    if ratio >= 0.75:
        return 4
    if ratio >= 0.5:
        return 3
    return 2


def _calculation_criterion(criteria: list[dict[str, object]]) -> str:
    for item in criteria:
        label = str(item.get("label") or "").lower()
        if any(word in label for word in ("вычисл", "ответ", "пример", "решен", "сумм", "произведен")):
            return str(item.get("id") or "")
    for item in criteria:
        if item.get("id"):
            return str(item["id"])
    return ""


def _calculation_issue(
    submission_id: str,
    block: RecognitionBlock,
    criterion_id: str,
    evidence: str,
    left: int,
    operator: str,
    right: int,
    answer: int,
    expected: int,
) -> ReviewIssue:
    symbol = {"+": "+", "*": "×", "×": "×", "x": "×", "х": "×", "/": ":", "÷": ":", ":": ":"}.get(operator, "−" if operator in {"-", "−", "–", "—"} else operator)
    return ReviewIssue(
        issue_id=f"issue-{uuid.uuid4().hex[:12]}",
        submission_id=submission_id,
        page_id=block.page_id,
        block_ids=[block.block_id],
        category="calculation",
        student_evidence=evidence,
        expected_result=f"{left} {symbol} {right} = {expected}",
        explanation=f"В примере {left} {symbol} {right} записан результат {answer}, верно {expected}.",
        rubric_criterion_id=criterion_id,
        suggested_deduction=1,
        recognition_status=block.recognition_status,
        verification_status=(
            VerificationStatus.VERIFIED_SUGGESTION
            if block.recognition_status == RecognitionStatus.RECOGNIZED
            else VerificationStatus.UNCERTAIN
        ),
        location_status=LocationStatus.LOCATED if block.bbox else LocationStatus.UNLOCATED,
        bbox=block.bbox,
        review_required=True,
    )


_EXPRESSION_CHARS = set("0123456789,.+-−–*×xх/÷:(|)")


def _line_at(text: str, start: int, end: int) -> str:
    line_start = text.rfind("\n", 0, start) + 1
    line_end = text.find("\n", end)
    return text[line_start : line_end if line_end >= 0 else len(text)]


def _inside_longer_expression(text: str, start: int, end: int) -> bool:
    before = text[:start].rstrip(" \t")
    after = text[end:].lstrip(" \t")
    return bool(before and before[-1] in _EXPRESSION_CHARS) or bool(after and after[0] in _EXPRESSION_CHARS)


def _arithmetic_issues(
    submission_id: str,
    blocks: list[RecognitionBlock],
    criteria: list[dict[str, object]],
) -> tuple[list[ReviewIssue], int, int]:
    criterion_id = _calculation_criterion(criteria)
    if not criterion_id:
        return [], 0, 0
    issues: list[ReviewIssue] = []
    correct = 0
    total = 0
    seen: set[str] = set()
    for block in blocks:
        covered: list[tuple[int, int]] = []
        counted_chains: set[str] = set()
        for match in _EQUATION.finditer(block.text):
            if _inside_longer_expression(block.text, match.start(), match.end()):
                covered.append((match.start(), match.end()))
                line = _line_at(block.text, match.start(), match.end())
                if line not in counted_chains and _equation_holds(line):
                    counted_chains.add(line)
                    total += 1
                    correct += 1
                continue
            expected = _apply_operator(match.group(2), int(match.group(1)), int(match.group(3)))
            if expected is None:
                continue
            total += 1
            covered.append((match.start(), match.end()))
            answer = int(match.group(4))
            if expected == answer:
                correct += 1
                continue
            evidence = match.group(0)
            if evidence in seen:
                continue
            seen.add(evidence)
            issues.append(
                _calculation_issue(
                    submission_id,
                    block,
                    criterion_id,
                    evidence,
                    int(match.group(1)),
                    match.group(2),
                    int(match.group(3)),
                    answer,
                    expected,
                )
            )
        for match in _DASH_EQUALS.finditer(block.text):
            if any(start <= match.start() < end or start < match.end() <= end for start, end in covered):
                continue
            expected = _apply_operator(match.group(2), int(match.group(1)), int(match.group(3)))
            if expected is None or expected != int(match.group(4)):
                continue
            total += 1
            correct += 1
    return issues, correct, total


def _solution_is_readable(blocks: list[RecognitionBlock]) -> bool:
    texts = [block.text.strip() for block in blocks if block.text and block.text.strip()]
    if not texts:
        return False
    joined = "\n".join(texts)
    if _EQUATION.search(joined) or _DASH_EQUALS.search(joined):
        return True
    substantial = [text for text in texts if len(text) >= 12 and sum(char.isalpha() for char in text) >= 6]
    short = sum(1 for text in texts if len(text) < 8)
    if len(texts) >= 10 and short / len(texts) >= 0.6 and len(substantial) <= 2:
        return False
    return True


def _unreadable_reason(used_fallback: bool) -> str:
    lead = "Ход решения на фото не удалось прочитать, поэтому проверка не выполнена."
    if not used_fallback:
        return lead
    return (
        f"{lead} Основной vision-сервис недоступен: использован резервный OCR; "
        "работу нужно проверить вручную."
    )


OWN_TASK_CRITERIA: list[dict[str, object]] = [
    {"id": "own-task", "label": "Собственная задача работы решена верно"},
]


def _without_ids(text: str, labels: dict[str, str]) -> str:
    for criterion_id, label in labels.items():
        if criterion_id and label:
            replacement = f"по критерию «{label}»"
            text = re.sub(
                rf"(?i)(?:по\s+)?(?:критери\w*\s+)?{re.escape(criterion_id)}\b",
                lambda match: replacement[:1].upper() + replacement[1:]
                if match.group(0)[:1].isupper()
                else replacement,
                text,
            )
    return re.sub(r"\s*\(?page-\d+-block-\d+\)?", "", text).strip()


def _draft_reason(
    issues: list[ReviewIssue],
    used_fallback: bool,
    grading_failed: bool,
    grade: int | None = None,
) -> str:
    if grading_failed:
        return "Модель оценивания недоступна; замечания не создавались."
    findings = [issue.explanation.strip() for issue in issues if issue.explanation.strip()]
    if findings:
        lead = " ".join(findings[:3])
    elif grade is not None and grade < 5:
        lead = (
            f"Модель предложила {grade}, но не указала конкретных ошибок. "
            "Сверьте решение и поставьте оценку сами."
        )
    else:
        lead = "Замечаний по решению нет. Черновик требует подтверждения преподавателя."
    if not used_fallback:
        return lead
    return (
        f"{lead} Основной vision-сервис недоступен: использован резервный OCR; "
        "проверьте фрагменты с пометкой «неуверенно»."
    )


def review_submission(
    submission_id: str,
    files: list[tuple[str, bytes]],
    criteria: list[dict[str, object]],
    assignment: str,
) -> ReviewResult:
    started = time.monotonic()
    pages, blocks, warnings, recognition_failure = recognize_pages(files)
    recognition_ms = int((time.monotonic() - started) * 1000)
    transcription = "\n".join(block.text for block in blocks)
    recognition_engines = sorted({block.source_engine for block in blocks})
    used_fallback = any(engine.startswith("yandex-") for engine in recognition_engines)
    common = {
        "submission_id": submission_id,
        "pages": pages,
        "blocks": blocks,
        "transcription": transcription,
        "model_versions": {
            "recognition": (
                " + ".join(recognition_engines)
                if recognition_engines and recognition_engines != ["qwen3-vl"]
                else "qwen3-vl:8b-instruct-q4_K_M"
            ),
            "grading": os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest"),
        },
        "prompt_versions": {
            "recognition": RECOGNITION_PROMPT_VERSION,
            "grading": GRADING_PROMPT_VERSION,
        },
        "warnings": warnings,
        "timings_ms": {"recognition": recognition_ms},
    }
    if recognition_failure is not None:
        reasons = {
            ReviewStatus.VISION_SERVICE_UNAVAILABLE: "Сервис распознавания временно недоступен. Работа сохранена; повторите проверку позже.",
            ReviewStatus.VISION_TIMEOUT: "Сервис распознавания не ответил вовремя. Работа сохранена; повторите проверку позже.",
            ReviewStatus.MODEL_NOT_LOADED: "Модель распознавания не загружена на сервере.",
            ReviewStatus.RECOGNITION_INVALID_OUTPUT: "Сервис распознавания вернул некорректный результат.",
            ReviewStatus.NEEDS_BETTER_IMAGE: "Изображение не удалось надёжно прочитать. Проверьте качество фотографии.",
            ReviewStatus.FAILED: "Распознавание завершилось технической ошибкой.",
        }
        return ReviewResult(
            status=recognition_failure,
            suggested_reason=reasons[recognition_failure],
            **common,
        )
    if not blocks:
        return ReviewResult(
            status=ReviewStatus.RECOGNITION_INVALID_OUTPUT,
            suggested_reason="Сервис распознавания не вернул OCR-блоки.",
            **common,
        )
    if not criteria:
        return ReviewResult(
            status=ReviewStatus.NEEDS_HUMAN_REVIEW,
            suggested_reason="Критерии не заданы; содержательное оценивание не запускалось.",
            **common,
        )
    if not _solution_is_readable(blocks):
        common["warnings"] = [
            *warnings,
            "Распознаны только обрывки текста, содержательная проверка не запускалась.",
        ]
        return ReviewResult(
            status=ReviewStatus.NEEDS_HUMAN_REVIEW,
            suggested_grade=None,
            suggested_reason=_unreadable_reason(used_fallback),
            **common,
        )
    grading_started = time.monotonic()
    graders: set[str] = set()
    meta: dict[str, object] = {}
    issues, grade, grade_warnings = _grade(submission_id, blocks, criteria, assignment, graders, meta)
    mismatch_note = ""
    if meta.get("matches_assignment") is False and not assignment.startswith("Задание не указано"):
        work_task = re.sub(
            r"^(?:ученик|ученица)\s+(?:выполняет|выполнял[а]?|решает|решал[а]?|пишет|писал[а]?)\s+",
            "",
            str(meta.get("work_task") or "").rstrip("."),
            flags=re.IGNORECASE,
        ) or "другую задачу"
        own_issues, own_grade, own_warnings = _grade(
            submission_id,
            blocks,
            OWN_TASK_CRITERIA,
            f"Ученик выполнял: {work_task}. Проверь, верно ли это выполнено по существу.",
            graders,
        )
        if not any(item.startswith("Оценивание недоступно") for item in own_warnings):
            criteria = OWN_TASK_CRITERIA
            issues, grade, grade_warnings = own_issues, own_grade, own_warnings
            topic = (assignment.strip().splitlines() or ["выбранному заданию"])[0].strip()
            mismatch_note = (
                f"Работа не похожа на задание «{topic}»: ученик выполнял {work_task[:1].lower()}{work_task[1:]}. "
                "Проверьте, к тому ли заданию она загружена. Ниже — проверка по содержанию самой работы."
            )
            grade_warnings = [*grade_warnings, "Работа не соответствует заданию; проверена по собственному условию"]
    labels = {str(item.get("id")): str(item.get("label") or "") for item in criteria if item.get("id")}
    issues = [
        issue.model_copy(update={"explanation": _without_ids(issue.explanation, labels)}) for issue in issues
    ]
    if graders:
        common["model_versions"] = {**common["model_versions"], "grading": " + ".join(sorted(graders))}
    refuted = [
        issue
        for issue in issues
        if issue.category == "calculation" and _equation_holds(issue.student_evidence)
    ]
    if refuted:
        issues = [issue for issue in issues if issue not in refuted]
        grade_warnings = [
            *grade_warnings,
            *(f"Замечание отклонено: равенство «{issue.student_evidence}» верно" for issue in refuted),
        ]
        if not issues and grade is not None and grade < 5:
            grade = 5
    model_found_issues = bool(issues)
    arithmetic, correct, total = _arithmetic_issues(submission_id, blocks, criteria)
    for item in arithmetic:
        if any(
            item.student_evidence in current.student_evidence or current.student_evidence in item.student_evidence
            for current in issues
        ):
            continue
        issues.append(item)
    if not model_found_issues and total and (correct < total or grade is None):
        grade = _equation_grade(correct, total)
    common["warnings"] = [*warnings, *grade_warnings]
    common["timings_ms"] = {
        "recognition": recognition_ms,
        "grading": int((time.monotonic() - grading_started) * 1000),
    }
    grading_failed = any(item.startswith("Оценивание недоступно") for item in grade_warnings)
    return ReviewResult(
        status=ReviewStatus.NEEDS_HUMAN_REVIEW if grading_failed else ReviewStatus.DRAFT_READY,
        issues=issues,
        suggested_grade=grade,
        suggested_reason=" ".join(
            part for part in (mismatch_note, _draft_reason(issues, used_fallback, grading_failed, grade)) if part
        ),
        **common,
    )
