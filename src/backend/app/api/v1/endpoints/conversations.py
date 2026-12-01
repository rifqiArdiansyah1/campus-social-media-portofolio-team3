import asyncio
import time
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import and_, case, func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import (
    ConflictError,
    InvalidInputError,
    NotFoundError,
    RateLimitError,
    UnauthorizedError,
)
from app.core.security import decode_access_token, require_roles
from app.models.entities import Conversation, Friendship, Message, User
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
    WsAuthOkEvent,
    WsConversationReadEvent,
    WsConversationUpdatedEvent,
    WsErrorEvent,
    WsMessageNewEvent,
    WsPongEvent,
)
from app.services.dm import (
    build_conversation_summaries,
    canonical_pair,
    check_pair_not_blocked_for_dm,
    compute_inbox_aggregates,
    compute_remaining_cooldown_for_sender,
    decode_dm_cursor,
    encode_dm_cursor,
    enforce_non_friend_dm_quota,
    ensure_can_accept_or_decline,
    get_conversation_for_participant_or_404,
    hydrate_message_list,
    validate_dm_reference,
)
from app.services.friendship import acquire_social_pair_lock
from app.services.notification import create_notification
from app.services.visibility import is_visible
from app.services.ws_hub import find_counterpart_id, ws_hub

router = APIRouter()
ws_router = APIRouter()


