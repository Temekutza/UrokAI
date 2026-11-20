from fastapi import APIRouter

from api.assistant import router as assistant_router
from api.documents import router as documents_router
from api.files import router as files_router

router = APIRouter()
router.include_router(assistant_router)
router.include_router(documents_router)
router.include_router(files_router)
