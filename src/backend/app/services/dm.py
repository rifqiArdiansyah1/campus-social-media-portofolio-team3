import base64
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
    RateLimitError,
)
from app.models.entities import (
    Conversation,
    Friendship,
    Message,
    PortfolioItem,
    Post,
    Report,
    User,
    UserBlock,
)
from app.schemas.message import (
    ConversationContextBrief,
    ConversationParticipantBrief,
    ConversationSummaryResponse,
    MessageAttachmentBrief,
    MessageDetailResponse,
)
from app.services.collaboration import compute_dm_cooldown_remaining
from app.services.friendship import acquire_social_pair_lock
from app.services.visibility import is_target_blocking_viewer, is_viewer_blocking_target, is_visible


def canonical_pair(user_a: int, user_b: int) -> Tuple[int, int]:
    a, b = int(user_a), int(user_b)
    return (a, b) if a < b else (b, a)


def encode_dm_cursor(ts: datetime, entity_id: int) -> str:
    payload = json.dumps({"t": ts.isoformat(), "id": int(entity_id)})
    return base64.urlsafe_b64encode(payload.encode()).decode()


def decode_dm_cursor(cursor: str) -> Optional[Tuple[datetime, int]]:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        data = json.loads(raw)
        return datetime.fromisoformat(data["t"]), int(data["id"])
    except Exception:
        return None


def validate_dm_reference(
    db: Session,
    sender_id: int,
    ref_type: Optional[str],
    ref_id: Optional[int],
) -> None:
    """
    Validates ownership and visibility of context/attachment references when sending DM.
    Disallows draft/unverified portfolios and hidden/blocked posts or portfolios.
    """
    if not ref_type or ref_id is None:
        return

    if ref_type == "post":
        post = db.query(Post).filter(Post.post_id == ref_id).first()
        if not post or post.is_deleted or post.status not in ("tayang", "direview"):
            raise NotFoundError(
                code="INVALID_DM_REFERENCE",
                detail="Postingan rujukan tidak ditemukan atau tidak tersedia.",
            )
        if not is_visible(db, sender_id, post.user_id):
            raise NotFoundError(
                code="INVALID_DM_REFERENCE",
                detail="Postingan rujukan tidak ditemukan atau tidak tersedia.",
            )
    elif ref_type == "portfolio":
        item = db.query(PortfolioItem).filter(PortfolioItem.portfolio_id == ref_id).first()
        if not item or item.status_verifikasi != "terverifikasi":
            raise InvalidInputError(
                code="INVALID_DM_REFERENCE",
                detail="Hanya portofolio berstatus terverifikasi yang dapat dilampirkan dalam pesan.",
            )
        if not is_visible(db, sender_id, item.user_id):
            raise NotFoundError(
                code="INVALID_DM_REFERENCE",
                detail="Portofolio rujukan tidak ditemukan atau tidak tersedia.",
            )


def batch_hydrate_dm_references(
    db: Session,
    viewer_id: int,
    refs: Sequence[Tuple[Optional[str], Optional[int]]],
) -> Dict[Tuple[str, int], Dict[str, Any]]:
    """Re-validates context/attachment visibility on read; returns tombstone if taken down or blocked."""
    post_ids = sorted({int(rid) for rtype, rid in refs if rtype == "post" and rid is not None})
    portfolio_ids = sorted({int(rid) for rtype, rid in refs if rtype == "portfolio" and rid is not None})

    result: Dict[Tuple[str, int], Dict[str, Any]] = {}
    if post_ids:
        posts = db.query(Post).filter(Post.post_id.in_(post_ids)).all()
        post_map = {int(p.post_id): p for p in posts}
        for pid in post_ids:
            p = post_map.get(pid)
            if (
                not p
                or p.is_deleted
                or p.status not in ("tayang", "direview")
                or not is_visible(db, viewer_id, p.user_id)
            ):
                result[("post", pid)] = {
                    "title": "Konten tidak lagi tersedia",
                    "subtitle": None,
                    "is_unavailable": True,
                }
            else:
                snippet = p.isi[:90] + ("..." if len(p.isi) > 90 else "")
                result[("post", pid)] = {
                    "title": snippet,
                    "subtitle": "Rekrutmen Tim" if p.tipe == "cari_anggota" else "Postingan Kampus",
                    "is_unavailable": False,
                }

    if portfolio_ids:
        items = db.query(PortfolioItem).filter(PortfolioItem.portfolio_id.in_(portfolio_ids)).all()
        item_map = {int(i.portfolio_id): i for i in items}
        for iid in portfolio_ids:
            it = item_map.get(iid)
            if (
                not it
                or it.status_verifikasi != "terverifikasi"
                or not is_visible(db, viewer_id, it.user_id)
            ):
                result[("portfolio", iid)] = {
                    "title": "Konten tidak lagi tersedia",
                    "subtitle": None,
                    "is_unavailable": True,
                }
            else:
                result[("portfolio", iid)] = {
                    "title": it.judul[:90] + ("..." if len(it.judul) > 90 else ""),
                    "subtitle": it.kategori.replace("_", " ").title(),
                    "is_unavailable": False,
                }

    return result


