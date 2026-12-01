import asyncio
import base64
import json
import logging
from datetime import datetime, timezone
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import can_moderate
from app.models.entities import ModerationRecord, Post, PostComment, Report, User
from app.schemas.comment import CommentAuthorResponse, CommentDetailResponse
from app.services.ai_engine.moderator import ContentModerator
from app.services.notification import create_notification

logger = logging.getLogger("campusfolio.comments")


def encode_comment_cursor(created_at: datetime, comment_id: int) -> str:
    payload = json.dumps({"t": created_at.isoformat(), "id": comment_id})
    return base64.urlsafe_b64encode(payload.encode()).decode()


def decode_comment_cursor(cursor: str) -> Optional[Tuple[datetime, int]]:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        data = json.loads(raw)
        return datetime.fromisoformat(data["t"]), int(data["id"])
    except Exception:
        return None


def compute_comment_role_badge(author: Optional[User], post_owner_id: int) -> Optional[str]:
    if not author:
        return None
    if author.role == "admin":
        return "Admin"
    if author.role == "moderator":
        return f"Kaprodi {author.jurusan}" if author.jurusan else "Kaprodi"
    if int(author.user_id) == int(post_owner_id):
        return "Pembuat Postingan"
    return None


def compute_deleted_reason_label(comment: PostComment) -> str:
    if comment.deleted_by_role == "owner":
        return "Komentar ini telah dihapus oleh penulis"
    if comment.deleted_by_role == "admin":
        return "Komentar ini telah dihapus oleh admin"
    return "Komentar ini telah dihapus oleh moderator"


def format_comment_detail(
    comment: PostComment,
    current_user: User,
    post: Post,
    replies_count: int = 0,
    replies: Optional[List[CommentDetailResponse]] = None,
) -> CommentDetailResponse:
    """
    Formats PostComment into CommentDetailResponse with fail-closed capabilities,
    anonymized public tombstones, status masking, and private moderation notes.
    """
    is_owner = int(current_user.user_id) == int(comment.user_id)
    author_jurusan = comment.user.jurusan if comment.user else None
    is_staff = can_moderate(current_user, author_jurusan)

    if comment.is_deleted:
        reason_label = compute_deleted_reason_label(comment)
        if not is_staff:
            return CommentDetailResponse(
                comment_id=comment.comment_id,
                post_id=comment.post_id,
                parent_comment_id=comment.parent_comment_id,
                user_id=None,
                author=None,
                isi=reason_label,
                status=None,
                is_deleted=True,
                deleted_by_role=comment.deleted_by_role,
                deleted_reason_label=reason_label,
                moderation_note=None,
                edited_at=comment.edited_at,
                created_at=comment.created_at,
                is_owner=False,
                can_reply=False,
                can_edit=False,
                can_delete=False,
                can_report=False,
                can_takedown=False,
                reported_by_me=False,
                replies_count=replies_count,
                replies=replies or [],
            )

        author_info = (
            CommentAuthorResponse(
                user_id=comment.user.user_id,
                nama=comment.user.nama,
                jurusan=comment.user.jurusan,
                angkatan=comment.user.angkatan,
                role=comment.user.role,
                role_badge=compute_comment_role_badge(comment.user, post.user_id),
            )
            if comment.user
            else None
        )
        return CommentDetailResponse(
            comment_id=comment.comment_id,
            post_id=comment.post_id,
            parent_comment_id=comment.parent_comment_id,
            user_id=comment.user_id,
            author=author_info,
            isi=comment.isi,
            status="dihapus",
            is_deleted=True,
            deleted_by_role=comment.deleted_by_role,
            deleted_reason_label=reason_label,
            moderation_note=comment.alasan_hapus,
            edited_at=comment.edited_at,
            created_at=comment.created_at,
            is_owner=is_owner,
            can_reply=False,
            can_edit=False,
            can_delete=False,
            can_report=False,
            can_takedown=False,
            reported_by_me=False,
            replies_count=replies_count,
            replies=replies or [],
        )

    display_status = comment.status
    if not (is_owner or is_staff) and display_status == "direview":
        display_status = "tayang"

    moderation_note = None
    if is_owner or is_staff:
        if comment.moderation_records:
            latest_rec = sorted(
                comment.moderation_records, key=lambda r: r.created_at, reverse=True
            )[0]
            moderation_note = (
                latest_rec.catatan_moderator
                or latest_rec.catatan_admin
                or latest_rec.penjelasan_ai
            )
        if not moderation_note:
            moderation_note = comment.alasan_hapus

    has_active_report = bool(
        comment.reports
        and any(
            int(r.pelapor_id) == int(current_user.user_id)
            and r.status in ("baru", "diproses")
            for r in comment.reports
        )
    )

    author_is_staff = comment.user.role in ("moderator", "admin") if comment.user else False
    is_interactive_comment = (
        (not post.is_deleted)
        and (post.status in ("tayang", "direview"))
        and (comment.status in ("tayang", "direview"))
    )

    can_reply = is_interactive_comment and (comment.parent_comment_id is None)
    can_edit = is_owner and (comment.status in ("tayang", "ditolak", "revisi"))
    can_delete = is_owner and (comment.status != "direview")
    can_takedown = is_staff and (current_user.role == "admin" or not author_is_staff)
    can_report = (not is_owner) and is_interactive_comment and (not has_active_report)

    author_info = (
        CommentAuthorResponse(
            user_id=comment.user.user_id,
            nama=comment.user.nama,
            jurusan=comment.user.jurusan,
            angkatan=comment.user.angkatan,
            role=comment.user.role,
            role_badge=compute_comment_role_badge(comment.user, post.user_id),
        )
        if comment.user
        else None
    )

    return CommentDetailResponse(
        comment_id=comment.comment_id,
        post_id=comment.post_id,
        parent_comment_id=comment.parent_comment_id,
        user_id=comment.user_id,
        author=author_info,
        isi=comment.isi,
        status=display_status,
        is_deleted=False,
        deleted_by_role=None,
        deleted_reason_label=None,
        moderation_note=moderation_note,
        edited_at=comment.edited_at,
        created_at=comment.created_at,
        is_owner=is_owner,
        can_reply=can_reply,
        can_edit=can_edit,
        can_delete=can_delete,
        can_report=can_report,
        can_takedown=can_takedown,
        reported_by_me=has_active_report,
        replies_count=replies_count,
        replies=replies or [],
    )


