from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CATEGORY_DEFAULT_REASONS = {
    "konten_tidak_pantas": "Laporan Konten Tidak Pantas / Vulgar",
    "spam": "Laporan Spam / Promosi Ilegal",
    "ujaran_kebencian": "Laporan Pelecehan / Ujaran Kebencian",
    "misinformasi": "Laporan Misinformasi / Berita Menyesatkan",
    "plagiarisme": "Laporan Plagiarisme / Pelanggaran Hak Cipta",
    "lainnya": "Laporan Pelanggaran Etika Lainnya",
}


class ReportCreate(BaseModel):
    post_id: Optional[int] = Field(
        None, ge=1, description="Field v1 untuk pelaporan postingan (kompatibel mundur)"
    )
    target_type: Optional[Literal["post", "comment", "message"]] = Field(
        None, description="Jenis target laporan v2: post, comment, atau message"
    )
    target_id: Optional[int] = Field(
        None, ge=1, description="ID target laporan sesuai target_type (wajib bersama target_type)"
    )
    alasan: Optional[str] = Field(None, description="Penjelasan detail pelanggaran (opsional kecuali kategori lainnya)")
    kategori_laporan: Literal[
        "spam", "konten_tidak_pantas", "ujaran_kebencian", "misinformasi", "plagiarisme", "lainnya"
    ] = Field("konten_tidak_pantas", description="Kategori pelanggaran")

    @model_validator(mode="after")
    def validate_target_and_alasan(self) -> "ReportCreate":
        # 1. Validasi target polimorfik tanpa ambiguitas
        if self.post_id is not None:
            if self.target_type is not None and self.target_type != "post":
                raise ValueError("post_id tidak boleh digabung dengan target_type selain 'post'.")
            if self.target_id is not None and self.target_id != self.post_id:
                raise ValueError("post_id dan target_id tidak konsisten.")
            self.target_type = "post"
            self.target_id = self.post_id
        else:
            if self.target_type is None or self.target_id is None:
                raise ValueError(
                    "Wajib menyertakan target_type dan target_id secara berpasangan (atau post_id untuk postingan)."
                )
            if self.target_type == "post":
                self.post_id = self.target_id

        # 2. Validasi alasan & kategori
        cleaned = (self.alasan or "").strip()
        if self.kategori_laporan == "lainnya":
            if len(cleaned) < 5:
                raise ValueError("Untuk kategori 'lainnya', alasan wajib diisi minimal 5 karakter.")
            if len(cleaned) > 1000:
                raise ValueError("Alasan pelaporan maksimal 1000 karakter.")
            self.alasan = cleaned
        else:
            if not cleaned:
                self.alasan = CATEGORY_DEFAULT_REASONS.get(self.kategori_laporan, "Laporan Pelanggaran Konten")
            else:
                if len(cleaned) > 1000:
                    raise ValueError("Alasan pelaporan maksimal 1000 karakter.")
                self.alasan = cleaned
        return self


class ReportActionRequest(BaseModel):
    status: Literal["diproses", "selesai", "diabaikan"] = Field(..., description="Status baru laporan")
    tindakan_diambil: Optional[
        Literal[
            "postingan_dihapus",
            "komentar_dihapus",
            "pesan_dihapus",
            "peringatan",
            "laporan_ditolak",
            "sedang_investigasi",
        ]
    ] = Field(None, description="Tindakan yang diambil")
    catatan_tinjauan: Optional[str] = Field(None, description="Catatan tindakan moderator/admin")

    @field_validator("catatan_tinjauan")
    @classmethod
    def validate_catatan(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            cleaned = v.strip()
            if len(cleaned) < 5:
                raise ValueError("Catatan tinjauan minimal 5 karakter.")
            return cleaned
        return None

    @model_validator(mode="after")
    def validate_status_and_tindakan(self) -> "ReportActionRequest":
        if self.status == "diabaikan":
            if self.tindakan_diambil is None:
                self.tindakan_diambil = "laporan_ditolak"
            elif self.tindakan_diambil != "laporan_ditolak":
                raise ValueError("Untuk status 'diabaikan', tindakan_diambil harus 'laporan_ditolak'.")
        elif self.status == "selesai":
            if self.tindakan_diambil not in (
                "postingan_dihapus",
                "komentar_dihapus",
                "pesan_dihapus",
                "peringatan",
            ):
                raise ValueError(
                    "Untuk status 'selesai', tindakan_diambil harus penghapusan konten target atau 'peringatan'."
                )
        elif self.status == "diproses":
            if self.tindakan_diambil is None:
                self.tindakan_diambil = "sedang_investigasi"
            elif self.tindakan_diambil != "sedang_investigasi":
                raise ValueError("Untuk status 'diproses', tindakan_diambil harus 'sedang_investigasi'.")
        return self


class ReportedPostAuthor(BaseModel):
    user_id: int
    nama: str
    nim: Optional[str] = None
    jurusan: Optional[str] = None
    role: str

    model_config = ConfigDict(from_attributes=True)


class ReportedPostBrief(BaseModel):
    post_id: int
    isi: str
    gambar_url: Optional[str] = None
    tipe: str
    status: str
    created_at: datetime
    author: Optional[ReportedPostAuthor] = None

    model_config = ConfigDict(from_attributes=True)


class ReportedCommentBrief(BaseModel):
    comment_id: int
    post_id: int
    parent_comment_id: Optional[int] = None
    isi: str
    status: Optional[str] = None
    created_at: Optional[datetime] = None
    author: Optional[ReportedPostAuthor] = None

    model_config = ConfigDict(from_attributes=True)


class ReportedMessageContextItem(BaseModel):
    message_id: int
    sender_id: int
    sender_nama: str
    isi: str
    is_reported_target: bool = False
    created_at: datetime


class ReportedMessageBrief(BaseModel):
    message_id: int
    conversation_id: int
    isi: str
    created_at: Optional[datetime] = None
    sender: Optional[ReportedPostAuthor] = None
    context_messages: List[ReportedMessageContextItem] = Field(
        default_factory=list,
        description="Maksimal 3 pesan konteks (target + tetangga) dari snapshot saat laporan dibuat",
    )
    privacy_notice: str = (
        "Saat melapor pesan DM, hingga 2 pesan di sekitarnya ikut dilampirkan ke staf kampus sebagai bukti audit."
    )

    model_config = ConfigDict(from_attributes=True)


class ReportResponse(BaseModel):
    report_id: int
    target_type: Literal["post", "comment", "message"] = "post"
    post_id: Optional[int] = None
    comment_id: Optional[int] = None
    message_id: Optional[int] = None
    pelapor_id: int
    pelapor_nama: Optional[str] = None
    reported_user_id: Optional[int] = None
    post_isi_snippet: Optional[str] = None
    content_snapshot: Optional[str] = None
    alasan: str
    kategori_laporan: str
    status: str
    ditinjau_oleh: Optional[int] = None
    tindakan_diambil: Optional[str] = None
    catatan_tinjauan: Optional[str] = None
    forwarded_to_department: Optional[str] = Field(
        None,
        description="Diisi bila laporan lintas prodi diteruskan ke Kaprodi terlapor atau Admin",
    )
    forwarding_note: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None
    post: Optional[ReportedPostBrief] = None
    reported_comment: Optional[ReportedCommentBrief] = None
    reported_message: Optional[ReportedMessageBrief] = None

    model_config = ConfigDict(from_attributes=True)