def build_conversation_summaries(
    db: Session,
    viewer: User,
    conversations: Sequence[Conversation],
) -> Dict[int, ConversationSummaryResponse]:
    """
    Builds ConversationSummaryResponse objects in constant batch SQL queries (single unread aggregate).
    Applies zero-leakage blocking ('unavailable') and silent-decline masking.
    """
    if not conversations:
        return {}

    viewer_id = int(viewer.user_id)
    conv_ids = [int(c.conversation_id) for c in conversations]
    partner_ids = list(
        {
            int(c.participant_two_id if int(c.participant_one_id) == viewer_id else c.participant_one_id)
            for c in conversations
        }
    )

    # 1. Partner User rows
    users = db.query(User).filter(User.user_id.in_(partner_ids)).all()
    user_map = {int(u.user_id): u for u in users}

    # 2. Mutual block flags
    blocks = (
        db.query(UserBlock.blocker_id, UserBlock.blocked_id)
        .filter(
            or_(
                and_(UserBlock.blocker_id == viewer_id, UserBlock.blocked_id.in_(partner_ids)),
                and_(UserBlock.blocker_id.in_(partner_ids), UserBlock.blocked_id == viewer_id),
            )
        )
        .all()
    )
    blocked_partners = {
        int(b_id) if int(blk_id) == viewer_id else int(blk_id)
        for b_id, blk_id in blocks
    }

    # 3. Friendships
    friendships = (
        db.query(Friendship)
        .filter(
            or_(
                and_(Friendship.requester_id == viewer_id, Friendship.addressee_id.in_(partner_ids)),
                and_(Friendship.requester_id.in_(partner_ids), Friendship.addressee_id == viewer_id),
            )
        )
        .all()
    )
    friend_status_map: Dict[int, str] = {}
    for f in friendships:
        other_id = int(f.addressee_id if int(f.requester_id) == viewer_id else f.requester_id)
        if f.status == "diterima":
            friend_status_map[other_id] = "friends"
        elif f.status == "menunggu":
            friend_status_map[other_id] = (
                "pending_sent" if int(f.requester_id) == viewer_id else "pending_received"
            )
        else:
            friend_status_map[other_id] = "none"

    # 4. Single aggregate unread count across all conversations on page
    unread_map: Dict[int, int] = {cid: 0 for cid in conv_ids}
    conv_last_read: Dict[int, int] = {}
    for c in conversations:
        cid = int(c.conversation_id)
        if int(c.participant_one_id) == viewer_id:
            conv_last_read[cid] = int(c.participant_one_last_read_id or 0)
        else:
            conv_last_read[cid] = int(c.participant_two_last_read_id or 0)

    unread_rows = (
        db.query(Message.conversation_id, func.count(Message.message_id))
        .join(Conversation, Message.conversation_id == Conversation.conversation_id)
        .filter(
            Message.conversation_id.in_(conv_ids),
            Message.sender_id != viewer_id,
            Message.is_deleted == False,  # noqa: E712
            Message.message_id
            > func.coalesce(
                func.nullif(
                    Conversation.participant_one_last_read_id,
                    0,
                )
                if False
                else (
                    # Handled safely per participant column via CASE
                    0
                ),
                0,
            ),
        )
    )
    # Build proper CASE expression referencing viewer_id
    from sqlalchemy import case

    viewer_last_read_expr = func.coalesce(
        case(
            (Conversation.participant_one_id == viewer_id, Conversation.participant_one_last_read_id),
            else_=Conversation.participant_two_last_read_id,
        ),
        0,
    )
    unread_rows = (
        db.query(Message.conversation_id, func.count(Message.message_id))
        .join(Conversation, Message.conversation_id == Conversation.conversation_id)
        .filter(
            Message.conversation_id.in_(conv_ids),
            Message.sender_id != viewer_id,
            Message.is_deleted == False,  # noqa: E712
            Message.message_id > viewer_last_read_expr,
        )
        .group_by(Message.conversation_id)
        .all()
    )
    for cid, cnt in unread_rows:
        unread_map[int(cid)] = int(cnt)

    # 5. Latest message snippet per conversation (single SQL query with window function)
    latest_subq = (
        db.query(
            Message.conversation_id.label("cid"),
            Message.message_id.label("mid"),
            Message.isi.label("isi"),
            Message.is_deleted.label("is_deleted"),
            func.row_number()
            .over(
                partition_by=Message.conversation_id,
                order_by=(Message.created_at.desc(), Message.message_id.desc()),
            )
            .label("rn"),
        )
        .filter(Message.conversation_id.in_(conv_ids))
        .subquery()
    )
    latest_rows = (
        db.query(latest_subq.c.cid, latest_subq.c.mid, latest_subq.c.isi, latest_subq.c.is_deleted)
        .filter(latest_subq.c.rn == 1)
        .all()
    )
    latest_map = {
        int(cid): {
            "mid": int(mid),
            "snippet": (
                "Pesan ini telah dihapus oleh moderator"
                if is_del
                else (isi[:80] + ("..." if len(isi) > 80 else ""))
            ),
        }
        for cid, mid, isi, is_del in latest_rows
    }

    # 6. Hydrate context references
    context_refs = [
        (c.context_type, c.context_ref_id)
        for c in conversations
        if c.context_type and c.context_ref_id is not None
    ]
    ref_map = batch_hydrate_dm_references(db, viewer_id, context_refs)

    summaries: Dict[int, ConversationSummaryResponse] = {}
    for c in conversations:
        cid = int(c.conversation_id)
        is_p1 = int(c.participant_one_id) == viewer_id
        partner_id = int(c.participant_two_id if is_p1 else c.participant_one_id)
        partner_user = user_map.get(partner_id)
        is_blocked = partner_id in blocked_partners
        is_initiator = int(c.initiator_id) == viewer_id

        display_status = "aktif" if c.status == "aktif" else "permintaan"
        partner_last_read = (
            c.participant_two_last_read_id if is_p1 else c.participant_one_last_read_id
        )

        if is_blocked:
            p_friendship = "unavailable"
            is_read_only = True
            read_only_message = "Percakapan ini tidak dapat dilanjutkan saat ini."
            can_send = False
            can_accept = False
            can_decline = False
            can_block = False
        else:
            p_friendship = friend_status_map.get(partner_id, "none")
            if c.status == "aktif":
                is_read_only = False
                read_only_message = None
                can_send = True
                can_accept = False
                can_decline = False
            elif is_initiator:
                # Initiator sees 'permintaan' / silent 'ditolak' as waiting read-only
                is_read_only = True
                read_only_message = "Menunggu penerima menyetujui permintaan pesan Anda."
                can_send = False
                can_accept = False
                can_decline = False
            else:
                is_read_only = False
                read_only_message = None
                can_send = True
                can_accept = c.status == "permintaan"
                can_decline = c.status == "permintaan"
            can_block = True

        participant_brief = ConversationParticipantBrief(
            user_id=partner_id,
            nama=partner_user.nama if partner_user else "Pengguna CampusFolio",
            jurusan=None if is_blocked else (partner_user.jurusan if partner_user else None),
            angkatan=None if is_blocked else (partner_user.angkatan if partner_user else None),
            role=partner_user.role if partner_user else "mahasiswa",
            friendship_status=p_friendship,
        )

        ctx_brief = None
        if c.context_type and c.context_ref_id is not None:
            hydrated = ref_map.get(
                (c.context_type, int(c.context_ref_id)),
                {"title": "Konten tidak lagi tersedia", "is_unavailable": True},
            )
            ctx_brief = ConversationContextBrief(
                context_type=c.context_type,
                context_ref_id=int(c.context_ref_id),
                title=hydrated["title"],
                is_unavailable=hydrated["is_unavailable"],
            )

        last_meta = latest_map.get(cid)
        summaries[cid] = ConversationSummaryResponse(
            conversation_id=cid,
            status=display_status,
            is_initiator=is_initiator,
            participant=participant_brief,
            context=ctx_brief,
            last_message_id=last_meta["mid"] if last_meta else None,
            last_message_snippet=last_meta["snippet"] if last_meta else None,
            last_message_at=c.last_message_at,
            unread_count=unread_map.get(cid, 0),
            partner_last_read_message_id=partner_last_read,
            is_read_only=is_read_only,
            read_only_message=read_only_message,
            can_send=can_send,
            can_accept_request=can_accept,
            can_decline_request=can_decline,
            can_block=can_block,
            can_report_conversation=True,
            updated_at=c.updated_at,
        )

    return summaries


