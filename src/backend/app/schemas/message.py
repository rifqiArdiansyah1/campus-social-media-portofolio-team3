from datetime import datetime
from typing import Annotated, List, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ConversationContextType = Literal["post", "portfolio"]


def _clean_message_isi(v: str) -> str:
    cleaned = v.strip() if v else ""
    if not cleaned:
        raise ValueError("Isi pesan tidak boleh kosong.")
    if len(cleaned) > 2000:
        raise ValueError("Isi pesan maksimal 2000 karakter.")
    return cleaned


def _clean_client_message_id(v: str) -> str:
    cleaned = v.strip() if v else ""
    if len(cleaned) < 8 or len(cleaned) > 64:
        raise ValueError("client_message_id wajib berukuran 8 sampai 64 karakter.")
    return cleaned


class ConversationContextBrief(BaseModel):
    context_type: ConversationContextType
    context_ref_id: int
    title: str
    is_unavailable: bool = Field(
        False,
        description="True apabila postingan atau portofolio rujukan telah dihapus/ditakedown",
    )


class ConversationParticipantBrief(BaseModel):
    user_id: int
    nama: str
    jurusan: Optional[str] = None
    angkatan: Optional[int] = None
    role: str = "mahasiswa"
    friendship_status: Literal[
        "none", "pending_sent", "pending_received", "friends", "unavailable"
    ] = "none"


class MessageAttachmentBrief(BaseModel):
    attachment_type: ConversationContextType
    attachment_id: int
    title: str
    subtitle: Optional[str] = None
    is_unavailable: bool = False


class DirectMessageStartRequest(BaseModel):
    recipient_id: int = Field(..., ge=1, description="ID mahasiswa tujuan")
    isi: str = Field(..., description="Isi pesan pembuka (1-2000 karakter)")
    client_message_id: str = Field(
        ..., min_length=8, max_length=64, description="Kunci idempotensi klien (UUID/ULID)"
    )
    context_type: Optional[ConversationContextType] = None
    context_ref_id: Optional[int] = Field(None, ge=1)
    attachment_type: Optional[ConversationContextType] = None
    attachment_id: Optional[int] = Field(None, ge=1)

    @field_validator("isi")
    @classmethod
    def validate_isi(cls, v: str) -> str:
        return _clean_message_isi(v)

    @field_validator("client_message_id")
    @classmethod
    def validate_client_id(cls, v: str) -> str:
        return _clean_client_message_id(v)

    @model_validator(mode="after")
    def validate_paired_refs(self) -> "DirectMessageStartRequest":
        if (self.context_type is None) != (self.context_ref_id is None):
            raise ValueError("context_type dan context_ref_id harus diisi berpasangan.")
        if (self.attachment_type is None) != (self.attachment_id is None):
            raise ValueError("attachment_type dan attachment_id harus diisi berpasangan.")
        return self


class MessageCreateRequest(BaseModel):
    isi: str = Field(..., description="Isi pesan (1-2000 karakter)")
    client_message_id: str = Field(
        ..., min_length=8, max_length=64, description="Kunci idempotensi klien (UUID/ULID)"
    )
    attachment_type: Optional[ConversationContextType] = None
    attachment_id: Optional[int] = Field(None, ge=1)

    @field_validator("isi")
    @classmethod
    def validate_isi(cls, v: str) -> str:
        return _clean_message_isi(v)

    @field_validator("client_message_id")
    @classmethod
    def validate_client_id(cls, v: str) -> str:
        return _clean_client_message_id(v)

    @model_validator(mode="after")
    def validate_paired_attachment(self) -> "MessageCreateRequest":
        if (self.attachment_type is None) != (self.attachment_id is None):
            raise ValueError("attachment_type dan attachment_id harus diisi berpasangan.")
        return self


