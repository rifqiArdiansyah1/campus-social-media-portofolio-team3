from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.core.security import can_moderate, get_current_user
from app.models.entities import SkpiTranscript, User
from app.schemas.portfolio import SkpiTranscriptVerifyResponse
from app.services.visibility import is_target_blocking_viewer, is_viewer_blocking_target

router = APIRouter()


@router.get(
    "/verify/{code}",
    response_model=SkpiTranscriptVerifyResponse,
    summary="Verifikasi Kode Transkrip SKPI Resmi (US-25)",
)
def verify_skpi_transcript_code(
    code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Memverifikasi keaslian kode transkrip SKPI dari tabel skpi_transcripts."""
    normalized_code = code.strip().upper()
    transcript = (
        db.query(SkpiTranscript)
        .options(joinedload(SkpiTranscript.user), joinedload(SkpiTranscript.issuer))
        .filter(SkpiTranscript.verification_code == normalized_code)
        .first()
    )
    if not transcript or not transcript.user:
        raise NotFoundError(
            code="TRANSCRIPT_NOT_FOUND",
            detail="Kode verifikasi transkrip SKPI tidak ditemukan atau tidak valid.",
        )

    student = transcript.user
    is_staff_viewer = current_user.role in ("moderator", "admin")
    if not is_staff_viewer and (
        is_target_blocking_viewer(db, current_user.user_id, student.user_id)
        or is_viewer_blocking_target(db, current_user.user_id, student.user_id)
    ):
        raise NotFoundError(
            code="TRANSCRIPT_NOT_FOUND",
            detail="Kode verifikasi transkrip SKPI tidak ditemukan atau tidak valid.",
        )

    is_owner = int(current_user.user_id) == int(student.user_id)
    can_view_nim = is_owner or can_moderate(current_user, student.jurusan)

    issuer_label = None
    if transcript.issuer:
        if transcript.issuer.role == "admin":
            issuer_label = "Admin Kemahasiswaan"
        elif transcript.issuer.role == "moderator":
            issuer_label = (
                f"Kaprodi {transcript.issuer.jurusan}"
                if transcript.issuer.jurusan
                else "Kaprodi"
            )
        else:
            issuer_label = "Sistem Resmi CampusFolio (Unduhan Mandiri)"

    return SkpiTranscriptVerifyResponse(
        is_valid=True,
        verification_code=transcript.verification_code,
        student_nama=student.nama,
        student_nim=student.nim if can_view_nim else None,
        student_jurusan=student.jurusan,
        student_angkatan=student.angkatan,
        total_poin=transcript.total_poin,
        total_terverifikasi=transcript.total_terverifikasi,
        issued_at=transcript.created_at,
        issuer_role_label=issuer_label,
    )
