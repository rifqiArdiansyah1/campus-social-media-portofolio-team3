from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

MessageModeType = Literal[
    "direct",
    "request",
    "request_waiting",
    "request_incoming",
    "unavailable",
    "forbidden",
]


class CollaborationCapabilityMixin(BaseModel):
    """Shared bookmark and DM hybrid capability fields across Profile, Search, and Recommendations."""

    is_bookmarked: bool = False
    bookmark_note: Optional[str] = None
    can_bookmark: bool = False
    can_message: bool = False
    message_mode: MessageModeType = "forbidden"


class BookmarkUpsertRequest(BaseModel):
    catatan: Optional[str] = Field(
        None,
        description="Catatan pribadi pencari tim (opsional, maksimal 160 karakter)",
    )

    @field_validator("catatan")
    @classmethod
    def clean_catatan(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if len(cleaned) > 160:
            raise ValueError("Catatan bookmark maksimal 160 karakter.")
        return cleaned


class BookmarkSkillBrief(BaseModel):
    skill_id: int
    nama: str
    tipe: str = "skill"


class BookmarkItemResponse(BaseModel):
    target_user_id: int
    nama: str
    jurusan: Optional[str] = None
    angkatan: Optional[int] = None
    bio: Optional[str] = None
    skills: List[BookmarkSkillBrief] = Field(default_factory=list)
    friendship_status: Literal[
        "none", "pending_sent", "pending_received", "friends", "unavailable"
    ] = "none"
    catatan: Optional[str] = None
    can_message: bool = False
    message_mode: MessageModeType = "forbidden"
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BookmarkListResponse(BaseModel):
    items: List[BookmarkItemResponse] = Field(default_factory=list)
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    limit: int = Field(..., ge=1)
    has_more: bool = False


class BookmarkStatusResponse(BaseModel):
    target_user_id: int
    is_bookmarked: bool
    catatan: Optional[str] = None
    updated_at: Optional[datetime] = None