def compute_inbox_aggregates(db: Session, viewer_id: int) -> Tuple[int, int]:
    """Returns (total_unread, pending_requests_count) in two lightweight SQL queries."""
    from sqlalchemy import case

    viewer_last_read_expr = func.coalesce(
        case(
            (Conversation.participant_one_id == viewer_id, Conversation.participant_one_last_read_id),
            else_=Conversation.participant_two_last_read_id,
        ),
        0,
    )
    visible_conv_filter = and_(
        or_(
            Conversation.participant_one_id == viewer_id,
            Conversation.participant_two_id == viewer_id,
        ),
        or_(
            Conversation.status.in_(["aktif", "permintaan"]),
            and_(Conversation.status == "ditolak", Conversation.initiator_id == viewer_id),
        ),
    )

    total_unread = (
        db.query(func.count(Message.message_id))
        .join(Conversation, Message.conversation_id == Conversation.conversation_id)
        .filter(
            visible_conv_filter,
            Message.sender_id != viewer_id,
            Message.is_deleted == False,  # noqa: E712
            Message.message_id > viewer_last_read_expr,
        )
        .scalar()
        or 0
    )

    pending_requests = (
        db.query(func.count(Conversation.conversation_id))
        .filter(
            or_(
                Conversation.participant_one_id == viewer_id,
                Conversation.participant_two_id == viewer_id,
            ),
            Conversation.status == "permintaan",
            Conversation.initiator_id != viewer_id,
        )
        .scalar()
        or 0
    )
    return int(total_unread), int(pending_requests)


