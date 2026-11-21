from fastapi import APIRouter

from api.assignments import router as assignments_router
from api.assistant import router as assistant_router
from api.chats import router as chats_router
from api.auth import router as auth_router
from api.documents import router as documents_router
from api.files import router as files_router
from api.library import router as library_router
from api.speech import router as speech_router
from api.submissions import router as submissions_router

router = APIRouter()
router.include_router(assignments_router)
router.include_router(assistant_router)
router.include_router(chats_router)
router.include_router(auth_router)
router.include_router(documents_router)
router.include_router(files_router)
router.include_router(library_router)
router.include_router(speech_router)
router.include_router(submissions_router)
