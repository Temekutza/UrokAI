from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.router import router
from features.accounts import ensure_accounts
from features.archive import engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine()
    ensure_accounts()
    yield


app = FastAPI(title="UrokAI", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
