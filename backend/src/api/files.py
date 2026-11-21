from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from features.archive import delete_file, file_owner, list_files, open_file
from features.session import require_account
from features.submissions import list_submissions, teacher_owns

router = APIRouter()


def _owns(account: dict[str, str], file_id: int) -> bool:
    student_id = account.get("studentId") or ""
    linked = False
    for item in list_submissions():
        files = item.get("files")
        if not isinstance(files, list):
            continue
        if not any(isinstance(file, dict) and file.get("id") == file_id for file in files):
            continue
        linked = True
        if account["role"] == "teacher":
            return (
                item.get("uploadStatus") != "DRAFT"
                and teacher_owns(item, account["id"])
            )
        return item.get("studentId") == student_id
    return account["role"] == "teacher" and not linked and file_owner(file_id) == account["id"]


@router.get("/files")
def files(account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    items = list_files()
    return {"items": [item for item in items if _owns(account, int(item["id"]))]}


@router.get("/files/{file_id}")
def download(file_id: int, inline: bool = False, account: dict[str, str] = Depends(require_account)) -> FileResponse:
    if not _owns(account, file_id):
        raise HTTPException(status_code=404, detail="Файл уже удалён")
    try:
        path, name, media_type = open_file(file_id)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Файл уже удалён") from error
    encoded = quote(name)
    disposition = "inline" if inline and media_type.startswith(("image/", "application/pdf")) else "attachment"
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Content-Disposition": f"{disposition}; filename=file; filename*=UTF-8''{encoded}"},
    )


@router.delete("/files/{file_id}")
def remove(file_id: int, account: dict[str, str] = Depends(require_account)) -> dict[str, bool]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Файл удаляет учитель.")
    if not _owns(account, file_id):
        raise HTTPException(status_code=404, detail="Файл уже удалён")
    if any(
        isinstance(item.get("files"), list)
        and any(
            isinstance(stored, dict) and stored.get("id") == file_id
            for stored in item["files"]
        )
        for item in list_submissions()
    ):
        raise HTTPException(status_code=409, detail="Файл связан с отправленной работой")
    try:
        delete_file(file_id)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Файл уже удалён") from error
    return {"ok": True}
