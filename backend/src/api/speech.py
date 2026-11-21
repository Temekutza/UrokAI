from fastapi import APIRouter, HTTPException, Request

from features.speech import transcribe

router = APIRouter()


@router.post("/speech")
async def speech(request: Request) -> dict[str, str]:
    payload = await request.body()
    try:
        text = transcribe(payload)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return {"text": text}
