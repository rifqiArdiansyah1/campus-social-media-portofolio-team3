import asyncio
import base64
import json
import logging
import os
from datetime import datetime
from typing import Literal, Optional, Tuple
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import and_, false, func, or_
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, aliased, joinedload, selectinload

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from app.core.security import can_moderate, get_current_user
from app.models.entities import (
    Friendship,
    ModerationRecord,
    Post,
    PostComment,
    PostLike,
    PostSkill,
    Report,
    Skill,
    User,
)
from app.schemas.comment import (
    CommentCreateRequest,
    CommentDetailResponse,
    CommentThreadResponse,
)
from app.schemas.like import (
    PostLikerItemResponse,
    PostLikerListResponse,
    PostLikeStatusResponse,
)
from app.schemas.post import (
    PostAuthorResponse,
    PostCreate,
    PostDetailResponse,
    PostFeedResponse,
    PostRestoreRequest,
    PostSkillTagResponse,
    PostTakedownRequest,
    PostUpdate,
)
from app.services.ai_engine.moderator import ContentModerator, get_moderator_engine
from app.services.collaboration import batch_post_social_stats
from app.services.comments import (
    decode_comment_cursor,
    encode_comment_cursor,
    execute_comment_ai_prescreening,
    format_comment_detail,
    notify_published_comment,
)
from app.services.notification import create_notification, upsert_like_notification
from app.services.storage import storage_service
from app.services.visibility import (
    exclude_hidden,
    is_target_blocking_viewer,
    is_viewer_blocking_target,
    is_visible,
)

logger = logging.getLogger("campusfolio.posts")
router = APIRouter()


# ============================================================================
# HELPER FUNCTIONS
# ============================================================================

def encode_cursor(created_at: datetime, post_id: int) -> str:
    """Encodes created_at and post_id into an opaque URL-safe base64 string."""
    payload = json.dumps({"t": created_at.isoformat(), "id": post_id})
    return base64.urlsafe_b64encode(payload.encode()).decode()


def decode_cursor(cursor_str: str) -> Optional[Tuple[datetime, int]]:
    """Decodes opaque URL-safe base64 cursor string into (created_at, post_id)."""
    try:
        raw = base64.urlsafe_b64decode(cursor_str.encode()).decode()
        data = json.loads(raw)
        dt = datetime.fromisoformat(data["t"])
        if dt.tzinfo is not None:
            dt = dt.replace(tzinfo=None)
        return dt, int(data["id"])
    except Exception:
        return None


def validate_and_canonicalize_image_path(gambar_url: Optional[str], user_id: int) -> Optional[str]:
    """
    Validates image path or URL ownership and prevents hotlinking external domains.
    Canonicalizes to the relative path within post-images bucket (e.g. '{user_id}/{uuid}.jpg').
    """
    if not gambar_url:
        return None

    cleaned = gambar_url.strip()
    if not cleaned:
        return None

    expected_prefix = f"{user_id}/"

    # If it's a full URL
    if cleaned.startswith("http://") or cleaned.startswith("https://"):
        parsed = urlparse(cleaned)
        # Check against allowed storage paths
        path_parts = parsed.path.split(f"/{settings.POST_IMAGES_BUCKET}/")
        if len(path_parts) > 1:
            rel_path = path_parts[1].lstrip("/")
        elif f"/static/{settings.POST_IMAGES_BUCKET}/" in parsed.path:
            rel_path = parsed.path.split(f"/static/{settings.POST_IMAGES_BUCKET}/")[1].lstrip("/")
        else:
            raise InvalidInputError(
                code="INVALID_IMAGE_OWNERSHIP",
                detail="URL gambar harus berasal dari penyimpanan resmi CampusFolio bucket post-images.",
            )

        norm_path = os.path.normpath(rel_path).replace("\\", "/")
        if ".." in norm_path.split("/") or not norm_path.startswith(expected_prefix):
            raise InvalidInputError(
                code="INVALID_IMAGE_OWNERSHIP",
                detail="Anda hanya dapat menggunakan foto yang diunggah oleh akun Anda sendiri.",
            )
        return norm_path

    # If it's already a relative path
    rel_path = cleaned.lstrip("/")
    norm_path = os.path.normpath(rel_path).replace("\\", "/")
    if ".." in norm_path.split("/") or not norm_path.startswith(expected_prefix):
        raise InvalidInputError(
            code="INVALID_IMAGE_OWNERSHIP",
            detail="Path gambar tidak valid atau bukan milik akun Anda.",
        )
    return norm_path


def build_image_public_url(path: Optional[str]) -> Optional[str]:
    """Generates a full public URL for an image path."""
    if not path:
        return None
    if path.startswith("http://") or path.startswith("https://"):
        return path
    return storage_service.get_public_url(settings.POST_IMAGES_BUCKET, path)


