from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import NotImplementedStubError
from app.core.security import get_current_user
from app.models.entities import User
from app.schemas.portfolio import SkpiTranscriptVerifyResponse

router = APIRouter()


@router.get(
    "/verify/{code}",
    response_model=SkpiTranscriptVerifyResponse,
    summary="Verifikasi Kode Transkrip SKPI Resmi (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def verify_skpi_transcript_code(
    code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Memverifikasi keaslian kode transkrip SKPI dari tabel skpi_transcripts."""
    raise NotImplementedStubError("GET /skpi-transcripts/verify/{code}")
