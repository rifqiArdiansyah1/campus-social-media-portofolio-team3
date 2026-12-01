import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.entities import Notification

logger = logging.getLogger(__name__)


def create_notification(
    db: Session,
    user_id: int,
    jenis: str,
    judul: str,
    isi: str,
    tautan: Optional[str] = None,
    ref_type: Optional[str] = None,
    ref_id: Optional[int] = None,
) -> Optional[Notification]:
    """
    Create a notification with idempotent savepoint deduplication and internal link validation.
    Uses begin_nested() so an IntegrityError never rolls back uncommitted outer work.
    """
    if tautan and not tautan.startswith("/"):
        logger.warning("Invalid external tautan rejected for notification: %s", tautan)
        tautan = None

    notif = Notification(
        user_id=user_id,
        jenis=jenis,
        judul=judul,
        isi=isi,
        tautan=tautan,
        ref_type=ref_type,
        ref_id=ref_id,
        is_read=False,
    )
    try:
        with db.begin_nested():
            db.add(notif)
            db.flush()
        return notif
    except IntegrityError:
        # Idempotency conflict via uq_notifications_ref: already notified
        return None


def upsert_like_notification(
    db: Session,
    post_owner_id: int,
    post_id: int,
    actor_nama: str,
    total_likes: int,
) -> Optional[Notification]:
    """
    Upserts a single aggregated 'post_disukai' notification per post (ref_type='post', ref_id=post_id)
    matching uq_notifications_ref without swallowing subsequent like updates.
    """
    if total_likes <= 1:
        isi = f"{actor_nama} menyukai postingan Anda."
    else:
        isi = f"{actor_nama} dan {total_likes - 1} orang lainnya menyukai postingan Anda."

    existing = (
        db.query(Notification)
        .filter(
            Notification.user_id == post_owner_id,
            Notification.jenis == "post_disukai",
            Notification.ref_type == "post",
            Notification.ref_id == post_id,
        )
        .first()
    )
    if existing:
        existing.judul = "Postingan Anda Disukai"
        existing.isi = isi
        existing.tautan = f"/posts/{post_id}"
        existing.is_read = False
        existing.created_at = datetime.now(timezone.utc)
        return existing

    notif = create_notification(
        db=db,
        user_id=post_owner_id,
        jenis="post_disukai",
        judul="Postingan Anda Disukai",
        isi=isi,
        tautan=f"/posts/{post_id}",
        ref_type="post",
        ref_id=post_id,
    )
    if notif is None:
        # Handle concurrent insert race via re-query
        existing = (
            db.query(Notification)
            .filter(
                Notification.user_id == post_owner_id,
                Notification.jenis == "post_disukai",
                Notification.ref_type == "post",
                Notification.ref_id == post_id,
            )
            .first()
        )
        if existing:
            existing.judul = "Postingan Anda Disukai"
            existing.isi = isi
            existing.is_read = False
            existing.created_at = datetime.now(timezone.utc)
            return existing
    return notif
