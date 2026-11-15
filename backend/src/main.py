from fastapi import FastAPI

from api.router import router

app = FastAPI(title="UrokAI")
app.include_router(router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
