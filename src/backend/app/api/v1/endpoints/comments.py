from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.database import get_db
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.core.security import can_moderate, get_current_user, require_roles
from app.models.entities import ModerationRecord, Post, PostComment, User
from app.schemas.comment import (
    CommentDetailResponse,
    CommentRepliesResponse,
    CommentTakedownRequest,
    CommentTakedownResponse,
    CommentUpdateRequest,
)
from app.services.ai_engine.moderator import ContentModerator, get_moderator_engine
from app.services.comments import (
    decode_comment_cursor,
    encode_comment_cursor,
    execute_comment_ai_prescreening,
    format_comment_detail,
    notify_published_comment,
    soft_delete_comment,
)
from app.services.visibility import (
    exclude_hidden,
    is_target_blocking_viewer,
    is_viewer_blocking_target,
)

router = APIRouter()


def _get_visible_comment_or_404(
    db: Session,
    comment_id: int,
    current_user: User,
    for_update: bool = False,
) -> tuple[PostComment, Post, bool]:
    query = (
        db.query(PostComment)
        .options(
            joinedload(PostComment.user),
            joinedload(PostComment.post).joinedload(Post.user),
            selectinload(PostComment.moderation_records),
            selectinload(PostComment.reports),
        )
        .filter(PostComment.comment_id == comment_id)
    )
    if for_update:
        query = query.with_for_update(of=PostComment)

    comment = query.first()
    if not comment or comment.is_deleted or not comment.post or comment.post.is_deleted:
        raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

    post = comment.post
    is_staff = can_moderate(current_user, comment.user.jurusan if comment.user else None)

    if not is_staff and (
        is_target_blocking_viewer(db, current_user.user_id, comment.user_id)
        or is_viewer_blocking_target(db, current_user.user_id, comment.user_id)
        or is_target_blocking_viewer(db, current_user.user_id, post.user_id)
        or is_viewer_blocking_target(db, current_user.user_id, post.user_id)
    ):
        raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

    return comment, post, is_staff


