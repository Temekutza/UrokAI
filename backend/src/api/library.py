from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from features.edu_import.store import delete_material, list_materials, open_asset, update_material
from features.session import require_account

router = APIRouter()


class MaterialUpdate(BaseModel):
    title: str = ""
    className: str = ""
    subject: str = ""


@router.get("/library")
def library(account: dict[str, str] = Depends(require_account)) -> dict[str, object]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Библиотека доступна учителю")
    return {"items": list_materials(account["id"])}


@router.get("/library/assets/{asset_id}")
def asset(
    asset_id: int,
    download: int = 0,
    account: dict[str, str] = Depends(require_account),
) -> FileResponse:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Библиотека доступна учителю")
    try:
        path, name, media_type = open_asset(asset_id, account["id"])
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Файл не найден") from error
    encoded = quote(name)
    disposition = "attachment" if download else "inline"
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Content-Disposition": f"{disposition}; filename=file; filename*=UTF-8''{encoded}"},
    )


@router.patch("/library/{material_key}")
def patch_material(
    material_key: str,
    body: MaterialUpdate,
    account: dict[str, str] = Depends(require_account),
) -> dict[str, bool]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Материал изменяет учитель")
    try:
        update_material(
            material_key,
            body.title.strip(),
            body.className.strip(),
            body.subject.strip(),
            account["id"],
        )
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Материал не найден") from error
    return {"ok": True}


@router.delete("/library/{material_key}")
def remove_material(
    material_key: str,
    account: dict[str, str] = Depends(require_account),
) -> dict[str, bool]:
    if account["role"] != "teacher":
        raise HTTPException(status_code=403, detail="Материал удаляет учитель")
    try:
        delete_material(material_key, account["id"])
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Материал не найден") from error
    return {"ok": True}
