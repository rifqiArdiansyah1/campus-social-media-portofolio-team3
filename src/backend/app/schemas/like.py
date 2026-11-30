from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class PostLikeStatusResponse(BaseModel):
    post_id: int
    likes_count: int = Field(..., ge=0, description="Jumlah apresiasi terfilter visibilitas blokir")
    is_liked: bool = False


class PostLikerItemResponse(BaseModel):
    user_id: int
    nama: str
    jurusan: Optional[str] = None
    angkatan: Optional[int] = None
    role: str
    liked_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PostLikerListResponse(BaseModel):
    post_id: int
    items: List[PostLikerItemResponse] = Field(default_factory=list)
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    limit: int = Field(..., ge=1)
    has_more: bool = False