def format_message_detail(
    msg: Message,
    viewer_id: int,
    ref_map: Dict[Tuple[str, int], Dict[str, Any]],
    active_reported_msg_ids: set[int],
) -> MessageDetailResponse:
    is_mine = int(msg.sender_id) == int(viewer_id)
    if msg.is_deleted:
        reason = msg.alasan_hapus or "Pesan ini telah dihapus oleh moderator"
        return MessageDetailResponse(
            message_id=msg.message_id,
            conversation_id=msg.conversation_id,
            sender_id=msg.sender_id,
            client_message_id=msg.client_message_id,
            isi="Pesan ini telah dihapus oleh moderator",
            attachment=None,
            is_deleted=True,
            deleted_reason_label=reason,
            is_mine=is_mine,
            can_report=False,
            reported_by_me=int(msg.message_id) in active_reported_msg_ids,
            created_at=msg.created_at,
        )

    attachment_brief = None
    if msg.attachment_type and msg.attachment_id is not None:
        hydrated = ref_map.get(
            (msg.attachment_type, int(msg.attachment_id)),
            {"title": "Konten tidak lagi tersedia", "subtitle": None, "is_unavailable": True},
        )
        attachment_brief = MessageAttachmentBrief(
            attachment_type=msg.attachment_type,
            attachment_id=int(msg.attachment_id),
            title=hydrated["title"],
            subtitle=hydrated.get("subtitle"),
            is_unavailable=hydrated["is_unavailable"],
        )

    reported_by_me = int(msg.message_id) in active_reported_msg_ids
    return MessageDetailResponse(
        message_id=msg.message_id,
        conversation_id=msg.conversation_id,
        sender_id=msg.sender_id,
        client_message_id=msg.client_message_id,
        isi=msg.isi,
        attachment=attachment_brief,
        is_deleted=False,
        deleted_reason_label=None,
        is_mine=is_mine,
        can_report=(not is_mine) and (not reported_by_me),
        reported_by_me=reported_by_me,
        created_at=msg.created_at,
    )


