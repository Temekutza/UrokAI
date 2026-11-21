from fastapi import APIRouter, Depends, HTTPException

from features.assignments import (
    clean_assignment,
    delete_assignment,
    get_assignment,
    list_assignments,
    save_assignment,
)
from features.session import require_account

router = APIRouter()


@router.get("/assignments")
def assignments(account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    return {"items": list_assignments(account)}


@router.put("/assignments/{assignment_id}")
def save(assignment_id: str, body: dict[str, object], account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Задание публикует учитель.")
    if not assignment_id.strip():
        raise HTTPException(status_code=422, detail="У задания нет идентификатора.")
    current = get_assignment(assignment_id.strip())
    if current is not None and current.get("teacherId") != account["id"]:
        raise HTTPException(status_code=404, detail="Задание не найдено.")
    item = clean_assignment(body, assignment_id.strip(), account["id"])
    if not item["title"]:
        raise HTTPException(status_code=422, detail="Укажите тему задания.")
    return save_assignment(str(item["id"]), item)


@router.delete("/assignments/{assignment_id}")
def remove(assignment_id: str, account: dict[str, str] = Depends(require_account)) -> dict[str, bool]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Задание удаляет учитель.")
    if not delete_assignment(assignment_id, account["id"]):
        raise HTTPException(status_code=404, detail="Задание не найдено.")
    return {"ok": True}
