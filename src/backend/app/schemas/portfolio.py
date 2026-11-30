import re
from datetime import date, datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# Regex for DOI: 10.xxxx/... or https://doi.org/10.xxxx/...
DOI_REGEX = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/)?(10\.\d{4,9}/\S+)$", re.IGNORECASE)


def normalize_doi(doi: str) -> str:
    m = DOI_REGEX.match(doi.strip())
    if not m:
        raise ValueError("Format DOI tidak valid. Gunakan format '10.xxxx/...' atau 'https://doi.org/10.xxxx/...'.")
    return m.group(1)


def mask_document_number(doc_num: Optional[str]) -> Optional[str]:
    if not doc_num:
        return None
    s = doc_num.strip()
    if len(s) <= 4:
        return "***"
    return f"***{s[-4:]}"


class SkillBriefResponse(BaseModel):
    skill_id: int
    nama: str
    kategori: str

    model_config = ConfigDict(from_attributes=True)


class PortfolioAuthorResponse(BaseModel):
    user_id: int
    nama_lengkap: str
    nim: Optional[str] = None
    jurusan: Optional[str] = None
    avatar_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PortfolioCreate(BaseModel):
    judul: str = Field(..., min_length=3, max_length=150)
    deskripsi: Optional[str] = None
    tautan_url: Optional[str] = Field(None, max_length=255)
    gambar_url: Optional[str] = Field(None, max_length=255)
    kategori: Literal["proyek", "skpi", "sertifikat", "artikel_ilmiah"] = Field("proyek", description="Jenis portofolio/capaian")
    nomor_dokumen: Optional[str] = Field(None, max_length=100, description="Nomor SKPI/Sertifikat/DOI")
    penerbit: Optional[str] = Field(None, max_length=150, description="Penerbit jurnal / penyelenggara kegiatan")
    tanggal_terbit: Optional[date] = None
    file_url: Optional[str] = Field(None, max_length=255, description="Path berkas dokumen PDF bukti")
    skill_ids: List[int] = Field(default_factory=list, description="ID keahlian terkait (maksimal 10)")

    @field_validator("gambar_url")
    @classmethod
    def validate_gambar_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
            if not (v.startswith("http://") or v.startswith("https://")):
                raise ValueError("gambar_url harus menggunakan skema http:// atau https://")
        return v

    @field_validator("tautan_url")
    @classmethod
    def validate_tautan_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
            if not (v.startswith("http://") or v.startswith("https://")):
                raise ValueError("tautan_url harus menggunakan skema http:// atau https://")
        return v

    @field_validator("file_url")
    @classmethod
    def validate_file_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
        return v

    @field_validator("nomor_dokumen", "penerbit")
    @classmethod
    def sanitize_strings(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
        return v

    @field_validator("tanggal_terbit", mode="before")
    @classmethod
    def parse_tanggal_terbit(cls, v):
        if not v:
            return None
        if isinstance(v, str):
            v = v.strip()
            if not v:
                return None
            m = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$", v)
            if m:
                day, month, year = m.groups()
                return f"{year}-{int(month):02d}-{int(day):02d}"
        return v

    @field_validator("tanggal_terbit")
    @classmethod
    def validate_tanggal_terbit(cls, v: Optional[date]) -> Optional[date]:
        if v is not None and v > date.today():
            raise ValueError("tanggal_terbit tidak boleh berada di masa depan.")
        return v

    @field_validator("skill_ids")
    @classmethod
    def validate_skills(cls, v: List[int]) -> List[int]:
        deduped = list(dict.fromkeys(v))
        if len(deduped) > 10:
            raise ValueError("Maksimal 10 keahlian yang dapat dikaitkan dengan satu portofolio.")
        return deduped

    @model_validator(mode="after")
    def validate_kategori_fields(self):
        if self.nomor_dokumen:
            self.nomor_dokumen = self.nomor_dokumen.strip()
            if not self.nomor_dokumen:
                self.nomor_dokumen = None
        if self.nomor_dokumen:
            match = re.search(r"10\.\d{4,9}/[-._;()/:A-Za-z0-9<>+]+", self.nomor_dokumen)
            if self.kategori == "artikel_ilmiah" and not match:
                raise ValueError(
                    "Format DOI tidak valid. Masukkan format resmi seperti '10.1145/1234567.1234568' atau 'https://doi.org/10.1145/...'. Kosongkan jika draf belum memiliki nomor DOI resmi."
                )
            if match:
                self.nomor_dokumen = match.group(0).rstrip(".,;")
        return self


class PortfolioUpdate(BaseModel):
    judul: Optional[str] = Field(None, min_length=3, max_length=150)
    deskripsi: Optional[str] = None
    tautan_url: Optional[str] = Field(None, max_length=255)
    gambar_url: Optional[str] = Field(None, max_length=255)
    kategori: Optional[Literal["proyek", "skpi", "sertifikat", "artikel_ilmiah"]] = None
    nomor_dokumen: Optional[str] = Field(None, max_length=100)
    penerbit: Optional[str] = Field(None, max_length=150)
    tanggal_terbit: Optional[date] = None
    file_url: Optional[str] = Field(None, max_length=255)
    skill_ids: Optional[List[int]] = None

    @field_validator("gambar_url")
    @classmethod
    def validate_gambar_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
            if not (v.startswith("http://") or v.startswith("https://")):
                raise ValueError("gambar_url harus menggunakan skema http:// atau https://")
        return v

    @field_validator("tautan_url")
    @classmethod
    def validate_tautan_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
            if not (v.startswith("http://") or v.startswith("https://")):
                raise ValueError("tautan_url harus menggunakan skema http:// atau https://")
        return v

    @field_validator("file_url")
    @classmethod
    def validate_file_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
        return v

    @field_validator("nomor_dokumen", "penerbit")
    @classmethod
    def sanitize_strings(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
        return v

    @field_validator("tanggal_terbit", mode="before")
    @classmethod
    def parse_tanggal_terbit(cls, v):
        if not v:
            return None
        if isinstance(v, str):
            v = v.strip()
            if not v:
                return None
            m = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$", v)
            if m:
                day, month, year = m.groups()
                return f"{year}-{int(month):02d}-{int(day):02d}"
        return v

    @field_validator("tanggal_terbit")
    @classmethod
    def validate_tanggal_terbit(cls, v: Optional[date]) -> Optional[date]:
        if v is not None and v > date.today():
            raise ValueError("tanggal_terbit tidak boleh berada di masa depan.")
        return v

    @field_validator("skill_ids")
    @classmethod
    def validate_skills(cls, v: Optional[List[int]]) -> Optional[List[int]]:
        if v is not None:
            deduped = list(dict.fromkeys(v))
            if len(deduped) > 10:
                raise ValueError("Maksimal 10 keahlian yang dapat dikaitkan dengan satu portofolio.")
            return deduped
        return v

    @model_validator(mode="after")
    def validate_kategori_fields(self):
        if self.nomor_dokumen:
            self.nomor_dokumen = self.nomor_dokumen.strip()
            if not self.nomor_dokumen:
                self.nomor_dokumen = None
        if self.nomor_dokumen:
            match = re.search(r"10\.\d{4,9}/[-._;()/:A-Za-z0-9<>+]+", self.nomor_dokumen)
            if self.kategori == "artikel_ilmiah" and not match:
                raise ValueError(
                    "Format DOI tidak valid. Masukkan format resmi seperti '10.1145/1234567.1234568' atau 'https://doi.org/10.1145/...'. Kosongkan jika draf belum memiliki nomor DOI resmi."
                )
            if match:
                self.nomor_dokumen = match.group(0).rstrip(".,;")
        return self


class PortfolioReviewRequest(BaseModel):
    status_verifikasi: Literal["terverifikasi", "ditolak", "menunggu_review"]
    catatan_verifikasi: Optional[str] = Field(None, description="Catatan hasil verifikasi atau alasan koreksi dari Kaprodi/Admin")

    @model_validator(mode="after")
    def validate_catatan(self):
        if self.status_verifikasi in ("ditolak", "menunggu_review"):
            if not self.catatan_verifikasi or len(self.catatan_verifikasi.strip()) < 5:
                raise ValueError("Catatan verifikasi wajib diisi minimal 5 karakter saat menolak atau mengoreksi pengajuan.")
        return self


class PortfolioDuplicateMatchItem(BaseModel):
    portfolio_id: int
    judul: str
    nomor_dokumen: Optional[str] = None
    penerbit: Optional[str] = None
    kategori: str
    status_verifikasi: str
    tanggal_terbit: Optional[date] = None
    created_at: datetime
    author_nama: str
    author_nim: Optional[str] = None
    author_jurusan: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PortfolioDuplicateCheckResponse(BaseModel):
    is_duplicate: bool
    duplicate_count: int
    matches_same_department: List[PortfolioDuplicateMatchItem] = []
    has_cross_department_matches: bool = False
    cross_department_count: int = 0
    cross_department_message: Optional[str] = None
    is_coauthor_doi: bool = False
    notice: Optional[str] = None


class PortfolioRevokeRequest(BaseModel):
    alasan: str = Field(..., min_length=5, description="Alasan pencabutan verifikasi portofolio untuk audit trail")


class PortfolioDetailResponse(BaseModel):
    """Lengkap untuk Pemilik, Kaprodi se-prodi, dan Admin"""
    portfolio_id: int
    user_id: int
    judul: str
    deskripsi: Optional[str] = None
    tautan_url: Optional[str] = None
    gambar_url: Optional[str] = None
    kategori: str
    nomor_dokumen: Optional[str] = None
    penerbit: Optional[str] = None
    tanggal_terbit: Optional[date] = None
    file_url: Optional[str] = None
    has_file: bool = False
    status_verifikasi: str
    diverifikasi_oleh: Optional[int] = None
    catatan_verifikasi: Optional[str] = None
    verified_at: Optional[datetime] = None
    submitted_at: Optional[datetime] = None
    created_at: datetime
    skills: List[SkillBriefResponse] = []
    author: Optional[PortfolioAuthorResponse] = None
    is_complete: bool = False
    missing_fields: List[str] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class PortfolioPublicResponse(BaseModel):
    """Masked untuk pengguna lain / publik"""
    portfolio_id: int
    user_id: int
    judul: str
    deskripsi: Optional[str] = None
    tautan_url: Optional[str] = None
    gambar_url: Optional[str] = None
    kategori: str
    nomor_dokumen: Optional[str] = None  # Masked e.g. ***1234
    penerbit: Optional[str] = None
    tanggal_terbit: Optional[date] = None
    has_file: bool = False
    status_verifikasi: str
    created_at: datetime
    skills: List[SkillBriefResponse] = []
    author: Optional[PortfolioAuthorResponse] = None

    model_config = ConfigDict(from_attributes=True)


class ReviewQueueItemResponse(BaseModel):
    portfolio_id: int
    user_id: int
    judul: str
    deskripsi: Optional[str] = None
    kategori: str
    nomor_dokumen: Optional[str] = None
    penerbit: Optional[str] = None
    tanggal_terbit: Optional[date] = None
    file_url: Optional[str] = None
    has_file: bool = False
    status_verifikasi: str
    submitted_at: Optional[datetime] = None
    created_at: datetime
    author_nama: str
    author_nim: Optional[str] = None
    author_jurusan: Optional[str] = None
    author_avatar_url: Optional[str] = None
    is_duplicate_dokumen: bool = False
    skills: List[SkillBriefResponse] = []

    model_config = ConfigDict(from_attributes=True)


class ReviewQueueListResponse(BaseModel):
    items: List[ReviewQueueItemResponse]
    total: int
    jurusan: Optional[str] = None


class SkpiSummaryResponse(BaseModel):
    user_id: int
    total_poin: int
    total_terverifikasi: int
    menunggu_review: Optional[int] = None
    jumlah_per_kategori: Dict[str, int]
    poin_per_kategori: Dict[str, int]
    items: List[PortfolioPublicResponse] = []


class SignedUrlResponse(BaseModel):
    signed_url: str
    expires_in: int


class SkpiCategoryBreakdown(BaseModel):
    skpi: int = 0
    sertifikat: int = 0
    artikel_ilmiah: int = 0
    proyek: int = 0


class SkpiTranscriptStudentInfo(BaseModel):
    user_id: int
    nama: str
    nim: Optional[str] = None
    jurusan: Optional[str] = None
    angkatan: Optional[int] = None


class SkpiTranscriptItemResponse(BaseModel):
    portfolio_id: int
    judul: str
    kategori: Literal["skpi", "sertifikat", "artikel_ilmiah", "proyek"]
    penerbit: Optional[str] = None
    nomor_dokumen_masked: Optional[str] = None
    tanggal_terbit: Optional[date] = None
    poin_skpi: int = 0
    verified_at: Optional[datetime] = None
    verifier_nama: Optional[str] = None


class SkpiTranscriptPreviewResponse(BaseModel):
    student: SkpiTranscriptStudentInfo
    total_poin: int = Field(0, ge=0)
    total_terverifikasi: int = Field(0, ge=0)
    jumlah_per_kategori: SkpiCategoryBreakdown = Field(default_factory=SkpiCategoryBreakdown)
    poin_per_kategori: SkpiCategoryBreakdown = Field(default_factory=SkpiCategoryBreakdown)
    items: List[SkpiTranscriptItemResponse] = Field(default_factory=list)
    can_view_transcript: bool = False
    can_download_pdf: bool = False
    disabled_reason: Optional[str] = None
    verification_code: Optional[str] = None
    generated_at: Optional[datetime] = None


class SkpiTranscriptVerifyResponse(BaseModel):
    is_valid: bool
    verification_code: str
    student_nama: str
    student_nim: Optional[str] = None
    student_jurusan: Optional[str] = None
    student_angkatan: Optional[int] = None
    total_poin: int = Field(0, ge=0)
    total_terverifikasi: int = Field(0, ge=0)
    issued_at: datetime
    issuer_role_label: Optional[str] = None