@router.get(
    "",
    response_model=ConversationListResponse,
    summary="Daftar Percakapan DM Hybrid (Keyset Cursor US-22)",
)
def list_conversations(
    filter: Literal["semua", "belum_dibaca", "permintaan"] = Query("semua"),
    cursor: Optional[str] = Query(None, description="Opaque cursor (last_message_at, conversation_id)"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Mengambil inbox DM mahasiswa dengan paginasi keyset dan unread count agregat."""
    viewer_id = current_user.user_id
    sort_ts = func.coalesce(Conversation.last_message_at, Conversation.created_at)

    # Declined conversations stay hidden from decliner's inbox while masked as 'permintaan' for initiator
    query = db.query(Conversation).filter(
        or_(
            Conversation.participant_one_id == viewer_id,
            Conversation.participant_two_id == viewer_id,
        ),
        or_(
            Conversation.status.in_(["aktif", "permintaan"]),
            and_(Conversation.status == "ditolak", Conversation.initiator_id == viewer_id),
        ),
    )

    if filter == "permintaan":
        query = query.filter(
            or_(
                Conversation.status == "permintaan",
                and_(Conversation.status == "ditolak", Conversation.initiator_id == viewer_id),
            )
        )
    elif filter == "belum_dibaca":
        viewer_last_read_expr = func.coalesce(
            case(
                (Conversation.participant_one_id == viewer_id, Conversation.participant_one_last_read_id),
                else_=Conversation.participant_two_last_read_id,
            ),
            0,
        )
        unread_exists = (
            db.query(Message.message_id)
            .filter(
                Message.conversation_id == Conversation.conversation_id,
                Message.sender_id != viewer_id,
                Message.is_deleted == False,  # noqa: E712
                Message.message_id > viewer_last_read_expr,
            )
        )
        query = query.filter(unread_exists.exists())

    if cursor:
        decoded = decode_dm_cursor(cursor)
        if decoded:
            c_ts, c_id = decoded
            query = query.filter(
                or_(
                    sort_ts < c_ts,
                    and_(sort_ts == c_ts, Conversation.conversation_id < c_id),
                )
            )

    batch = query.order_by(sort_ts.desc(), Conversation.conversation_id.desc()).limit(limit + 1).all()
    has_more = len(batch) > limit
    rows = batch[:limit]
    next_cursor = None
    if has_more and rows:
        last = rows[-1]
        next_cursor = encode_dm_cursor(last.last_message_at or last.created_at, last.conversation_id)

    summaries = build_conversation_summaries(db, current_user, rows)
    total_unread, pending_requests = compute_inbox_aggregates(db, viewer_id)

    return ConversationListResponse(
        items=[summaries[int(r.conversation_id)] for r in rows],
        total_unread=total_unread,
        pending_requests_count=pending_requests,
        has_more=has_more,
        next_cursor=next_cursor,
    )


@router.post(
    "/direct",
    response_model=ConversationDirectStartResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Mulai DM atau Kirim 1 Pesan Permintaan Kolaborasi (US-22)",
)
async def start_direct_conversation(
    payload: DirectMessageStartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Membuka percakapan DM Hybrid (langsung aktif bila berteman; 1 pesan pembuka bila non-teman)."""
    viewer_id = current_user.user_id
    target_id = payload.recipient_id

    if int(viewer_id) == int(target_id):
        raise InvalidInputError(
            code="CANNOT_MESSAGE_SELF",
            detail="Anda tidak dapat mengirim pesan langsung ke diri sendiri.",
        )

    target_user = db.query(User).filter(User.user_id == target_id).first()
    if not target_user or target_user.role != "mahasiswa":
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan.")

    check_pair_not_blocked_for_dm(db, viewer_id, target_id, for_direct_start=True)
    validate_dm_reference(db, viewer_id, payload.context_type, payload.context_ref_id)
    validate_dm_reference(db, viewer_id, payload.attachment_type, payload.attachment_id)

    low_id, high_id = canonical_pair(viewer_id, target_id)
    acquire_social_pair_lock(db, low_id, high_id)

    existing_conv = (
        db.query(Conversation)
        .filter(
            Conversation.participant_one_id == low_id,
            Conversation.participant_two_id == high_id,
        )
        .with_for_update()
        .first()
    )

    # Idempotency check if client retries /direct with the same client_message_id
    if existing_conv:
        dup_msg = (
            db.query(Message)
            .filter(
                Message.conversation_id == existing_conv.conversation_id,
                Message.sender_id == viewer_id,
                Message.client_message_id == payload.client_message_id,
            )
            .first()
        )
        if dup_msg:
            conv_summary = build_conversation_summaries(db, current_user, [existing_conv])[
                int(existing_conv.conversation_id)
            ]
            msg_detail = hydrate_message_list(db, viewer_id, [dup_msg])[0]
            return ConversationDirectStartResponse(conversation=conv_summary, message=msg_detail)

    is_friend = (
        db.query(Friendship.friendship_id)
        .filter(
            Friendship.status == "diterima",
            or_(
                and_(Friendship.requester_id == low_id, Friendship.addressee_id == high_id),
                and_(Friendship.requester_id == high_id, Friendship.addressee_id == low_id),
            ),
        )
        .first()
        is not None
    )

    now = datetime.now(timezone.utc)
    became_active = False

    if not existing_conv:
        if not is_friend:
            enforce_non_friend_dm_quota(db, viewer_id)
        conv = Conversation(
            participant_one_id=low_id,
            participant_two_id=high_id,
            initiator_id=viewer_id,
            status="aktif" if is_friend else "permintaan",
            context_type=payload.context_type,
            context_ref_id=payload.context_ref_id,
            last_message_at=now,
            created_at=now,
            updated_at=now,
        )
        db.add(conv)
        db.flush()
    else:
        conv = existing_conv
        if conv.status == "aktif":
            pass
        elif conv.status == "permintaan":
            if int(conv.initiator_id) == int(viewer_id):
                raise ConflictError(
                    code="PENDING_MESSAGE_REQUEST_EXISTS",
                    detail="Anda sudah mengirim pesan pembuka. Harap tunggu respons penerima.",
                )
            # Recipient sending message back upgrades request to active automatically
            conv.status = "aktif"
            conv.declined_at = None
            became_active = True
        elif conv.status == "ditolak":
            if int(conv.initiator_id) == int(viewer_id):
                remaining = compute_remaining_cooldown_for_sender(conv)
                if remaining > 0:
                    raise RateLimitError(
                        code="DM_COOLDOWN_ACTIVE",
                        detail="Anda belum dapat mengirim pesan baru ke pengguna ini saat ini.",
                        headers={"Retry-After": str(remaining)},
                    )
                if not is_friend:
                    enforce_non_friend_dm_quota(db, viewer_id)
                conv.status = "aktif" if is_friend else "permintaan"
                conv.declined_at = None
                conv.initiator_id = viewer_id
                if payload.context_type and payload.context_ref_id:
                    conv.context_type = payload.context_type
                    conv.context_ref_id = payload.context_ref_id
            else:
                # Declining party initiating later opens immediately without cooldown
                conv.status = "aktif"
                conv.declined_at = None
                conv.initiator_id = viewer_id
                became_active = True

        conv.last_message_at = now
        conv.updated_at = now

    new_msg = Message(
        conversation_id=conv.conversation_id,
        sender_id=viewer_id,
        client_message_id=payload.client_message_id,
        isi=payload.isi,
        attachment_type=payload.attachment_type,
        attachment_id=payload.attachment_id,
        created_at=now,
    )
    db.add(new_msg)
    db.flush()

    if int(conv.participant_one_id) == int(viewer_id):
        conv.participant_one_last_read_id = max(
            int(conv.participant_one_last_read_id or 0), int(new_msg.message_id)
        )
    else:
        conv.participant_two_last_read_id = max(
            int(conv.participant_two_last_read_id or 0), int(new_msg.message_id)
        )

    notif_kind = "pesan_kolaborasi_baru" if conv.status == "aktif" else "permintaan_pesan_baru"
    notif_title = "Pesan Kolaborasi Baru" if conv.status == "aktif" else "Permintaan Pesan Baru"
    create_notification(
        db=db,
        user_id=target_id,
        jenis=notif_kind,
        judul=notif_title,
        isi=f"{current_user.nama}: {payload.isi[:80]}",
        tautan=f"/messages?conversationId={conv.conversation_id}",
        ref_type="message",
        ref_id=new_msg.message_id,
    )
    if became_active and int(conv.initiator_id) != int(viewer_id):
        create_notification(
            db=db,
            user_id=target_id,
            jenis="permintaan_pesan_diterima",
            judul="Permintaan Pesan Diterima",
            isi=f"{current_user.nama} membalas permintaan kolaborasi Anda.",
            tautan=f"/messages?conversationId={conv.conversation_id}",
            ref_type="conversation",
            ref_id=conv.conversation_id,
        )

    db.commit()
    db.refresh(conv)
    db.refresh(new_msg)

    sender_summary = build_conversation_summaries(db, current_user, [conv])[int(conv.conversation_id)]
    sender_msg = hydrate_message_list(db, viewer_id, [new_msg])[0]

    partner_summary = build_conversation_summaries(db, target_user, [conv])[int(conv.conversation_id)]
    partner_msg = hydrate_message_list(db, target_id, [new_msg])[0]
    await ws_hub.publish(
        [target_id],
        WsMessageNewEvent(conversation_id=conv.conversation_id, message=partner_msg).model_dump(mode="json"),
    )
    await ws_hub.publish(
        [target_id],
        WsConversationUpdatedEvent(conversation=partner_summary).model_dump(mode="json"),
    )

    return ConversationDirectStartResponse(conversation=sender_summary, message=sender_msg)


@router.get(
    "/{conversation_id}/messages",
    response_model=ConversationMessagesResponse,
    summary="Ambil Riwayat Pesan Percakapan (US-22)",
)
def list_conversation_messages(
    conversation_id: int,
    cursor: Optional[str] = Query(None, description="Opaque cursor (created_at, message_id)"),
    limit: int = Query(30, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Mengambil riwayat pesan dalam percakapan dengan masking status silent-decline dan blokir netral."""
    conv = get_conversation_for_participant_or_404(db, conversation_id, current_user.user_id)
    summary = build_conversation_summaries(db, current_user, [conv])[int(conv.conversation_id)]

    msg_q = db.query(Message).filter(Message.conversation_id == conv.conversation_id)
    if cursor:
        decoded = decode_dm_cursor(cursor)
        if decoded:
            c_ts, c_id = decoded
            msg_q = msg_q.filter(
                or_(
                    Message.created_at < c_ts,
                    and_(Message.created_at == c_ts, Message.message_id < c_id),
                )
            )

    batch = msg_q.order_by(Message.created_at.desc(), Message.message_id.desc()).limit(limit + 1).all()
    has_more = len(batch) > limit
    rows = batch[:limit]
    next_cursor = (
        encode_dm_cursor(rows[-1].created_at, rows[-1].message_id) if has_more and rows else None
    )

    items = hydrate_message_list(db, current_user.user_id, rows)
    return ConversationMessagesResponse(
        conversation=summary,
        items=items,
        has_more=has_more,
        next_cursor=next_cursor,
    )


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Kirim Pesan Idempoten ke Percakapan Aktif (US-22)",
)
async def send_conversation_message(
    conversation_id: int,
    payload: MessageCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Mengirim pesan baru pada percakapan aktif (dilindungi client_message_id dan validasi lampiran)."""
    viewer_id = current_user.user_id
    conv = get_conversation_for_participant_or_404(db, conversation_id, viewer_id, for_update=True)
    partner_id = find_counterpart_id(conv, viewer_id)
    check_pair_not_blocked_for_dm(db, viewer_id, partner_id, for_direct_start=False)

    # Idempotent client_message_id check
    existing_msg = (
        db.query(Message)
        .filter(
            Message.conversation_id == conv.conversation_id,
            Message.sender_id == viewer_id,
            Message.client_message_id == payload.client_message_id,
        )
        .first()
    )
    if existing_msg:
        return hydrate_message_list(db, viewer_id, [existing_msg])[0]

    if conv.status == "permintaan":
        if int(conv.initiator_id) == int(viewer_id):
            raise ConflictError(
                code="PENDING_MESSAGE_REQUEST_EXISTS",
                detail="Permintaan pesan Anda masih menunggu persetujuan penerima.",
            )
        # Recipient replying directly activates conversation
        conv.status = "aktif"
        conv.declined_at = None
    elif conv.status == "ditolak":
        if int(conv.initiator_id) == int(viewer_id):
            remaining = compute_remaining_cooldown_for_sender(conv)
            if remaining > 0:
                raise RateLimitError(
                    code="DM_COOLDOWN_ACTIVE",
                    detail="Anda belum dapat mengirim pesan baru ke pengguna ini saat ini.",
                    headers={"Retry-After": str(remaining)},
                )
            raise ConflictError(
                code="CONVERSATION_REQUIRES_NEW_REQUEST",
                detail="Silakan ajukan ulang permintaan percakapan melalui tombol Ajak Kolaborasi.",
            )
        conv.status = "aktif"
        conv.declined_at = None
        conv.initiator_id = viewer_id

    validate_dm_reference(db, viewer_id, payload.attachment_type, payload.attachment_id)
    now = datetime.now(timezone.utc)
    new_msg = Message(
        conversation_id=conv.conversation_id,
        sender_id=viewer_id,
        client_message_id=payload.client_message_id,
        isi=payload.isi,
        attachment_type=payload.attachment_type,
        attachment_id=payload.attachment_id,
        created_at=now,
    )
    db.add(new_msg)
    db.flush()

    conv.last_message_at = now
    conv.updated_at = now
    if int(conv.participant_one_id) == int(viewer_id):
        conv.participant_one_last_read_id = max(
            int(conv.participant_one_last_read_id or 0), int(new_msg.message_id)
        )
    else:
        conv.participant_two_last_read_id = max(
            int(conv.participant_two_last_read_id or 0), int(new_msg.message_id)
        )

    create_notification(
        db=db,
        user_id=partner_id,
        jenis="pesan_kolaborasi_baru",
        judul="Pesan Kolaborasi Baru",
        isi=f"{current_user.nama}: {payload.isi[:80]}",
        tautan=f"/messages?conversationId={conv.conversation_id}",
        ref_type="message",
        ref_id=new_msg.message_id,
    )
    db.commit()
    db.refresh(conv)
    db.refresh(new_msg)

    sender_msg = hydrate_message_list(db, viewer_id, [new_msg])[0]
    partner_user = db.query(User).filter(User.user_id == partner_id).first()
    if partner_user and is_visible(db, viewer_id, partner_id):
        partner_msg = hydrate_message_list(db, partner_id, [new_msg])[0]
        partner_summary = build_conversation_summaries(db, partner_user, [conv])[
            int(conv.conversation_id)
        ]
        await ws_hub.publish(
            [partner_id],
            WsMessageNewEvent(conversation_id=conv.conversation_id, message=partner_msg).model_dump(
                mode="json"
            ),
        )
        await ws_hub.publish(
            [partner_id],
            WsConversationUpdatedEvent(conversation=partner_summary).model_dump(mode="json"),
        )

    return sender_msg


@router.post(
    "/{conversation_id}/read",
    response_model=ConversationMarkReadResponse,
    summary="Tandai Pesan Terbaca sampai ID Tertentu (US-22)",
)
async def mark_conversation_read(
    conversation_id: int,
    payload: ConversationMarkReadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Memperbarui pointer last_read_message_id secara monotonik naik."""
    viewer_id = current_user.user_id
    conv = get_conversation_for_participant_or_404(db, conversation_id, viewer_id, for_update=True)

    msg_exists = (
        db.query(Message.message_id)
        .filter(
            Message.message_id == payload.last_read_message_id,
            Message.conversation_id == conv.conversation_id,
        )
        .first()
    )
    if not msg_exists:
        raise NotFoundError(code="MESSAGE_NOT_FOUND", detail="Pesan tidak ditemukan di percakapan ini.")

    if int(conv.participant_one_id) == int(viewer_id):
        new_ptr = max(int(conv.participant_one_last_read_id or 0), payload.last_read_message_id)
        conv.participant_one_last_read_id = new_ptr
    else:
        new_ptr = max(int(conv.participant_two_last_read_id or 0), payload.last_read_message_id)
        conv.participant_two_last_read_id = new_ptr

    db.commit()
    db.refresh(conv)
    summary = build_conversation_summaries(db, current_user, [conv])[int(conv.conversation_id)]

    partner_id = find_counterpart_id(conv, viewer_id)
    if is_visible(db, viewer_id, partner_id):
        await ws_hub.publish(
            [partner_id],
            WsConversationReadEvent(
                conversation_id=conv.conversation_id,
                reader_id=viewer_id,
                last_read_message_id=new_ptr,
            ).model_dump(mode="json"),
        )

    return ConversationMarkReadResponse(
        conversation_id=conv.conversation_id,
        last_read_message_id=new_ptr,
        unread_count=summary.unread_count,
    )


@router.post(
    "/{conversation_id}/accept",
    response_model=ConversationActionResponse,
    summary="Terima Permintaan Pesan Kolaborasi (US-22)",
)
async def accept_conversation_request(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Penerima menyetujui permintaan DM non-teman sehingga status naik menjadi 'aktif'."""
    viewer_id = current_user.user_id
    conv = get_conversation_for_participant_or_404(db, conversation_id, viewer_id, for_update=True)
    partner_id = find_counterpart_id(conv, viewer_id)
    check_pair_not_blocked_for_dm(db, viewer_id, partner_id, for_direct_start=False)
    ensure_can_accept_or_decline(conv, viewer_id)

    conv.status = "aktif"
    conv.declined_at = None
    conv.updated_at = datetime.now(timezone.utc)
    create_notification(
        db=db,
        user_id=partner_id,
        jenis="permintaan_pesan_diterima",
        judul="Permintaan Pesan Kolaborasi Diterima",
        isi=f"{current_user.nama} menerima permintaan pesan kolaborasi Anda.",
        tautan=f"/messages?conversationId={conv.conversation_id}",
        ref_type="conversation",
        ref_id=conv.conversation_id,
    )
    db.commit()
    db.refresh(conv)

    partner_user = db.query(User).filter(User.user_id == partner_id).first()
    if partner_user and is_visible(db, viewer_id, partner_id):
        partner_summary = build_conversation_summaries(db, partner_user, [conv])[
            int(conv.conversation_id)
        ]
        await ws_hub.publish(
            [partner_id],
            WsConversationUpdatedEvent(conversation=partner_summary).model_dump(mode="json"),
        )

    return ConversationActionResponse(
        conversation_id=conv.conversation_id,
        status="aktif",
        message="Permintaan percakapan berhasil diterima.",
    )


@router.post(
    "/{conversation_id}/decline",
    response_model=ConversationActionResponse,
    summary="Tolak Permintaan Pesan secara Senyap + Cooldown 24 Jam (US-22)",
)
def decline_conversation_request(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("mahasiswa")),
):
    """Menolak permintaan DM secara senyap (mengaktifkan cooldown 24 jam sebelum pengirim mencoba ulang)."""
    viewer_id = current_user.user_id
    conv = get_conversation_for_participant_or_404(db, conversation_id, viewer_id, for_update=True)
    partner_id = find_counterpart_id(conv, viewer_id)
    check_pair_not_blocked_for_dm(db, viewer_id, partner_id, for_direct_start=False)
    ensure_can_accept_or_decline(conv, viewer_id)

    now = datetime.now(timezone.utc)
    conv.status = "ditolak"
    conv.declined_at = now
    conv.updated_at = now
    # Silent decline: no notification and no WS event pushed to initiator
    db.commit()

    return ConversationActionResponse(
        conversation_id=conv.conversation_id,
        status="permintaan",
        message="Permintaan pesan ditolak secara senyap.",
    )


def _open_ws_db(websocket: WebSocket):
    provider = websocket.app.dependency_overrides.get(get_db, get_db)
    gen = provider()
    db = next(gen)
    return gen, db


def _close_ws_db(gen) -> None:
    try:
        next(gen)
    except StopIteration:
        pass
    except Exception:
        pass


@ws_router.websocket("/ws/chat")
async def chat_websocket(websocket: WebSocket):
    """
    WebSocket DM real-time:
    - First-frame auth wajib dalam 5 detik: {"type": "auth", "token": "<JWT>"}.
    - Menutup sesi dengan code 4401 jika token tidak valid atau kedaluwarsa di tengah koneksi.
    - Mendukung frame client `ping` & `read`.
    """
    await websocket.accept()
    user_id: Optional[int] = None
    token_exp: float = 0.0

    try:
        try:
            raw_auth = await asyncio.wait_for(websocket.receive_json(), timeout=5.0)
        except Exception:
            await websocket.close(code=4401, reason="Authentication timeout or malformed frame.")
            return

        if not isinstance(raw_auth, dict) or raw_auth.get("type") != "auth" or not raw_auth.get("token"):
            await websocket.send_json(
                WsErrorEvent(code="UNAUTHORIZED", detail="First frame harus berupa auth token.").model_dump(
                    mode="json"
                )
            )
            await websocket.close(code=4401, reason="First frame auth required.")
            return

        try:
            payload = decode_access_token(str(raw_auth["token"]))
            uid = int(payload["sub"])
            token_exp = float(payload["exp"])
        except (UnauthorizedError, KeyError, ValueError, TypeError):
            await websocket.close(code=4401, reason="Invalid or expired token.")
            return

        db_gen, db = _open_ws_db(websocket)
        try:
            user = db.query(User).filter(User.user_id == uid).first()
            if not user or user.role != "mahasiswa":
                await websocket.close(code=4401, reason="Unauthorized user.")
                return
            user_id = int(user.user_id)
        finally:
            _close_ws_db(db_gen)

        await ws_hub.register_connection(user_id, websocket)
        expires_at = datetime.fromtimestamp(token_exp, tz=timezone.utc)
        await websocket.send_json(
            WsAuthOkEvent(user_id=user_id, expires_at=expires_at).model_dump(mode="json")
        )

        while True:
            remaining = token_exp - time.time()
            if remaining <= 0:
                await websocket.close(code=4401, reason="JWT token expired.")
                return

            timeout = min(float(settings.WS_HEARTBEAT_TIMEOUT_SECONDS), max(0.5, remaining))
            try:
                frame = await asyncio.wait_for(websocket.receive_json(), timeout=timeout)
            except asyncio.TimeoutError:
                if time.time() >= token_exp:
                    await websocket.close(code=4401, reason="JWT token expired.")
                    return
                continue

            if not isinstance(frame, dict):
                continue

            msg_type = frame.get("type")
            if msg_type == "ping":
                await websocket.send_json(
                    WsPongEvent(timestamp=datetime.now(timezone.utc)).model_dump(mode="json")
                )
            elif msg_type == "read":
                conv_id = frame.get("conversation_id")
                last_read_id = frame.get("last_read_message_id")
                if isinstance(conv_id, int) and isinstance(last_read_id, int) and last_read_id >= 1:
                    db_gen, db = _open_ws_db(websocket)
                    try:
                        conv = (
                            db.query(Conversation)
                            .filter(Conversation.conversation_id == conv_id)
                            .with_for_update()
                            .first()
                        )
                        if conv and user_id in (int(conv.participant_one_id), int(conv.participant_two_id)):
                            exists = (
                                db.query(Message.message_id)
                                .filter(
                                    Message.conversation_id == conv_id,
                                    Message.message_id == last_read_id,
                                )
                                .first()
                            )
                            if exists:
                                if int(conv.participant_one_id) == user_id:
                                    new_ptr = max(int(conv.participant_one_last_read_id or 0), last_read_id)
                                    conv.participant_one_last_read_id = new_ptr
                                else:
                                    new_ptr = max(int(conv.participant_two_last_read_id or 0), last_read_id)
                                    conv.participant_two_last_read_id = new_ptr
                                db.commit()
                                partner_id = find_counterpart_id(conv, user_id)
                                if is_visible(db, user_id, partner_id):
                                    await ws_hub.publish(
                                        [partner_id],
                                        WsConversationReadEvent(
                                            conversation_id=conv_id,
                                            reader_id=user_id,
                                            last_read_message_id=new_ptr,
                                        ).model_dump(mode="json"),
                                    )
                    finally:
                        _close_ws_db(db_gen)
            else:
                await websocket.send_json(
                    WsErrorEvent(code="UNSUPPORTED_FRAME", detail="Tipe frame WebSocket tidak dikenal.").model_dump(
                        mode="json"
                    )
                )
    except WebSocketDisconnect:
        pass
    finally:
        if user_id is not None:
            await ws_hub.unregister_connection(user_id, websocket)
