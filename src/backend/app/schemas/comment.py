from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def _clean_comment_isi(v: str) -> str:
    cleaned = v.strip() if v else ""
    if not cleaned:
        raise ValueError("Isi komentar tidak boleh kosong.")
    if len(cleaned) > 1000:
        raise ValueError("Isi komentar maksimal 1000 karakter.")
    return cleaned


class CommentAuthorResponse(BaseModel):
    user_id: int
    nama: str
    jurusan: Optional[str] = None
    angkatan: Optional[int] = None
    role: str
    role_badge: Optional[str] = Field(
        None,
        description='Badge konteks resmi, mis. "Kaprodi Teknik Informatika", "Admin", atau "Pembuat Postingan"',
    )


class CommentCreateRequest(BaseModel):
    isi: str = Field(..., description="Teks komentar atau balasan (1-1000 karakter)")
    parent_comment_id: Optional[int] = Field(
        None,
        ge=1,
        description="ID komentar tingkat-0 yang dibalas (maksimal kedalaman 1 tingkat)",
    )

    @field_validator("isi")
    @classmethod
    def validate_isi(cls, v: str) -> str:
        return _clean_comment_isi(v)


class CommentUpdateRequest(BaseModel):
    isi: str = Field(..., description="Teks komentar yang diperbarui (1-1000 karakter)")

    @field_validator("isi")
    @classmethod
    def validate_isi(cls, v: str) -> str:
        return _clean_comment_isi(v)


class CommentDetailResponse(BaseModel):
    comment_id: int
    post_id: int
    parent_comment_id: Optional[int] = None
    user_id: Optional[int] = Field(
        None,
        description="Anonim (None) saat komentar berstatus tombstone untuk pemirsa non-staf",
    )
    author: Optional[CommentAuthorResponse] = None
    isi: str
    status: Optional[
        Literal["tayang", "menunggu_review", "direview", "ditolak", "revisi", "dihapus"]
    ] = Field(
        None,
        description="Dimask menjadi 'tayang' bagi publik saat direview; None pada tombstone publik",
    )
    is_deleted: bool = False
    deleted_by_role: Optional[Literal["owner", "moderator", "admin"]] = None
    deleted_reason_label: Optional[str] = Field(
        None,
        description='Label netral penghapusan, mis. "Komentar ini telah dihapus oleh moderator"',
    )
    moderation_note: Optional[str] = Field(
        None,
        description="Hanya tampil bagi pemilik komentar & staf pada komentar non-tombstone",
    )
    edited_at: Optional[datetime] = None
    created_at: datetime
    is_owner: bool = False
    can_reply: bool = False
    can_edit: bool = False
    can_delete: bool = False
    can_report: bool = False
    can_takedown: bool = False
    reported_by_me: bool = False
    replies_count: int = 0
    replies: List["CommentDetailResponse"] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


CommentDetailResponse.model_rebuild()


class CommentThreadResponse(BaseModel):
    post_id: int
    items: List[CommentDetailResponse] = Field(default_factory=list)
    total: int = Field(..., ge=0)
    has_more: bool = False
    next_cursor: Optional[str] = Field(None, description="Opaque base64 keyset cursor")


class CommentRepliesResponse(BaseModel):
    comment_id: int
    post_id: int
    items: List[CommentDetailResponse] = Field(default_factory=list)
    total: int = Field(..., ge=0)
    has_more: bool = False
    next_cursor: Optional[str] = Field(None, description="Opaque base64 keyset cursor")


class CommentModerationQueueItemResponse(BaseModel):
    comment_id: int
    post_id: int
    parent_comment_id: Optional[int] = None
    user_id: int
    author_name: str
    author_jurusan: Optional[str] = None
    post_excerpt: Optional[str] = Field(None, description="Kutipan singkat postingan induk")
    parent_comment_excerpt: Optional[str] = Field(
        None, description="Kutipan komentar induk jika komentar merupakan balasan"
    )
    isi: str
    status: str
    created_at: datetime
    label_ai: Optional[str] = None
    kategori_ai: Optional[str] = None
    confidence: Optional[float] = None
    penjelasan_ai: Optional[str] = None
    jumlah_laporan_aktif: int = 0
    kategori_laporan: List[str] = Field(default_factory=list)
    can_decide: bool = Field(
        True,
        description="False jika Kaprodi pemilik postingan meninjau komentar lintas prodi secara read-only",
    )
    forwarded_to_department: Optional[str] = Field(
        None,
        description="Nama program studi yang berwenang bila moderasi lintas prodi",
    )

    model_config = ConfigDict(from_attributes=True)


class CommentDecisionRequest(BaseModel):
    keputusan: Literal["setujui", "tolak", "minta_revisi", "hapus_konten"] = Field(
        ..., description="Keputusan staf atas komentar"
    )
    catatan: Optional[str] = Field(
        None, description="Catatan pertimbangan (wajib minimal 5 karakter selain setujui)"
    )

    @field_validator("catatan")
    @classmethod
    def clean_catatan(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            return v.strip()
        return None

    @model_validator(mode="after")
    def validate_catatan_required(self) -> "CommentDecisionRequest":
        if self.keputusan in ("tolak", "minta_revisi", "hapus_konten"):
            if not self.catatan or len(self.catatan) < 5:
                raise ValueError(
                    f"Catatan wajib diisi minimal 5 karakter untuk keputusan '{self.keputusan}'."
                )
        return self


class CommentDecisionResponse(BaseModel):
    message: str
    comment_id: int
    post_id: int
    status: str


class CommentTakedownRequest(BaseModel):
    alasan_hapus: str = Field(..., description="Alasan penegakan takedown komentar oleh staf (min 5 karakter)")

    @field_validator("alasan_hapus")
    @classmethod
    def validate_alasan(cls, v: str) -> str:
        cleaned = v.strip() if v else ""
        if len(cleaned) < 5:
            raise ValueError("Alasan takedown minimal 5 karakter.")
        if len(cleaned) > 1000:
            raise ValueError("Alasan takedown maksimal 1000 karakter.")
        return cleaned


class CommentTakedownResponse(BaseModel):
    message: str
    comment_id: int
    post_id: int
    status: str