def hydrate_message_list(
    db: Session, viewer_id: int, messages: Sequence[Message]
) -> List[MessageDetailResponse]:
    if not messages:
        return []
    refs = [
        (m.attachment_type, m.attachment_id)
        for m in messages
        if not m.is_deleted and m.attachment_type and m.attachment_id is not None
    ]
    ref_map = batch_hydrate_dm_references(db, viewer_id, refs)
    msg_ids = [int(m.message_id) for m in messages]
    reported_ids = {
        int(mid)
        for (mid,) in db.query(Report.message_id)
        .filter(
            Report.pelapor_id == viewer_id,
            Report.message_id.in_(msg_ids),
            Report.status.in_(["baru", "diproses"]),
        )
        .all()
        if mid is not None
    }
    return [format_message_detail(m, viewer_id, ref_map, reported_ids) for m in messages]


def enforce_non_friend_dm_quota(db: Session, sender_id: int) -> None:
    since_24h = datetime.now(timezone.utc) - timedelta(hours=24)
    recent_requests = (
        db.query(func.count(Conversation.conversation_id))
        .filter(
            Conversation.initiator_id == sender_id,
            Conversation.status == "permintaan",
            Conversation.created_at >= since_24h,
        )
        .scalar()
        or 0
    )
    if recent_requests >= settings.DM_REQUEST_DAILY_LIMIT:
        raise RateLimitError(
            code="DM_REQUEST_QUOTA_EXCEEDED",
            detail="Batas maksimal pengiriman permintaan pesan baru (5 per 24 jam) telah tercapai.",
        )


def check_pair_not_blocked_for_dm(
    db: Session,
    viewer_id: int,
    target_id: int,
    for_direct_start: bool = False,
) -> None:
    """
    Zero-leakage DM block verification:
    - Target blocking viewer -> 404
    - Viewer blocking target on direct start -> 400; inside existing conversation -> 404 (neutral)
    """
    if is_target_blocking_viewer(db, viewer_id, target_id):
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan.")
    if is_viewer_blocking_target(db, viewer_id, target_id):
        if for_direct_start:
            raise InvalidInputError(
                code="USER_BLOCKED_BY_YOU",
                detail="Anda telah memblokir pengguna ini. Buka blokir terlebih dahulu untuk mengirim pesan.",
            )
        raise NotFoundError(code="CONVERSATION_NOT_FOUND", detail="Percakapan tidak ditemukan.")


def get_conversation_for_participant_or_404(
    db: Session,
    conversation_id: int,
    viewer_id: int,
    for_update: bool = False,
) -> Conversation:
    q = db.query(Conversation).filter(Conversation.conversation_id == conversation_id)
    if for_update:
        q = q.with_for_update()
    conv = q.first()
    if not conv or int(viewer_id) not in (int(conv.participant_one_id), int(conv.participant_two_id)):
        raise NotFoundError(code="CONVERSATION_NOT_FOUND", detail="Percakapan tidak ditemukan.")
    return conv


def upgrade_conversations_on_friendship_accept(
    db: Session, user_a_id: int, user_b_id: int
) -> None:
    """Upgrades any 'permintaan' or 'ditolak' conversation between new friends to 'aktif'."""
    low_id, high_id = canonical_pair(user_a_id, user_b_id)
    acquire_social_pair_lock(db, low_id, high_id)
    conv = (
        db.query(Conversation)
        .filter(
            Conversation.participant_one_id == low_id,
            Conversation.participant_two_id == high_id,
        )
        .with_for_update()
        .first()
    )
    if conv and conv.status in ("permintaan", "ditolak"):
        conv.status = "aktif"
        conv.declined_at = None
        conv.updated_at = datetime.now(timezone.utc)


def ensure_can_accept_or_decline(conv: Conversation, viewer_id: int) -> None:
    if conv.status != "permintaan" or int(conv.initiator_id) == int(viewer_id):
        if conv.status == "aktif":
            raise ConflictError(code="CONVERSATION_ALREADY_ACTIVE", detail="Percakapan sudah berstatus aktif.")
        raise ForbiddenError(
            code="FORBIDDEN_CONVERSATION_ACTION",
            detail="Hanya penerima permintaan pesan tertunda yang dapat menyetujui atau menolak.",
        )


def compute_remaining_cooldown_for_sender(conv: Conversation) -> int:
    return compute_dm_cooldown_remaining(conv.declined_at)
