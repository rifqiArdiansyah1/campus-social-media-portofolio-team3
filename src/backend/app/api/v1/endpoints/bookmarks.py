from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import NotImplementedStubError
from app.core.security import get_current_user
from app.models.entities import User
from app.schemas.bookmark import (
    BookmarkListResponse,
    BookmarkStatusResponse,
    BookmarkUpsertRequest,
)

router = APIRouter()


@router.get(
    "",
    response_model=BookmarkListResponse,
    summary="Daftar Profil Tersimpan Privat (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def list_bookmarks(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    q: Optional[str] = Query(None, max_length=100, description="Cari berdasarkan nama, jurusan, atau catatan"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mengambil daftar bookmark profil privat milik pengguna aktif (terfilter exclude_hidden)."""
    raise NotImplementedStubError("GET /bookmarks")


@router.put(
    "/{target_id}",
    response_model=BookmarkStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Simpan / Perbarui Bookmark Profil Privat Idempoten (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def upsert_bookmark(
    target_id: int,
    payload: BookmarkUpsertRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menyimpan atau memperbarui catatan bookmark profil secara privat (tanpa notifikasi)."""
    raise NotImplementedStubError("PUT /bookmarks/{target_id}")


@router.delete(
    "/{target_id}",
    response_model=BookmarkStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Hapus Bookmark Profil Privat Idempoten (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def delete_bookmark(
    target_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menghapus bookmark profil secara idempoten."""
    raise NotImplementedStubError("DELETE /bookmarks/{target_id}")
