from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, WebSocket, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import NotImplementedStubError
from app.core.security import require_roles
from app.models.entities import User
from app.schemas.message import (
    ConversationActionResponse,
    ConversationDirectStartResponse,
    ConversationListResponse,
    ConversationMarkReadRequest,
    ConversationMarkReadResponse,
    ConversationMessagesResponse,
    DirectMessageStartRequest,
    MessageCreateRequest,
    MessageDetailResponse,
)

router = APIRouter()
ws_router = APIRouter()


@router.get(
    "",
    response_model=ConversationListResponse,
    summary="Daftar Percakapan DM Hybrid (Keyset Cursor Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def list_conversations(
    filter: Literal["semua", "belum_dibaca", "permintaan"] = Query("semua"),
    cursor: Optional[str] = Query(None, description="Opaque cursor (last_message_at, conversation_id)"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Mengambil inbox DM mahasiswa dengan paginasi keyset dan unread count agregat."""
    raise NotImplementedStubError("GET /conversations")


@router.post(
    "/direct",
    response_model=ConversationDirectStartResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Mulai DM atau Kirim 1 Pesan Permintaan Kolaborasi (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def start_direct_conversation(
    payload: DirectMessageStartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Membuka percakapan DM Hybrid (langsung aktif bila berteman; 1 pesan pembuka bila non-teman)."""
    raise NotImplementedStubError("POST /conversations/direct")


@router.get(
    "/{conversation_id}/messages",
    response_model=ConversationMessagesResponse,
    summary="Ambil Riwayat Pesan Percakapan (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def list_conversation_messages(
    conversation_id: int,
    cursor: Optional[str] = Query(None, description="Opaque cursor (created_at, message_id)"),
    limit: int = Query(30, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Mengambil riwayat pesan dalam percakapan dengan masking status silent-decline dan blokir netral."""
    raise NotImplementedStubError("GET /conversations/{conversation_id}/messages")


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Kirim Pesan Idempoten ke Percakapan Aktif (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def send_conversation_message(
    conversation_id: int,
    payload: MessageCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Mengirim pesan baru pada percakapan aktif (dilindungi client_message_id dan validasi lampiran)."""
    raise NotImplementedStubError("POST /conversations/{conversation_id}/messages")


@router.post(
    "/{conversation_id}/read",
    response_model=ConversationMarkReadResponse,
    summary="Tandai Pesan Terbaca sampai ID Tertentu (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def mark_conversation_read(
    conversation_id: int,
    payload: ConversationMarkReadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Memperbarui pointer last_read_message_id secara monotonik naik."""
    raise NotImplementedStubError("POST /conversations/{conversation_id}/read")


@router.post(
    "/{conversation_id}/accept",
    response_model=ConversationActionResponse,
    summary="Terima Permintaan Pesan Kolaborasi (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def accept_conversation_request(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Penerima menyetujui permintaan DM non-teman sehingga status naik menjadi 'aktif'."""
    raise NotImplementedStubError("POST /conversations/{conversation_id}/accept")


@router.post(
    "/{conversation_id}/decline",
    response_model=ConversationActionResponse,
    summary="Tolak Permintaan Pesan secara Senyap + Cooldown 24 Jam (Stub v2.0)",
    openapi_extra={"x-stub": True},
)
def decline_conversation_request(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Menolak permintaan DM secara senyap (mengaktifkan cooldown 24 jam sebelum pengirim mencoba ulang)."""
    raise NotImplementedStubError("POST /conversations/{conversation_id}/decline")


@ws_router.websocket("/ws/chat")
async def chat_websocket_stub(websocket: WebSocket):
    """WebSocket DM real-time (auth first-frame, heartbeat, & fallback REST pada Fase 3)."""
    await websocket.close(code=4501, reason="WebSocket chat hub not implemented until Phase 3.")