def format_post_detail(
    post: Post,
    current_user: User,
    social_stats: Optional[dict] = None,
    is_author_blocked: bool = False,
) -> PostDetailResponse:
    """
    Formats a Post model into PostDetailResponse.
    Implements status masking and moderation notes privacy protection.
    """
    is_owner = (current_user.user_id == post.user_id)
    is_staff = can_moderate(current_user, post.user.jurusan if post.user else None)

    # 1. Status Masking for public viewers:
    # If a post has status 'direview' (currently reported), mask as 'tayang' for general public
    display_status = post.status
    if not (is_owner or is_staff) and display_status == "direview":
        display_status = "tayang"

    # 2. Moderation Note & AI Explanation Privacy:
    # Only owner or authorized staff can view the moderation note
    moderation_note = None
    if is_owner or is_staff:
        if post.moderation_records:
            # Sort by created_at descending to get the latest record
            latest_rec = sorted(post.moderation_records, key=lambda r: r.created_at, reverse=True)[0]
            moderation_note = (
                latest_rec.catatan_moderator
                or latest_rec.catatan_admin
                or latest_rec.penjelasan_ai
            )

    # 3. Action permissions
    has_active_report = False
    if post.reports:
        has_active_report = any(
            r.pelapor_id == current_user.user_id and r.status in ("baru", "diproses")
            for r in post.reports
        )

    author_is_staff = post.user.role in ("moderator", "admin") if post.user else False
    can_edit = is_owner and (post.status in ("draft", "revisi", "ditolak"))
    can_takedown = is_staff and not post.is_deleted and (current_user.role == "admin" or not author_is_staff)
    can_report = not is_owner and not post.is_deleted and not has_active_report
    is_interactive_post = (not post.is_deleted) and (post.status in ("tayang", "direview"))
    can_like = is_interactive_post
    can_comment = is_interactive_post
    can_message_author = (
        (not is_owner)
        and (not post.is_deleted)
        and (not is_author_blocked)
        and (current_user.role == "mahasiswa")
        and (not author_is_staff)
    )

    # 4. Author detail
    author_info = PostAuthorResponse(
        user_id=post.user.user_id,
        nama=post.user.nama,
        jurusan=post.user.jurusan,
        angkatan=post.user.angkatan,
        role=post.user.role,
    )

    # 5. Skills tags
    skill_tags = [
        PostSkillTagResponse(
            skill_id=ps.skill.skill_id,
            nama=ps.skill.nama,
            tipe=ps.skill.tipe,
        )
        for ps in post.skills
        if ps.skill is not None
    ]

    stats = social_stats or {}
    return PostDetailResponse(
        post_id=post.post_id,
        user_id=post.user_id,
        author=author_info,
        isi=post.isi,
        gambar_url=build_image_public_url(post.gambar_url),
        tipe=post.tipe,
        status=display_status,
        is_deleted=post.is_deleted,
        created_at=post.created_at,
        skills=skill_tags,
        moderation_note=moderation_note,
        is_owner=is_owner,
        can_takedown=can_takedown,
        can_report=can_report,
        can_edit=can_edit,
        reported_by_me=has_active_report,
        likes_count=stats.get("likes_count", 0),
        comments_count=stats.get("comments_count", 0),
        is_liked=stats.get("is_liked", False),
        can_like=can_like,
        can_comment=can_comment,
        can_message_author=can_message_author,
    )


async def execute_ai_prescreening(
    post_id: int,
    content: str,
    moderator: ContentModerator,
) -> Tuple[str, Optional[str], Optional[str], Optional[float], Optional[str]]:
    """
    Executes AI text classification outside of DB transactions with timeout protection.
    Returns: (target_status, label_ai, kategori_ai, confidence, penjelasan_ai)
    """
    try:
        # Run synchronous moderate_text in async thread pool with timeout
        result = await asyncio.wait_for(
            asyncio.to_thread(moderator.moderate_text, post_id=str(post_id), content=content),
            timeout=settings.AI_TIMEOUT_SECONDS,
        )

        label_ai = result.label
        kategori_ai = ", ".join(result.categories) if result.categories else None
        confidence = result.confidence
        penjelasan_ai = result.explanation

        # Decision threshold check (AD-01)
        if label_ai == "aman" and (confidence is not None and confidence >= settings.AI_SAFE_THRESHOLD):
            target_status = "tayang"
        else:
            target_status = "menunggu_review"

        return target_status, label_ai, kategori_ai, confidence, penjelasan_ai

    except asyncio.TimeoutError:
        logger.warning(f"AI moderation timed out for post #{post_id} after {settings.AI_TIMEOUT_SECONDS}s.")
        return (
            "menunggu_review",
            None,
            "timeout",
            None,
            f"AI classification timed out (> {settings.AI_TIMEOUT_SECONDS}s); routed to human review.",
        )
    except Exception as exc:
        logger.exception(f"AI moderation failed unexpectedly for post #{post_id}: {exc}")
        return (
            "menunggu_review",
            None,
            "error",
            None,
            f"AI evaluation failed: {exc}; routed to human review.",
        )


# ============================================================================
# ENDPOINTS
# ============================================================================

