from urllib.parse import quote

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from features.archive import delete_file, list_files, open_file

router = APIRouter()


@router.get("/files")
def files() -> dict[str, object]:
    return {"items": list_files()}


@router.get("/files/{file_id}")
def download(file_id: int) -> FileResponse:
    try:
        path, name, media_type = open_file(file_id)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Файл уже удалён") from error
    encoded = quote(name)
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename=file; filename*=UTF-8''{encoded}"},
    )


@router.delete("/files/{file_id}")
def remove(file_id: int) -> dict[str, bool]:
    try:
        delete_file(file_id)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Файл уже удалён") from error
    return {"ok": True}
