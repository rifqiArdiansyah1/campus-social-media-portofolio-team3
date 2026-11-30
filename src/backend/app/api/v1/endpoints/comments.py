from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import NotImplementedStubError
from app.core.security import get_current_user, require_roles
from app.models.entities import User
from app.schemas.comment import (
    CommentDetailResponse,
    CommentRepliesResponse,
    CommentTakedownRequest,
    CommentTakedownResponse,
    CommentUpdateRequest,
)

router = APIRouter()


@router.get(
    "/{comment_id}/replies",
    response_model=CommentRepliesResponse,
    summary="Ambil Daftar Balasan Komentar Tingkat-1 (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def get_comment_replies(
    comment_id: int,
    cursor: Optional[str] = Query(None, description="Opaque cursor pagination"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Daftar balasan komentar untuk satu komentar induk (maksimal kedalaman 1 tingkat)."""
    raise NotImplementedStubError("GET /comments/{comment_id}/replies")


@router.patch(
    "/{comment_id}",
    response_model=CommentDetailResponse,
    summary="Edit Komentar Sendiri (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def update_comment(
    comment_id: int,
    payload: CommentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Memperbarui isi komentar oleh pemilik asli."""
    raise NotImplementedStubError("PATCH /comments/{comment_id}")


@router.delete(
    "/{comment_id}",
    status_code=status.HTTP_200_OK,
    summary="Hapus Komentar Mandiri dengan Tombstone (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def delete_comment(
    comment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Soft-delete komentar milik sendiri dengan menjaga keterbacaan balasan (tombstone)."""
    raise NotImplementedStubError("DELETE /comments/{comment_id}")


@router.post(
    "/{comment_id}/takedown",
    response_model=CommentTakedownResponse,
    summary="Takedown Komentar oleh Kaprodi/Admin (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def takedown_comment(
    comment_id: int,
    payload: CommentTakedownRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("moderator", "admin")),
):
    """Menonaktifkan komentar melanggar (soft-delete staf) dengan yurisdiksi prodi & log audit."""
    raise NotImplementedStubError("POST /comments/{comment_id}/takedown")