@router.post(
    "",
    response_model=PostDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Buat Postingan Baru dengan Moderasi Otomatis AI (AD-01)",
)
async def create_post(
    payload: PostCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    moderator: ContentModerator = Depends(get_moderator_engine),
):
    # 1. Validate image ownership & canonicalize path
    canonical_image_path = validate_and_canonicalize_image_path(
        payload.gambar_url, current_user.user_id
    )

    # 2. Validate skill IDs existence in DB
    valid_skills = []
    if payload.skill_ids:
        valid_skills = db.query(Skill).filter(Skill.skill_id.in_(payload.skill_ids)).all()
        if len(valid_skills) != len(payload.skill_ids):
            found_ids = {s.skill_id for s in valid_skills}
            missing = set(payload.skill_ids) - found_ids
            raise InvalidInputError(
                code="INVALID_SKILL_ID",
                detail=f"Tag keahlian dengan ID {list(missing)} tidak ditemukan.",
            )

    # -------------------------------------------------------------------------
    # PHASE 1: Save Initial Post as 'draft' and Release DB Connection
    # -------------------------------------------------------------------------
    new_post = Post(
        user_id=current_user.user_id,
        isi=payload.isi,
        gambar_url=canonical_image_path,
        tipe=payload.tipe,
        status="draft",
    )
    db.add(new_post)
    db.flush()  # Generate post_id

    # Associate post skills
    for skill in valid_skills:
        db.add(PostSkill(post_id=new_post.post_id, skill_id=skill.skill_id))

    db.commit()
    db.refresh(new_post)
    post_id = new_post.post_id

    # -------------------------------------------------------------------------
    # PHASE 2: Execute AI Pre-screening Outside DB Transaction
    # -------------------------------------------------------------------------
    target_status, label_ai, kategori_ai, confidence, penjelasan_ai = await execute_ai_prescreening(
        post_id=post_id,
        content=new_post.isi,
        moderator=moderator,
    )

    # -------------------------------------------------------------------------
    # PHASE 3: Update Post Status and Record Audit Trail
    # -------------------------------------------------------------------------
    post = db.query(Post).filter(Post.post_id == post_id).first()
    if not post:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

    post.status = target_status

    mod_record = ModerationRecord(
        post_id=post.post_id,
        label_ai=label_ai,
        kategori_ai=kategori_ai,
        confidence=confidence,
        penjelasan_ai=penjelasan_ai,
    )
    db.add(mod_record)
    db.commit()
    db.refresh(post)

    return format_post_detail(post, current_user)