async def execute_comment_ai_prescreening(
    comment_id: int,
    content: str,
    moderator: ContentModerator,
) -> Tuple[str, Optional[str], Optional[str], Optional[float], Optional[str]]:
    """Executes AI-2 text classification outside DB locks with timeout protection."""
    try:
        result = await asyncio.wait_for(
            asyncio.to_thread(
                moderator.moderate_text,
                post_id=f"comment_{comment_id}",
                content=content,
            ),
            timeout=settings.AI_TIMEOUT_SECONDS,
        )
        label_ai = result.label
        kategori_ai = ", ".join(result.categories) if result.categories else None
        confidence = result.confidence
        penjelasan_ai = result.explanation

        if label_ai == "aman" and (confidence is not None and confidence >= settings.AI_SAFE_THRESHOLD):
            target_status = "tayang"
        else:
            target_status = "menunggu_review"
        return target_status, label_ai, kategori_ai, confidence, penjelasan_ai
    except asyncio.TimeoutError:
        logger.warning("AI moderation timed out for comment #%s", comment_id)
        return (
            "menunggu_review",
            None,
            "timeout",
            None,
            f"AI classification timed out (> {settings.AI_TIMEOUT_SECONDS}s); routed to human review.",
        )
    except Exception as exc:
        logger.exception("AI moderation failed unexpectedly for comment #%s: %s", comment_id, exc)
        return (
            "menunggu_review",
            None,
            "error",
            None,
            f"AI evaluation failed: {exc}; routed to human review.",
        )