class MessageDetailResponse(BaseModel):
    message_id: int
    conversation_id: int
    sender_id: int
    client_message_id: str
    isi: str
    attachment: Optional[MessageAttachmentBrief] = None
    is_deleted: bool = False
    deleted_reason_label: Optional[str] = None
    is_mine: bool = False
    can_report: bool = False
    reported_by_me: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ConversationSummaryResponse(BaseModel):
    conversation_id: int
    status: Literal["aktif", "permintaan"]
    is_initiator: bool
    participant: ConversationParticipantBrief
    context: Optional[ConversationContextBrief] = None
    last_message_id: Optional[int] = None
    last_message_snippet: Optional[str] = None
    last_message_at: Optional[datetime] = None
    unread_count: int = Field(0, ge=0)
    partner_last_read_message_id: Optional[int] = None
    is_read_only: bool = False
    read_only_message: Optional[str] = None
    can_send: bool = False
    can_accept_request: bool = False
    can_decline_request: bool = False
    can_block: bool = False
    can_report_conversation: bool = False
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ConversationListResponse(BaseModel):
    items: List[ConversationSummaryResponse] = Field(default_factory=list)
    total_unread: int = Field(0, ge=0)
    pending_requests_count: int = Field(0, ge=0)
    has_more: bool = False
    next_cursor: Optional[str] = Field(None, description="Opaque base64 keyset cursor")


class ConversationDirectStartResponse(BaseModel):
    conversation: ConversationSummaryResponse
    message: MessageDetailResponse


class ConversationMessagesResponse(BaseModel):
    conversation: ConversationSummaryResponse
    items: List[MessageDetailResponse] = Field(default_factory=list)
    has_more: bool = False
    next_cursor: Optional[str] = Field(None, description="Opaque base64 keyset cursor")


class ConversationMarkReadRequest(BaseModel):
    last_read_message_id: int = Field(..., ge=1)


class ConversationMarkReadResponse(BaseModel):
    conversation_id: int
    last_read_message_id: int
    unread_count: int = Field(..., ge=0)


class ConversationActionResponse(BaseModel):
    conversation_id: int
    status: Literal["aktif", "permintaan"]
    message: str


# ============================================================================
# WEBSOCKET FRAME DISCRIMINATED UNIONS (/api/v1/ws/chat)
# ============================================================================


class WsAuthFrame(BaseModel):
    type: Literal["auth"] = "auth"
    token: str


class WsPingFrame(BaseModel):
    type: Literal["ping"] = "ping"


class WsReadFrame(BaseModel):
    type: Literal["read"] = "read"
    conversation_id: int
    last_read_message_id: int = Field(..., ge=1)


WsClientFrame = Annotated[
    Union[WsAuthFrame, WsPingFrame, WsReadFrame],
    Field(discriminator="type"),
]


class WsAuthOkEvent(BaseModel):
    type: Literal["auth.ok"] = "auth.ok"
    user_id: int
    expires_at: datetime


class WsPongEvent(BaseModel):
    type: Literal["pong"] = "pong"
    timestamp: datetime


class WsMessageNewEvent(BaseModel):
    type: Literal["message.new"] = "message.new"
    conversation_id: int
    message: MessageDetailResponse


class WsConversationUpdatedEvent(BaseModel):
    type: Literal["conversation.updated"] = "conversation.updated"
    conversation: ConversationSummaryResponse


class WsConversationReadEvent(BaseModel):
    type: Literal["conversation.read"] = "conversation.read"
    conversation_id: int
    reader_id: int
    last_read_message_id: int


class WsConversationUnavailableEvent(BaseModel):
    type: Literal["conversation.unavailable"] = "conversation.unavailable"
    conversation_id: int
    reason_message: str = "Percakapan ini tidak dapat dilanjutkan saat ini."


class WsErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    code: str
    detail: str


WsServerFrame = Annotated[
    Union[
        WsAuthOkEvent,
        WsPongEvent,
        WsMessageNewEvent,
        WsConversationUpdatedEvent,
        WsConversationReadEvent,
        WsConversationUnavailableEvent,
        WsErrorEvent,
    ],
    Field(discriminator="type"),
]