@router.get(
    "/me",
    response_model=PostFeedResponse,
    summary="Ambil Seluruh Postingan Milik Sendiri (Draft, Menunggu Review, Tayang, Revisi)",
)
def get_my_posts(
    limit: int = Query(10, ge=1, le=50, description="Jumlah postingan per halaman"),
    cursor: Optional[str] = Query(None, description="Opaque cursor untuk pagination"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        db.query(Post)
        .options(
            joinedload(Post.user),
            selectinload(Post.skills).joinedload(PostSkill.skill),
            selectinload(Post.moderation_records),
            selectinload(Post.reports),
        )
        .filter(
            Post.user_id == current_user.user_id,
            Post.is_deleted == False,  # noqa: E712
        )
    )

    # Apply keyset pagination if cursor provided
    if cursor:
        decoded = decode_cursor(cursor)
        if decoded:
            cursor_time, cursor_id = decoded
            query = query.filter(
                or_(
                    Post.created_at < cursor_time,
                    and_(Post.created_at == cursor_time, Post.post_id < cursor_id),
                )
            )

    query = query.order_by(Post.created_at.desc(), Post.post_id.desc())
    posts_batch = query.limit(limit + 1).all()

    has_more = len(posts_batch) > limit
    items_to_return = posts_batch[:limit]

    next_cursor = None
    if has_more and items_to_return:
        last_item = items_to_return[-1]
        next_cursor = encode_cursor(last_item.created_at, last_item.post_id)

    stats_map = batch_post_social_stats(
        db, current_user.user_id, [p.post_id for p in items_to_return]
    )
    formatted_items = [
        format_post_detail(p, current_user, social_stats=stats_map.get(p.post_id))
        for p in items_to_return
    ]

    return PostFeedResponse(
        items=formatted_items,
        has_more=has_more,
        next_cursor=next_cursor,
    )


@router.get(
    "",
    response_model=PostFeedResponse,
    summary="Linimasa Feed Postingan Kampus (Keyset Pagination & Scope Filtering)",
)
def get_posts_feed(
    scope: Literal["all", "friends", "recruiting", "prodi"] = Query("all", description="Cakupan linimasa"),
    skill_id: Optional[int] = Query(None, description="Filter berdasarkan ID keahlian"),
    limit: int = Query(10, ge=1, le=50, description="Batas jumlah item"),
    cursor: Optional[str] = Query(None, description="Opaque keyset cursor untuk navigasi"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    viewer_id = current_user.user_id

    # 1. Base Query: Public visible posts (status 'tayang' or 'direview') and not deleted
    query = (
        db.query(Post)
        .options(
            joinedload(Post.user),
            selectinload(Post.skills).joinedload(PostSkill.skill),
            selectinload(Post.moderation_records),
            selectinload(Post.reports),
        )
        .filter(
            Post.is_deleted == False,  # noqa: E712
            Post.status.in_(["tayang", "direview"]),
        )
    )

    # 2. Mutual Block Exclusion using NOT EXISTS via exclude_hidden helper
    query = exclude_hidden(query, viewer_id, Post.user_id)

    # 3. Scope Filtering
    if scope == "recruiting":
        query = query.filter(Post.tipe == "cari_anggota")
    elif scope == "friends":
        # Two-way friendship check: status must be 'diterima'
        friend_subquery = (
            db.query(Friendship.friendship_id)
            .filter(
                Friendship.status == "diterima",
                or_(
                    and_(Friendship.requester_id == viewer_id, Friendship.addressee_id == Post.user_id),
                    and_(Friendship.addressee_id == viewer_id, Friendship.requester_id == Post.user_id),
                ),
            )
        )
        # Include friends' posts OR current user's own posts
        query = query.filter(or_(Post.user_id == viewer_id, friend_subquery.exists()))
    elif scope == "prodi":
        if current_user.jurusan:
            query = query.join(User, Post.user_id == User.user_id).filter(
                func.lower(func.trim(User.jurusan)) == current_user.jurusan.strip().lower()
            )
        else:
            query = query.filter(false())

    # 4. Optional Skill Filter
    if skill_id is not None:
        query = query.join(PostSkill, Post.post_id == PostSkill.post_id).filter(
            PostSkill.skill_id == skill_id
        )

    # 5. Keyset Cursor Filter (created_at DESC, post_id DESC)
    if cursor:
        decoded = decode_cursor(cursor)
        if decoded:
            cursor_time, cursor_id = decoded
            query = query.filter(
                or_(
                    Post.created_at < cursor_time,
                    and_(Post.created_at == cursor_time, Post.post_id < cursor_id),
                )
            )

    query = query.order_by(Post.created_at.desc(), Post.post_id.desc())
    posts_batch = query.limit(limit + 1).all()

    has_more = len(posts_batch) > limit
    items_to_return = posts_batch[:limit]

    next_cursor = None
    if has_more and items_to_return:
        last_item = items_to_return[-1]
        next_cursor = encode_cursor(last_item.created_at, last_item.post_id)

    stats_map = batch_post_social_stats(
        db, current_user.user_id, [p.post_id for p in items_to_return]
    )
    formatted_items = [
        format_post_detail(p, current_user, social_stats=stats_map.get(p.post_id))
        for p in items_to_return
    ]

    return PostFeedResponse(
        items=formatted_items,
        has_more=has_more,
        next_cursor=next_cursor,
    )


def _get_visible_post(
    db: Session,
    post_id: int,
    current_user: User,
    require_interactive: bool = False,
) -> Tuple[Post, bool, bool, bool]:
    """
    Loads a non-deleted Post and enforces mutual block anti-leak & visibility guards.
    Returns (post, is_owner, is_staff, is_author_blocked).
    """
    post = (
        db.query(Post)
        .options(
            joinedload(Post.user),
            selectinload(Post.skills).joinedload(PostSkill.skill),
            selectinload(Post.moderation_records),
            selectinload(Post.reports),
        )
        .filter(Post.post_id == post_id, Post.is_deleted == False)  # noqa: E712
        .first()
    )
    if not post:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

    is_owner = int(current_user.user_id) == int(post.user_id)
    is_staff = can_moderate(current_user, post.user.jurusan if post.user else None)
    is_blocked = is_target_blocking_viewer(
        db, current_user.user_id, post.user_id
    ) or is_viewer_blocking_target(db, current_user.user_id, post.user_id)

    if not is_staff and is_blocked:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

    is_public_status = post.status in ("tayang", "direview")
    if not is_public_status:
        if not (is_owner or is_staff):
            raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")
        if require_interactive:
            raise ConflictError(
                code="POST_NOT_INTERACTIVE",
                detail="Interaksi tidak tersedia untuk postingan yang belum tayang.",
            )

    return post, is_owner, is_staff, is_blocked


@router.get(
    "/{id}",
    response_model=PostDetailResponse,
    summary="Ambil Detail Satu Postingan",
)
def get_post_detail(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post, _, _, is_blocked = _get_visible_post(db, id, current_user)
    stats_map = batch_post_social_stats(db, current_user.user_id, [post.post_id])
    return format_post_detail(
        post,
        current_user,
        social_stats=stats_map.get(post.post_id),
        is_author_blocked=is_blocked,
    )


@router.patch(
    "/{id}",
    response_model=PostDetailResponse,
    summary="Perbarui Postingan (Hanya untuk Status Draft, Revisi, atau Ditolak)",
)
async def update_post(
    id: int,
    payload: PostUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    moderator: ContentModerator = Depends(get_moderator_engine),
):
    post = db.query(Post).filter(Post.post_id == id, Post.is_deleted == False).first()  # noqa: E712
    if not post:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

    # 1. Author-only permission
    if post.user_id != current_user.user_id:
        raise ForbiddenError(code="FORBIDDEN_POST_EDIT", detail="Anda tidak memiliki izin mengedit postingan ini.")

    # 2. Status guard: only draft, revisi, or ditolak can be updated
    if post.status == "direview":
        raise ConflictError(
            code="CANNOT_EDIT_POST_UNDER_REVIEW",
            detail="Postingan yang sedang dalam peninjauan moderasi tidak dapat diedit.",
        )
    if post.status in ("tayang", "menunggu_review", "dihapus"):
        raise ConflictError(
            code="POST_STATE_CONFLICT",
            detail=f"Postingan dengan status '{post.status}' tidak dapat diedit.",
        )

    # 3. Update text content
    if payload.isi is not None:
        post.isi = payload.isi

    # 4. Update image
    if payload.gambar_url is not None:
        post.gambar_url = validate_and_canonicalize_image_path(
            payload.gambar_url, current_user.user_id
        )

    # 5. Update type
    if payload.tipe is not None:
        post.tipe = payload.tipe

    # 6. Update skills if provided
    if payload.skill_ids is not None:
        if post.tipe == "cari_anggota" and len(payload.skill_ids) == 0:
            raise InvalidInputError(
                code="SKILL_REQUIRED_FOR_RECRUITMENT",
                detail="Postingan rekrutmen tim wajib menyertakan minimal 1 tag keahlian.",
            )

        valid_skills = db.query(Skill).filter(Skill.skill_id.in_(payload.skill_ids)).all()
        if len(valid_skills) != len(payload.skill_ids):
            found_ids = {s.skill_id for s in valid_skills}
            missing = set(payload.skill_ids) - found_ids
            raise InvalidInputError(
                code="INVALID_SKILL_ID",
                detail=f"Tag keahlian dengan ID {list(missing)} tidak ditemukan.",
            )

        # Clear old post skills and re-add
        db.query(PostSkill).filter(PostSkill.post_id == post.post_id).delete()
        for skill in valid_skills:
            db.add(PostSkill(post_id=post.post_id, skill_id=skill.skill_id))

    # Commit phase 1 changes as draft before re-running AI
    post.status = "draft"
    db.commit()
    db.refresh(post)

    # Re-run AI Pre-screening
    target_status, label_ai, kategori_ai, confidence, penjelasan_ai = await execute_ai_prescreening(
        post_id=post.post_id,
        content=post.isi,
        moderator=moderator,
    )

    post.status = target_status
    mod_record = ModerationRecord(
        post_id=post.post_id,
        label_ai=label_ai,
        kategori_ai=kategori_ai,
        confidence=confidence,
        penjelasan_ai=penjelasan_ai,
    )
    db.add(mod_record)
    db.commit()
    db.refresh(post)

    return format_post_detail(post, current_user)



def soft_delete_post(
    db: Session,
    post: Post,
    actor: Optional[User],
    alasan_hapus: str,
    is_staff_takedown: bool = True,
) -> Post:
    """
    Unified soft-delete helper used across:
    1. Staff Takedown from Report / Post (/posts/{id}/takedown)
    2. Staff Moderation Decision hapus_konten (/moderation/{id}/decision)
    3. Author Self-Deletion (/posts/{id})

    - Deletes public media file so it immediately returns 404
    - Sets soft-delete audit columns (is_deleted, status, deleted_by, deleted_at, alasan_hapus)
    - Auto-resolves all active reports for this post via bulk update with catatan_tinjauan & resolved_at
    - Sends notifications to author and open reporters
    """
    if post.is_deleted:
        raise ConflictError(
            code="POST_ALREADY_DELETED",
            detail="Postingan sudah dalam status dihapus/takedown.",
        )

    # Invalidate media access immediately
    if post.gambar_url:
        storage_service.delete_file(settings.POST_IMAGES_BUCKET, post.gambar_url)

    now = datetime.utcnow()
    post.is_deleted = True
    post.status = "dihapus"
    post.deleted_by = actor.user_id if actor else post.user_id
    post.deleted_at = now
    post.alasan_hapus = alasan_hapus

    # Fetch active reporter IDs first before bulk updating
    open_reports = (
        db.query(Report.report_id, Report.pelapor_id)
        .filter(
            Report.post_id == post.post_id,
            Report.status.in_(["baru", "diproses"]),
        )
        .all()
    )

    catatan = (
        f"Postingan telah di-takedown oleh tim moderasi: {alasan_hapus}"
        if is_staff_takedown
        else "Postingan dihapus oleh penulis secara mandiri."
    )
    ditinjau = actor.user_id if (actor and is_staff_takedown) else None

    # Bulk update active reports
    if open_reports:
        db.query(Report).filter(
            Report.post_id == post.post_id,
            Report.status.in_(["baru", "diproses"]),
        ).update(
            {
                Report.status: "selesai",
                Report.tindakan_diambil: "postingan_dihapus",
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
                judul="Laporan Anda Telah Selesai Ditinjau",
                isi="Laporan Anda terhadap sebuah postingan telah selesai ditindaklanjuti oleh tim moderasi kampus. Terima kasih telah menjaga keamanan komunitas CampusFolio.",
                ref_type="report",
                ref_id=rep_id,
            )

    # Notify author if staff takedown
    if is_staff_takedown and actor and actor.user_id != post.user_id:
        create_notification(
            db=db,
            user_id=post.user_id,
            jenis="moderasi_takedown",
            judul="Postingan Anda Telah Di-takedown",
            isi=f"Postingan Anda telah dihapus oleh tim moderasi kampus karena melanggar pedoman: {alasan_hapus}",
            ref_type="post",
            ref_id=post.post_id,
        )

    db.commit()
    db.refresh(post)
    return post


def takedown_post(db: Session, post: Post, actor: User, alasan_hapus: str) -> Post:
    return soft_delete_post(db, post, actor, alasan_hapus, is_staff_takedown=True)


@router.post(
    "/{id}/takedown",
    summary="Takedown Postingan Pelanggar (Kaprodi Se-Prodi & Admin)",
)
def takedown_post_endpoint(
    id: int,
    payload: PostTakedownRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = (
        db.query(Post)
                .filter(Post.post_id == id)
        .with_for_update()
        .first()
    )
    if not post or post.is_deleted:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan atau sudah dihapus.")

    author_jurusan = post.user.jurusan if post.user else None
    if not can_moderate(current_user, author_jurusan):
        raise ForbiddenError(
            code="FORBIDDEN_TAKEDOWN",
            detail="Anda tidak memiliki izin memoderasi postingan dari program studi ini.",
        )

    # Staff protection: Moderator cannot takedown fellow staff or admin
    if post.user and post.user.role in ("moderator", "admin") and current_user.role != "admin":
        raise ForbiddenError(
            code="CANNOT_TAKEDOWN_STAFF",
            detail="Hanya Administrator Kampus yang berwenang men-takedown postingan staf/dosen.",
        )

    takedown_post(db, post, current_user, payload.alasan_hapus)
    return {"message": "Postingan berhasil di-takedown.", "post_id": post.post_id}


@router.post(
    "/{id}/restore",
    summary="Pemulihan Postingan Takedown (Khusus Admin Kampus)",
)
def restore_post_endpoint(
    id: int,
    payload: PostRestoreRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "admin":
        raise ForbiddenError(
            code="ADMIN_ONLY",
            detail="Hanya Administrator Kampus yang dapat memulihkan postingan.",
        )

    post = db.query(Post).filter(Post.post_id == id).with_for_update().first()
    if not post:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

    if not post.is_deleted:
        raise ConflictError(
            code="POST_NOT_DELETED",
            detail="Postingan tidak dalam status dihapus.",
        )

    post.is_deleted = False
    post.status = "tayang"
    post.deleted_at = None
    post.deleted_by = None
    post.alasan_hapus = None

    create_notification(
        db=db,
        user_id=post.user_id,
        jenis="moderasi_disetujui",
        judul="Postingan Anda Telah Dipulihkan",
        isi=f"Postingan Anda telah dipulihkan oleh Administrator Kampus: {payload.alasan_pemulihan}",
        tautan=f"/posts/{post.post_id}",
        ref_type="post",
        ref_id=post.post_id,
    )

    db.commit()
    return {"message": "Postingan berhasil dipulihkan.", "post_id": post.post_id}


@router.delete(
    "/{id}",
    summary="Hapus Postingan Mandiri oleh Penulis",
)
def delete_post(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(Post).filter(Post.post_id == id).with_for_update().first()
    if not post or post.is_deleted:
        raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

    if post.user_id != current_user.user_id:
        raise ForbiddenError(
            code="FORBIDDEN_DELETE",
            detail="Anda hanya dapat menghapus postingan milik sendiri.",
        )

    # Integrity guard: Author cannot delete post under investigation
    if post.status == "direview":
        raise ConflictError(
            code="CANNOT_DELETE_POST_UNDER_INVESTIGATION",
            detail="Postingan yang sedang dalam peninjauan laporan aktif tidak dapat dihapus.",
        )

    soft_delete_post(
        db=db,
        post=post,
        actor=current_user,
        alasan_hapus="Dihapus secara mandiri oleh penulis",
        is_staff_takedown=False,
    )
    return {"message": "Postingan berhasil dihapus.", "post_id": post.post_id}


# ============================================================================
# ENDPOINTS v2.0 (LIKES & KOMENTAR)
# ============================================================================


@router.put(
    "/{id}/like",
    response_model=PostLikeStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Berikan Apresiasi Like pada Postingan secara Idempoten (US-19)",
)
def like_post(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menambahkan apresiasi like pada postingan yang tayang (idempoten; Mahasiswa, Kaprodi, Admin)."""
    post, is_owner, _, _ = _get_visible_post(db, id, current_user, require_interactive=True)

    stmt = (
        pg_insert(PostLike)
        .values(post_id=post.post_id, user_id=current_user.user_id)
        .on_conflict_do_nothing(index_elements=["post_id", "user_id"])
    )
    res = db.execute(stmt)
    if res.rowcount and not is_owner and is_visible(db, current_user.user_id, post.user_id):
        owner_likes = batch_post_social_stats(db, post.user_id, [post.post_id])[post.post_id][
            "likes_count"
        ]
        upsert_like_notification(
            db=db,
            post_owner_id=post.user_id,
            post_id=post.post_id,
            actor_nama=current_user.nama,
            total_likes=max(1, owner_likes),
        )

    db.commit()
    viewer_stats = batch_post_social_stats(db, current_user.user_id, [post.post_id])[post.post_id]
    return PostLikeStatusResponse(
        post_id=post.post_id,
        likes_count=viewer_stats["likes_count"],
        is_liked=True,
    )


@router.delete(
    "/{id}/like",
    response_model=PostLikeStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Batalkan Apresiasi Like pada Postingan secara Idempoten (US-19)",
)
def unlike_post(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menghapus apresiasi like pengguna aktif pada postingan secara idempoten."""
    post, _, _, _ = _get_visible_post(db, id, current_user, require_interactive=True)
    db.query(PostLike).filter(
        PostLike.post_id == post.post_id,
        PostLike.user_id == current_user.user_id,
    ).delete(synchronize_session=False)
    db.commit()

    viewer_stats = batch_post_social_stats(db, current_user.user_id, [post.post_id])[post.post_id]
    return PostLikeStatusResponse(
        post_id=post.post_id,
        likes_count=viewer_stats["likes_count"],
        is_liked=False,
    )


@router.get(
    "/{id}/likes",
    response_model=PostLikerListResponse,
    summary="Daftar Sivitas yang Memberi Like pada Postingan (US-19)",
)
def list_post_likes(
    id: int,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mengambil daftar pemberi like pada postingan (terfilter exclude_hidden)."""
    post, _, _, _ = _get_visible_post(db, id, current_user)

    query = (
        db.query(PostLike, User)
        .join(User, PostLike.user_id == User.user_id)
        .filter(PostLike.post_id == post.post_id)
    )
    query = exclude_hidden(query, current_user.user_id, PostLike.user_id)

    total = query.count()
    offset = (page - 1) * limit
    rows = (
        query.order_by(PostLike.created_at.desc(), PostLike.user_id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    items = [
        PostLikerItemResponse(
            user_id=u.user_id,
            nama=u.nama,
            jurusan=u.jurusan,
            angkatan=u.angkatan,
            role=u.role,
            liked_at=like.created_at,
        )
        for like, u in rows
    ]
    return PostLikerListResponse(
        post_id=post.post_id,
        items=items,
        total=total,
        page=page,
        limit=limit,
        has_more=(offset + len(items)) < total,
    )


@router.get(
    "/{id}/comments",
    response_model=CommentThreadResponse,
    summary="Daftar Komentar & Preview Balasan pada Postingan (US-20)",
)
def list_post_comments(
    id: int,
    sort: Literal["terbaru", "terlama"] = Query("terbaru"),
    cursor: Optional[str] = Query(None, description="Opaque cursor pagination"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mengambil utas komentar tingkat-0 beserta maksimal 3 pratinjau balasan dan status tombstone anonim."""
    post, _, is_staff, _ = _get_visible_post(db, id, current_user)
    viewer_id = current_user.user_id

    reply_alias = aliased(PostComment)
    visible_reply_exists = (
        db.query(reply_alias.comment_id)
        .filter(
            reply_alias.parent_comment_id == PostComment.comment_id,
            reply_alias.is_deleted == False,  # noqa: E712
            or_(
                reply_alias.status.in_(["tayang", "direview"]),
                reply_alias.user_id == viewer_id,
            ),
        )
    )
    visible_reply_exists = exclude_hidden(visible_reply_exists, viewer_id, reply_alias.user_id)

    root_q = (
        db.query(PostComment)
        .options(
            joinedload(PostComment.user),
            selectinload(PostComment.moderation_records),
            selectinload(PostComment.reports),
        )
        .filter(
            PostComment.post_id == post.post_id,
            PostComment.parent_comment_id.is_(None),
            or_(
                PostComment.is_deleted == False,  # noqa: E712
                visible_reply_exists.exists(),
            ),
        )
    )

    if is_staff:
        root_q = root_q.filter(
            PostComment.status.in_(["tayang", "direview", "menunggu_review", "dihapus"])
        )
    else:
        root_q = root_q.filter(
            or_(
                PostComment.status.in_(["tayang", "direview"]),
                PostComment.is_deleted == True,  # noqa: E712
                PostComment.user_id == viewer_id,
            )
        )

    # Exclude mutually blocked authors ONLY for non-tombstones (tombstones mask identity)
    blocked_subq = exclude_hidden(
        db.query(User.user_id).filter(User.user_id == PostComment.user_id),
        viewer_id,
        User.user_id,
    )
    root_q = root_q.filter(
        or_(
            PostComment.is_deleted == True,  # noqa: E712
            blocked_subq.exists(),
        )
    )

    total = root_q.count()

    if cursor:
        decoded = decode_comment_cursor(cursor)
        if decoded:
            c_time, c_id = decoded
            if sort == "terbaru":
                root_q = root_q.filter(
                    or_(
                        PostComment.created_at < c_time,
                        and_(PostComment.created_at == c_time, PostComment.comment_id < c_id),
                    )
                )
            else:
                root_q = root_q.filter(
                    or_(
                        PostComment.created_at > c_time,
                        and_(PostComment.created_at == c_time, PostComment.comment_id > c_id),
                    )
                )

    if sort == "terbaru":
        root_q = root_q.order_by(PostComment.created_at.desc(), PostComment.comment_id.desc())
    else:
        root_q = root_q.order_by(PostComment.created_at.asc(), PostComment.comment_id.asc())

    batch = root_q.limit(limit + 1).all()
    has_more = len(batch) > limit
    roots = batch[:limit]

    next_cursor = None
    if has_more and roots:
        last = roots[-1]
        next_cursor = encode_comment_cursor(last.created_at, last.comment_id)

    # Batch load visible replies for page roots (single SQL query, no N+1)
    replies_by_parent = {}
    root_ids = [r.comment_id for r in roots]
    if root_ids:
        rep_q = (
            db.query(PostComment)
            .options(
                joinedload(PostComment.user),
                selectinload(PostComment.moderation_records),
                selectinload(PostComment.reports),
            )
            .filter(
                PostComment.parent_comment_id.in_(root_ids),
                PostComment.is_deleted == False,  # noqa: E712
            )
        )
        if is_staff:
            rep_q = rep_q.filter(
                PostComment.status.in_(["tayang", "direview", "menunggu_review"])
            )
        else:
            rep_q = rep_q.filter(
                or_(
                    PostComment.status.in_(["tayang", "direview"]),
                    PostComment.user_id == viewer_id,
                )
            )
        rep_q = exclude_hidden(rep_q, viewer_id, PostComment.user_id)
        all_reps = rep_q.order_by(PostComment.created_at.asc(), PostComment.comment_id.asc()).all()
        for rep in all_reps:
            replies_by_parent.setdefault(int(rep.parent_comment_id), []).append(rep)

    items = []
    for root in roots:
        parent_reps = replies_by_parent.get(int(root.comment_id), [])
        preview_reps = [
            format_comment_detail(rep, current_user, post) for rep in parent_reps[:3]
        ]
        items.append(
            format_comment_detail(
                root,
                current_user,
                post,
                replies_count=len(parent_reps),
                replies=preview_reps,
            )
        )

    return CommentThreadResponse(
        post_id=post.post_id,
        items=items,
        total=total,
        has_more=has_more,
        next_cursor=next_cursor,
    )


@router.post(
    "/{id}/comments",
    response_model=CommentDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Tambahkan Komentar atau Balasan pada Postingan + Pra-skrining AI-2 (US-20)",
)
async def create_post_comment(
    id: int,
    payload: CommentCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    moderator: ContentModerator = Depends(get_moderator_engine),
):
    """Membuat komentar/balasan tingkat-1 dengan klasifikasi moderasi AI-2 dan badge peran resmi."""
    post, _, is_staff, _ = _get_visible_post(db, id, current_user, require_interactive=True)

    parent_comment = None
    if payload.parent_comment_id is not None:
        parent_comment = (
            db.query(PostComment)
            .filter(
                PostComment.comment_id == payload.parent_comment_id,
                PostComment.post_id == post.post_id,
            )
            .first()
        )
        if not parent_comment or parent_comment.is_deleted:
            raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar induk tidak ditemukan.")
        if parent_comment.parent_comment_id is not None:
            raise InvalidInputError(
                code="MAX_COMMENT_DEPTH_EXCEEDED",
                detail="Balasan komentar maksimal 1 tingkat kedalaman.",
            )
        if not is_staff and (
            is_target_blocking_viewer(db, current_user.user_id, parent_comment.user_id)
            or is_viewer_blocking_target(db, current_user.user_id, parent_comment.user_id)
        ):
            raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar induk tidak ditemukan.")
        if parent_comment.status not in ("tayang", "direview"):
            raise ConflictError(
                code="COMMENT_NOT_REPLYABLE",
                detail="Komentar induk belum disetujui untuk dibalas.",
            )

    new_comment = PostComment(
        post_id=post.post_id,
        user_id=current_user.user_id,
        parent_comment_id=payload.parent_comment_id,
        isi=payload.isi,
        status="menunggu_review",
    )
    db.add(new_comment)
    db.commit()
    db.refresh(new_comment)

    target_status, label_ai, kategori_ai, confidence, penjelasan_ai = (
        await execute_comment_ai_prescreening(
            comment_id=new_comment.comment_id,
            content=new_comment.isi,
            moderator=moderator,
        )
    )

    comment_obj = (
        db.query(PostComment)
        .options(
            joinedload(PostComment.user),
            selectinload(PostComment.moderation_records),
            selectinload(PostComment.reports),
        )
        .filter(PostComment.comment_id == new_comment.comment_id)
        .first()
    )
    comment_obj.status = target_status
    db.add(
        ModerationRecord(
            target_type="comment",
            post_id=None,
            comment_id=comment_obj.comment_id,
            content_snapshot=comment_obj.isi,
            label_ai=label_ai,
            kategori_ai=kategori_ai,
            confidence=confidence,
            penjelasan_ai=penjelasan_ai,
        )
    )

    if target_status == "tayang":
        notify_published_comment(
            db=db,
            comment=comment_obj,
            post=post,
            actor=current_user,
            parent_comment=parent_comment,
        )

    db.commit()
    db.refresh(comment_obj)
    return format_comment_detail(comment_obj, current_user, post)