def soft_delete_comment(
    db: Session,
    comment: PostComment,
    actor: User,
    alasan_hapus: str,
    is_staff_takedown: bool = False,
) -> PostComment:
    """
    Soft-deletes a comment safely (tombstone), resolves active reports on it,
    records staff moderation decision, and notifies relevant parties.
    """
    now = datetime.now(timezone.utc)
    if is_staff_takedown:
        actor_role_val = "admin" if actor.role == "admin" else "moderator"
    else:
        actor_role_val = "owner"

    open_reports = (
        db.query(Report.report_id, Report.pelapor_id)
        .filter(
            Report.comment_id == comment.comment_id,
            Report.status.in_(["baru", "diproses"]),
        )
        .all()
    )

    comment.is_deleted = True
    comment.status = "dihapus"
    comment.deleted_at = now
    comment.deleted_by = actor.user_id
    comment.deleted_by_role = actor_role_val
    comment.alasan_hapus = alasan_hapus

    catatan = (
        f"Komentar telah di-takedown oleh tim moderasi: {alasan_hapus}"
        if is_staff_takedown
        else "Komentar dihapus oleh penulis secara mandiri."
    )
    ditinjau = actor.user_id if is_staff_takedown else None

    if open_reports:
        db.query(Report).filter(
            Report.comment_id == comment.comment_id,
            Report.status.in_(["baru", "diproses"]),
        ).update(
            {
                Report.status: "selesai",
                Report.tindakan_diambil: "komentar_dihapus",
                Report.catatan_tinjauan: catatan,
                Report.resolved_at: now,
                Report.ditinjau_oleh: ditinjau,
            },
            synchronize_session="fetch",
        )
        for rep_id, pelapor_id in open_reports:
            create_notification(
                db=db,
                user_id=pelapor_id,
                jenis="laporan_selesai",
                judul="Laporan Komentar Selesai Ditinjau",
                isi="Laporan Anda terhadap sebuah komentar telah ditindaklanjuti oleh tim moderasi kampus.",
                ref_type="report",
                ref_id=rep_id,
            )

    if is_staff_takedown:
        mod_rec = ModerationRecord(
            target_type="comment",
            post_id=None,
            comment_id=comment.comment_id,
            content_snapshot=comment.isi,
            admin_id=actor.user_id if actor.role == "admin" else None,
            moderator_id=actor.user_id if actor.role == "moderator" else None,
            keputusan_admin="hapus_konten" if actor.role == "admin" else None,
            keputusan_moderator="hapus_konten" if actor.role == "moderator" else None,
            catatan_admin=alasan_hapus if actor.role == "admin" else None,
            catatan_moderator=alasan_hapus if actor.role == "moderator" else None,
            decided_at=now,
        )
        db.add(mod_rec)

        if int(actor.user_id) != int(comment.user_id):
            create_notification(
                db=db,
                user_id=comment.user_id,
                jenis="komentar_takedown",
                judul="Komentar Anda Telah Di-takedown",
                isi=f"Komentar Anda telah dihapus oleh tim moderasi kampus: {alasan_hapus}",
                tautan=f"/posts/{comment.post_id}",
                ref_type="comment",
                ref_id=comment.comment_id,
            )

    db.commit()
    db.refresh(comment)
    return comment


def notify_published_comment(
    db: Session,
    comment: PostComment,
    post: Post,
    actor: User,
    parent_comment: Optional[PostComment] = None,
) -> None:
    """Sends distinct notifications (ref_type='comment') when a comment becomes publicly visible."""
    notified_users = {int(actor.user_id)}

    if parent_comment and int(parent_comment.user_id) not in notified_users:
        create_notification(
            db=db,
            user_id=parent_comment.user_id,
            jenis="komentar_balasan",
            judul="Balasan Baru pada Komentar Anda",
            isi=f"{actor.nama} membalas komentar Anda: {comment.isi[:80]}",
            tautan=f"/posts/{post.post_id}",
            ref_type="comment",
            ref_id=comment.comment_id,
        )
        notified_users.add(int(parent_comment.user_id))

    if int(post.user_id) not in notified_users:
        create_notification(
            db=db,
            user_id=post.user_id,
            jenis="komentar_baru",
            judul="Komentar Baru pada Postingan Anda",
            isi=f"{actor.nama} mengomentari postingan Anda: {comment.isi[:80]}",
            tautan=f"/posts/{post.post_id}",
            ref_type="comment",
            ref_id=comment.comment_id,
        )
