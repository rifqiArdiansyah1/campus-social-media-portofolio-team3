from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.exceptions import InvalidInputError, NotFoundError
from app.core.security import get_current_user
from app.models.entities import Friendship, User, UserBookmark, UserSkill
from app.schemas.bookmark import (
    BookmarkItemResponse,
    BookmarkListResponse,
    BookmarkSkillBrief,
    BookmarkStatusResponse,
    BookmarkUpsertRequest,
)
from app.services.collaboration import compute_collaboration_capabilities
from app.services.visibility import (
    exclude_hidden,
    is_target_blocking_viewer,
    is_viewer_blocking_target,
)

router = APIRouter()


def _escape_like_pattern(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get(
    "",
    response_model=BookmarkListResponse,
    summary="Daftar Profil Tersimpan Privat (US-24)",
)
def list_bookmarks(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    q: Optional[str] = Query(None, max_length=100, description="Cari berdasarkan nama, jurusan, atau catatan"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mengambil daftar bookmark profil privat milik pengguna aktif (terfilter exclude_hidden)."""
    viewer_id = current_user.user_id

    query = (
        db.query(UserBookmark, User)
        .join(User, UserBookmark.target_user_id == User.user_id)
        .options(selectinload(User.skills).joinedload(UserSkill.skill))
        .filter(UserBookmark.user_id == viewer_id)
    )
    query = exclude_hidden(query, viewer_id, UserBookmark.target_user_id)

    clean_q = q.strip() if q else ""
    if clean_q:
        escaped = _escape_like_pattern(clean_q)
        query = query.filter(
            or_(
                User.nama.ilike(f"%{escaped}%"),
                User.jurusan.ilike(f"%{escaped}%"),
                UserBookmark.catatan.ilike(f"%{escaped}%"),
            )
        )

    total = query.count()
    offset = (page - 1) * limit
    rows = (
        query.order_by(UserBookmark.created_at.desc(), UserBookmark.target_user_id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    targets = [u for _, u in rows]
    caps_map = compute_collaboration_capabilities(db, current_user, targets) if targets else {}

    target_ids = [u.user_id for u in targets]
    friend_status_map = {}
    if target_ids:
        from sqlalchemy import and_

        friendships = (
            db.query(Friendship)
            .filter(
                or_(
                    and_(Friendship.requester_id == viewer_id, Friendship.addressee_id.in_(target_ids)),
                    and_(Friendship.requester_id.in_(target_ids), Friendship.addressee_id == viewer_id),
                )
            )
            .all()
        )
        for f in friendships:
            other_id = int(f.addressee_id if int(f.requester_id) == int(viewer_id) else f.requester_id)
            if f.status == "diterima":
                friend_status_map[other_id] = "friends"
            elif f.status == "menunggu":
                friend_status_map[other_id] = (
                    "pending_sent" if int(f.requester_id) == int(viewer_id) else "pending_received"
                )
            else:
                friend_status_map[other_id] = "none"

    items = []
    for bm, u in rows:
        caps = caps_map.get(int(u.user_id), {})
        skills_list = [
            BookmarkSkillBrief(
                skill_id=us.skill.skill_id,
                nama=us.skill.nama,
                tipe=us.skill.tipe or "skill",
            )
            for us in (u.skills or [])
            if us.skill is not None
        ]
        items.append(
            BookmarkItemResponse(
                target_user_id=u.user_id,
                nama=u.nama,
                jurusan=u.jurusan,
                angkatan=u.angkatan,
                bio=u.bio,
                skills=skills_list,
                friendship_status=friend_status_map.get(int(u.user_id), "none"),
                catatan=bm.catatan,
                can_message=caps.get("can_message", False),
                message_mode=caps.get("message_mode", "forbidden"),
                created_at=bm.created_at,
                updated_at=bm.updated_at,
            )
        )

    return BookmarkListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        has_more=(offset + len(items)) < total,
    )


@router.put(
    "/{target_id}",
    response_model=BookmarkStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Simpan / Perbarui Bookmark Profil Privat Idempoten (US-24)",
)
def upsert_bookmark(
    target_id: int,
    payload: BookmarkUpsertRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menyimpan atau memperbarui catatan bookmark profil secara privat (tanpa notifikasi)."""
    if int(target_id) == int(current_user.user_id):
        raise InvalidInputError(
            code="CANNOT_BOOKMARK_SELF",
            detail="Tidak dapat menandai profil sendiri ke daftar bookmark.",
        )

    target_user = db.query(User).filter(User.user_id == target_id).first()
    if not target_user or is_target_blocking_viewer(
        db, current_user.user_id, target_id
    ) or is_viewer_blocking_target(db, current_user.user_id, target_id):
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan.")

    now = datetime.now(timezone.utc)
    existing = (
        db.query(UserBookmark)
        .filter(
            UserBookmark.user_id == current_user.user_id,
            UserBookmark.target_user_id == target_id,
        )
        .first()
    )
    if existing:
        existing.catatan = payload.catatan
        existing.updated_at = now
        bm = existing
    else:
        bm = UserBookmark(
            user_id=current_user.user_id,
            target_user_id=target_id,
            catatan=payload.catatan,
            created_at=now,
            updated_at=now,
        )
        db.add(bm)

    db.commit()
    db.refresh(bm)
    return BookmarkStatusResponse(
        target_user_id=bm.target_user_id,
        is_bookmarked=True,
        catatan=bm.catatan,
        updated_at=bm.updated_at,
    )


@router.delete(
    "/{target_id}",
    response_model=BookmarkStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Hapus Bookmark Profil Privat Idempoten (US-24)",
)
def delete_bookmark(
    target_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menghapus bookmark profil secara idempoten."""
    db.query(UserBookmark).filter(
        UserBookmark.user_id == current_user.user_id,
        UserBookmark.target_user_id == target_id,
    ).delete(synchronize_session=False)
    db.commit()
    return BookmarkStatusResponse(
        target_user_id=target_id,
        is_bookmarked=False,
        catatan=None,
        updated_at=None,
    )
