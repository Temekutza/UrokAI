from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from features.accounts import authenticate, list_accounts
from features.session import issue_token

router = APIRouter()


class LoginBody(BaseModel):
    role: str = Field(pattern="^(teacher|student)$")
    login: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=80)


@router.get("/auth/accounts")
def accounts() -> dict[str, object]:
    return {"items": list_accounts()}


@router.post("/auth/login")
def login(body: LoginBody, response: Response) -> dict[str, str]:
    account = authenticate(body.role, body.login, body.password)
    if account is None:
        raise HTTPException(status_code=401, detail="Неверный логин, пароль или роль.")
    token = issue_token(account)
    response.set_cookie("urokai_session", token, max_age=14 * 24 * 3600, httponly=True, samesite="lax", path="/")
    return {**account, "token": token}


@router.post("/auth/logout")
def logout(response: Response) -> dict[str, bool]:
    response.delete_cookie("urokai_session", path="/")
    return {"ok": True}
