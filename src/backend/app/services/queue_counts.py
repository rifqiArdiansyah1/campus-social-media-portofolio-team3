import logging
from typing import Dict

from sqlalchemy import func
from sqlalchemy.orm import Session, aliased

from app.core.security import apply_moderation_scope
from app.models.entities import (
    PortfolioItem,
    Post,
    PostComment,
    Report,
    User,
)

logger = logging.getLogger(__name__)


def get_staff_queue_counts(db: Session, current_user: User) -> Dict[str, int]:
    """
    Computes queue metrics for moderation and reviews with department scoping.
    Shared implementation across M08 (GET /moderation/summary) and M11 (GET /dashboard/summary).
    """
    # 1. Post menunggu review
    post_q = (
        db.query(func.count(Post.post_id))
        .join(User, Post.user_id == User.user_id)
        .filter(
            Post.is_deleted == False,  # noqa: E712
            Post.status.in_(["menunggu_review", "direview"]),
        )
    )
    post_q = apply_moderation_scope(post_q, User, current_user)
    post_menunggu = post_q.scalar() or 0

    # 2. Komentar menunggu review
    comment_q = (
        db.query(func.count(PostComment.comment_id))
        .join(User, PostComment.user_id == User.user_id)
        .join(Post, PostComment.post_id == Post.post_id)
        .filter(
            PostComment.is_deleted == False,  # noqa: E712
            Post.is_deleted == False,  # noqa: E712
            PostComment.status.in_(["menunggu_review", "direview"]),
        )
    )
    comment_q = apply_moderation_scope(comment_q, User, current_user)
    comment_menunggu = comment_q.scalar() or 0

    # 3. Laporan aktif (post + comment + message) dalam yurisdiksi
    post_rep_q = (
        db.query(func.count(func.distinct(Report.post_id)))
        .join(Post, Report.post_id == Post.post_id)
        .join(User, Post.user_id == User.user_id)
        .filter(
            Report.target_type == "post",
            Report.post_id.isnot(None),
            Post.is_deleted == False,  # noqa: E712
            Report.status.in_(["baru", "diproses"]),
        )
    )
    post_rep_q = apply_moderation_scope(post_rep_q, User, current_user)
    post_reports = post_rep_q.scalar() or 0

    comment_rep_q = (
        db.query(func.count(func.distinct(Report.comment_id)))
        .join(PostComment, Report.comment_id == PostComment.comment_id)
        .join(User, PostComment.user_id == User.user_id)
        .filter(
            Report.target_type == "comment",
            Report.comment_id.isnot(None),
            PostComment.is_deleted == False,  # noqa: E712
            Report.status.in_(["baru", "diproses"]),
        )
    )
    comment_rep_q = apply_moderation_scope(comment_rep_q, User, current_user)
    comment_reports = comment_rep_q.scalar() or 0

    reported_u = aliased(User)
    if current_user.role == "admin":
        msg_reports = (
            db.query(func.count(func.distinct(Report.message_id)))
            .filter(
                Report.target_type == "message",
                Report.message_id.isnot(None),
                Report.status.in_(["baru", "diproses"]),
            )
            .scalar()
            or 0
        )
    elif current_user.role == "moderator" and current_user.jurusan:
        msg_rep_q = (
            db.query(func.count(func.distinct(Report.message_id)))
            .join(reported_u, Report.reported_user_id == reported_u.user_id)
            .filter(
                Report.target_type == "message",
                Report.message_id.isnot(None),
                Report.status.in_(["baru", "diproses"]),
            )
        )
        msg_rep_q = apply_moderation_scope(msg_rep_q, reported_u, current_user)
        msg_reports = msg_rep_q.scalar() or 0
    else:
        msg_reports = 0

    laporan_baru = int(post_reports) + int(comment_reports) + int(msg_reports)

    # 4. Portofolio menunggu review
    port_q = (
        db.query(func.count(PortfolioItem.portfolio_id))
        .join(User, PortfolioItem.user_id == User.user_id)
        .filter(PortfolioItem.status_verifikasi == "menunggu_review")
    )
    port_q = apply_moderation_scope(port_q, User, current_user)
    portofolio_menunggu = port_q.scalar() or 0

    return {
        "post_menunggu": int(post_menunggu),
        "comment_menunggu": int(comment_menunggu),
        "laporan_baru": laporan_baru,
        "portofolio_menunggu": int(portofolio_menunggu),
    }
