#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any


def distance(left: list[str], right: list[str]) -> int:
    previous = list(range(len(right) + 1))
    for index, source in enumerate(left, start=1):
        current = [index]
        for target_index, target in enumerate(right, start=1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[target_index] + 1,
                    previous[target_index - 1] + (source != target),
                )
            )
        previous = current
    return previous[-1]


def rate(reference: list[str], prediction: list[str]) -> float | None:
    return distance(reference, prediction) / len(reference) if reference else None


def bbox_iou(left: dict[str, float], right: dict[str, float]) -> float:
    left_x2, left_y2 = left["x"] + left["width"], left["y"] + left["height"]
    right_x2, right_y2 = right["x"] + right["width"], right["y"] + right["height"]
    width = max(0.0, min(left_x2, right_x2) - max(left["x"], right["x"]))
    height = max(0.0, min(left_y2, right_y2) - max(left["y"], right["y"]))
    intersection = width * height
    union = left["width"] * left["height"] + right["width"] * right["height"] - intersection
    return intersection / union if union else 0.0


def issue_key(issue: dict[str, Any]) -> tuple[str, str]:
    return str(issue.get("rubric_criterion_id") or issue.get("criterion_id") or ""), str(
        issue.get("student_evidence") or ""
    )


def evaluate_document(gold: dict[str, Any], prediction: dict[str, Any]) -> dict[str, Any]:
    reference = "\n".join(str(page.get("transcription") or "") for page in gold.get("pages", []))
    recognized = str(prediction.get("transcription") or "")
    gold_issues = [
        issue
        for question in gold.get("questions", [])
        for issue in question.get("teacher_verified_issues", [])
    ]
    predicted_issues = [issue for issue in prediction.get("issues", []) if isinstance(issue, dict)]
    gold_keys = {issue_key(issue) for issue in gold_issues}
    predicted_keys = {issue_key(issue) for issue in predicted_issues}
    true_positive = len(gold_keys & predicted_keys)
    precision = true_positive / len(predicted_keys) if predicted_keys else (1.0 if not gold_keys else 0.0)
    recall = true_positive / len(gold_keys) if gold_keys else 1.0
    localization: list[float] = []
    for expected in gold_issues:
        expected_box = expected.get("bbox")
        if not isinstance(expected_box, dict):
            continue
        match = next((item for item in predicted_issues if issue_key(item) == issue_key(expected)), None)
        if match and isinstance(match.get("bbox"), dict):
            localization.append(bbox_iou(expected_box, match["bbox"]))
    gold_score = next(
        (question.get("teacher_score") for question in gold.get("questions", []) if question.get("teacher_score") is not None),
        None,
    )
    predicted_score = prediction.get("suggested_grade")
    return {
        "document_id": gold["document_id"],
        "cer": rate(list(reference), list(recognized)),
        "wer": rate(reference.split(), recognized.split()),
        "numeric_accuracy": (
            sum(left == right for left, right in zip(re.findall(r"\d+", reference), re.findall(r"\d+", recognized)))
            / max(len(re.findall(r"\d+", reference)), len(re.findall(r"\d+", recognized)), 1)
        ),
        "error_precision": precision,
        "error_recall": recall,
        "false_positive_rate": (len(predicted_keys - gold_keys) / len(predicted_keys)) if predicted_keys else 0.0,
        "score_absolute_error": (
            abs(float(gold_score) - float(predicted_score))
            if gold_score is not None and isinstance(predicted_score, (int, float))
            else None
        ),
        "localization_iou": sum(localization) / len(localization) if localization else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="UrokAI grading benchmark")
    parser.add_argument("gold", type=Path)
    parser.add_argument("predictions", type=Path, nargs="?")
    args = parser.parse_args()
    gold = json.loads(args.gold.read_text(encoding="utf-8"))
    verified = [
        item
        for item in gold.get("documents", [])
        if item.get("annotation_status", gold.get("annotation_status")) == "VERIFIED"
    ]
    if not verified:
        print(json.dumps({"status": "N/A", "reason": "No VERIFIED human annotations", "documents": []}))
        return 0
    if args.predictions is None:
        parser.error("predictions are required when VERIFIED annotations exist")
    predictions_payload = json.loads(args.predictions.read_text(encoding="utf-8"))
    predictions = {
        str(item.get("submission_id") or item.get("document_id")): item
        for item in predictions_payload.get("documents", [])
    }
    documents = [
        evaluate_document(item, predictions.get(str(item["document_id"]), {}))
        for item in verified
    ]
    numeric_fields = [
        "cer",
        "wer",
        "numeric_accuracy",
        "error_precision",
        "error_recall",
        "false_positive_rate",
        "score_absolute_error",
        "localization_iou",
    ]
    aggregate = {
        field: (
            sum(values) / len(values)
            if (values := [float(item[field]) for item in documents if item[field] is not None])
            else None
        )
        for field in numeric_fields
    }
    print(json.dumps({"status": "OK", "aggregate": aggregate, "documents": documents}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