@router.get(
    "/{comment_id}/replies",
    response_model=CommentRepliesResponse,
    summary="Ambil Daftar Balasan Komentar Tingkat-1 (US-20)",
)
def get_comment_replies(
    comment_id: int,
    cursor: Optional[str] = Query(None, description="Opaque cursor pagination"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Daftar balasan komentar untuk satu komentar induk (maksimal kedalaman 1 tingkat)."""
    parent = (
        db.query(PostComment)
        .options(joinedload(PostComment.post).joinedload(Post.user), joinedload(PostComment.user))
        .filter(PostComment.comment_id == comment_id)
        .first()
    )
    if (
        not parent
        or not parent.post
        or parent.post.is_deleted
        or parent.parent_comment_id is not None
    ):
        raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

    post = parent.post
    is_post_owner = int(current_user.user_id) == int(post.user_id)
    is_staff = can_moderate(current_user, post.user.jurusan if post.user else None)

    if post.status not in ("tayang", "direview") and not (is_post_owner or is_staff):
        raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

    if not is_staff and (
        is_target_blocking_viewer(db, current_user.user_id, post.user_id)
        or is_viewer_blocking_target(db, current_user.user_id, post.user_id)
    ):
        raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

    if not parent.is_deleted and not is_staff and (
        is_target_blocking_viewer(db, current_user.user_id, parent.user_id)
        or is_viewer_blocking_target(db, current_user.user_id, parent.user_id)
    ):
        raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

    viewer_id = current_user.user_id
    rep_q = (
        db.query(PostComment)
        .options(
            joinedload(PostComment.user),
            selectinload(PostComment.moderation_records),
            selectinload(PostComment.reports),
        )
        .filter(
            PostComment.parent_comment_id == parent.comment_id,
            PostComment.is_deleted == False,  # noqa: E712
        )
    )
    if is_staff:
        rep_q = rep_q.filter(PostComment.status.in_(["tayang", "direview", "menunggu_review"]))
    else:
        rep_q = rep_q.filter(
            or_(
                PostComment.status.in_(["tayang", "direview"]),
                PostComment.user_id == viewer_id,
            )
        )
    rep_q = exclude_hidden(rep_q, viewer_id, PostComment.user_id)

    total = rep_q.count()
    if cursor:
        decoded = decode_comment_cursor(cursor)
        if decoded:
            c_time, c_id = decoded
            rep_q = rep_q.filter(
                or_(
                    PostComment.created_at > c_time,
                    and_(PostComment.created_at == c_time, PostComment.comment_id > c_id),
                )
            )

    batch = rep_q.order_by(PostComment.created_at.asc(), PostComment.comment_id.asc()).limit(limit + 1).all()
    has_more = len(batch) > limit
    rows = batch[:limit]
    next_cursor = (
        encode_comment_cursor(rows[-1].created_at, rows[-1].comment_id)
        if has_more and rows
        else None
    )

    return CommentRepliesResponse(
        comment_id=parent.comment_id,
        post_id=post.post_id,
        items=[format_comment_detail(r, current_user, post) for r in rows],
        total=total,
        has_more=has_more,
        next_cursor=next_cursor,
    )


@router.patch(
    "/{comment_id}",
    response_model=CommentDetailResponse,
    summary="Edit Komentar Sendiri (US-20)",
)
async def update_comment(
    comment_id: int,
    payload: CommentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    moderator: ContentModerator = Depends(get_moderator_engine),
):
    """Memperbarui isi komentar oleh pemilik asli dengan evaluasi ulang AI-2."""
    comment, post, _ = _get_visible_comment_or_404(db, comment_id, current_user)

    if int(comment.user_id) != int(current_user.user_id):
        raise ForbiddenError(
            code="FORBIDDEN_COMMENT_EDIT",
            detail="Anda hanya dapat mengedit komentar milik sendiri.",
        )
    if comment.status == "direview":
        raise ConflictError(
            code="CANNOT_EDIT_COMMENT_UNDER_REVIEW",
            detail="Komentar yang sedang dalam investigasi laporan tidak dapat diedit.",
        )
    if comment.status == "menunggu_review":
        raise ConflictError(
            code="COMMENT_PENDING_MODERATION",
            detail="Komentar sedang menunggu peninjauan staf dan belum dapat diedit.",
        )

    comment.isi = payload.isi
    comment.edited_at = datetime.now(timezone.utc)
    comment.status = "menunggu_review"
    db.commit()

    target_status, label_ai, kategori_ai, confidence, penjelasan_ai = (
        await execute_comment_ai_prescreening(
            comment_id=comment.comment_id,
            content=payload.isi,
            moderator=moderator,
        )
    )

    refreshed = (
        db.query(PostComment)
        .options(
            joinedload(PostComment.user),
            joinedload(PostComment.post).joinedload(Post.user),
            selectinload(PostComment.moderation_records),
            selectinload(PostComment.reports),
        )
        .filter(PostComment.comment_id == comment_id)
        .first()
    )
    refreshed.status = target_status
    db.add(
        ModerationRecord(
            target_type="comment",
            post_id=None,
            comment_id=refreshed.comment_id,
            content_snapshot=refreshed.isi,
            label_ai=label_ai,
            kategori_ai=kategori_ai,
            confidence=confidence,
            penjelasan_ai=penjelasan_ai,
        )
    )
    if target_status == "tayang":
        parent = (
            db.query(PostComment).filter(PostComment.comment_id == refreshed.parent_comment_id).first()
            if refreshed.parent_comment_id
            else None
        )
        notify_published_comment(db, refreshed, refreshed.post, current_user, parent)

    db.commit()
    db.refresh(refreshed)
    return format_comment_detail(refreshed, current_user, refreshed.post)


@router.delete(
    "/{comment_id}",
    status_code=status.HTTP_200_OK,
    summary="Hapus Komentar Mandiri dengan Tombstone (US-20)",
)
def delete_comment(
    comment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Soft-delete komentar milik sendiri dengan menjaga keterbacaan balasan (tombstone)."""
    comment, _, _ = _get_visible_comment_or_404(db, comment_id, current_user, for_update=True)

    if int(comment.user_id) != int(current_user.user_id):
        raise ForbiddenError(
            code="FORBIDDEN_COMMENT_DELETE",
            detail="Anda hanya dapat menghapus komentar milik sendiri.",
        )
    if comment.status == "direview":
        raise ConflictError(
            code="CANNOT_DELETE_COMMENT_UNDER_INVESTIGATION",
            detail="Komentar yang sedang dalam investigasi laporan tidak dapat dihapus.",
        )

    soft_delete_comment(
        db=db,
        comment=comment,
        actor=current_user,
        alasan_hapus="Dihapus oleh penulis",
        is_staff_takedown=False,
    )
    return {"message": "Komentar berhasil dihapus.", "comment_id": comment.comment_id}


@router.post(
    "/{comment_id}/takedown",
    response_model=CommentTakedownResponse,
    summary="Takedown Komentar oleh Kaprodi/Admin (US-21)",
)
def takedown_comment(
    comment_id: int,
    payload: CommentTakedownRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("moderator", "admin")),
):
    """Menonaktifkan komentar melanggar (soft-delete staf) dengan yurisdiksi prodi & log audit."""
    comment, _, _ = _get_visible_comment_or_404(db, comment_id, current_user, for_update=True)

    author_jurusan = comment.user.jurusan if comment.user else None
    if not can_moderate(current_user, author_jurusan):
        raise ForbiddenError(
            code="FORBIDDEN_TAKEDOWN",
            detail="Anda tidak memiliki izin men-takedown komentar dari program studi ini.",
        )
    if comment.user and comment.user.role in ("moderator", "admin") and current_user.role != "admin":
        raise ForbiddenError(
            code="CANNOT_TAKEDOWN_STAFF",
            detail="Hanya Administrator Kampus yang berwenang men-takedown komentar staf/dosen.",
        )

    soft_delete_comment(
        db=db,
        comment=comment,
        actor=current_user,
        alasan_hapus=payload.alasan_hapus,
        is_staff_takedown=True,
    )
    return CommentTakedownResponse(
        message="Komentar berhasil di-takedown.",
        comment_id=comment.comment_id,
        post_id=comment.post_id,
        status=comment.status,
    )
