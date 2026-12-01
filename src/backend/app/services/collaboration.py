from datetime import datetime, timezone
from typing import Any, Dict, Iterable, Optional, Sequence

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import (
    Conversation,
    Friendship,
    PostComment,
    PostLike,
    User,
    UserBlock,
    UserBookmark,
)
from app.services.visibility import exclude_hidden


def compute_dm_cooldown_remaining(declined_at: Optional[datetime]) -> int:
    """Returns remaining cooldown seconds (0 if cooldown elapsed or no declined_at)."""
    if not declined_at:
        return 0
    now = datetime.now(timezone.utc) if declined_at.tzinfo else datetime.utcnow()
    elapsed = (now - declined_at).total_seconds()
    remaining = settings.DM_COOLDOWN_SECONDS - elapsed
    return max(0, int(remaining)) if remaining > 0 else 0


def compute_collaboration_capabilities(
    db: Session,
    viewer: User,
    target_users: Sequence[User],
) -> Dict[int, Dict[str, Any]]:
    """
    Computes bookmark & DM Hybrid capability flags in O(1) bulk queries (no N+1).
    Enforces zero-leakage blocking: blocked pairs never expose 'blocked' in message_mode.
    """
    viewer_id = int(viewer.user_id)
    unique_targets: Dict[int, User] = {int(u.user_id): u for u in target_users if u is not None}
    other_ids = [uid for uid in unique_targets.keys() if uid != viewer_id]

    result: Dict[int, Dict[str, Any]] = {}
    if not other_ids:
        if viewer_id in unique_targets:
            result[viewer_id] = {
                "is_bookmarked": False,
                "bookmark_note": None,
                "can_bookmark": False,
                "can_message": False,
                "message_mode": "forbidden",
                "is_blocked_pair": False,
            }
        return result

    # 1. Bookmarks belonging to viewer
    bookmarks = (
        db.query(UserBookmark)
        .filter(
            UserBookmark.user_id == viewer_id,
            UserBookmark.target_user_id.in_(other_ids),
        )
        .all()
    )
    bookmark_map = {int(b.target_user_id): b for b in bookmarks}

    # 2. Mutual blocks between viewer and targets
    blocks = (
        db.query(UserBlock.blocker_id, UserBlock.blocked_id)
        .filter(
            or_(
                and_(UserBlock.blocker_id == viewer_id, UserBlock.blocked_id.in_(other_ids)),
                and_(UserBlock.blocker_id.in_(other_ids), UserBlock.blocked_id == viewer_id),
            )
        )
        .all()
    )
    blocked_ids = {int(b_id) if int(blk_id) == viewer_id else int(blk_id) for b_id, blk_id in blocks}

    # 3. Friendships between viewer and targets
    friendships = (
        db.query(Friendship)
        .filter(
            or_(
                and_(Friendship.requester_id == viewer_id, Friendship.addressee_id.in_(other_ids)),
                and_(Friendship.requester_id.in_(other_ids), Friendship.addressee_id == viewer_id),
            )
        )
        .all()
    )
    friend_status_map: Dict[int, str] = {}
    for f in friendships:
        other_id = int(f.addressee_id if int(f.requester_id) == viewer_id else f.requester_id)
        friend_status_map[other_id] = f.status

    # 4. Existing DM conversations between viewer and targets
    conversations = (
        db.query(Conversation)
        .filter(
            or_(
                and_(Conversation.participant_one_id == viewer_id, Conversation.participant_two_id.in_(other_ids)),
                and_(Conversation.participant_two_id == viewer_id, Conversation.participant_one_id.in_(other_ids)),
            )
        )
        .all()
    )
    conv_map: Dict[int, Conversation] = {}
    for c in conversations:
        other_id = int(c.participant_two_id if int(c.participant_one_id) == viewer_id else c.participant_one_id)
        conv_map[other_id] = c

    viewer_is_student = viewer.role == "mahasiswa"

    for uid, target in unique_targets.items():
        if uid == viewer_id:
            result[uid] = {
                "is_bookmarked": False,
                "bookmark_note": None,
                "can_bookmark": False,
                "can_message": False,
                "message_mode": "forbidden",
                "is_blocked_pair": False,
            }
            continue

        is_blocked = uid in blocked_ids
        bm = bookmark_map.get(uid)
        is_bookmarked = (bm is not None) and (not is_blocked)
        bookmark_note = bm.catatan if is_bookmarked else None
        can_bookmark = not is_blocked

        target_is_student = target.role == "mahasiswa"
        if not viewer_is_student or not target_is_student:
            can_message = False
            message_mode = "forbidden"
        elif is_blocked:
            can_message = False
            message_mode = "unavailable"
        else:
            conv = conv_map.get(uid)
            is_friend = friend_status_map.get(uid) == "diterima"
            if conv:
                if conv.status == "aktif":
                    can_message = True
                    message_mode = "direct"
                elif conv.status == "permintaan":
                    if int(conv.initiator_id) == viewer_id:
                        can_message = False
                        message_mode = "request_waiting"
                    else:
                        can_message = True
                        message_mode = "request_incoming"
                else:  # conv.status == "ditolak" (Silent decline + 24h cooldown)
                    if int(conv.initiator_id) == viewer_id:
                        if compute_dm_cooldown_remaining(conv.declined_at) > 0:
                            can_message = False
                            message_mode = "request_waiting"
                        else:
                            can_message = True
                            message_mode = "request"
                    else:
                        can_message = True
                        message_mode = "direct" if is_friend else "request"
            else:
                can_message = True
                message_mode = "direct" if is_friend else "request"

        result[uid] = {
            "is_bookmarked": is_bookmarked,
            "bookmark_note": bookmark_note,
            "can_bookmark": can_bookmark,
            "can_message": can_message,
            "message_mode": message_mode,
            "is_blocked_pair": is_blocked,
        }

    return result


def batch_post_social_stats(
    db: Session,
    viewer_id: int,
    post_ids: Iterable[int],
) -> Dict[int, Dict[str, Any]]:
    """
    Aggregates viewer-filtered likes_count, comments_count, and is_liked
    for a batch of posts in 3 constant-time SQL queries (no N+1).
    """
    ids = list(dict.fromkeys(int(pid) for pid in post_ids))
    stats: Dict[int, Dict[str, Any]] = {
        pid: {"likes_count": 0, "comments_count": 0, "is_liked": False}
        for pid in ids
    }
    if not ids:
        return stats

    # 1. Filtered likes count
    likes_q = (
        db.query(PostLike.post_id, func.count(PostLike.user_id))
        .filter(PostLike.post_id.in_(ids))
    )
    likes_q = exclude_hidden(likes_q, viewer_id, PostLike.user_id)
    for pid, cnt in likes_q.group_by(PostLike.post_id).all():
        stats[int(pid)]["likes_count"] = int(cnt)

    # 2. Viewer liked flags
    liked_rows = (
        db.query(PostLike.post_id)
        .filter(PostLike.post_id.in_(ids), PostLike.user_id == viewer_id)
        .all()
    )
    for (pid,) in liked_rows:
        stats[int(pid)]["is_liked"] = True

    # 3. Filtered public comments count (excludes hidden authors, pending/rejected comments, and soft-deleted comments)
    comments_q = (
        db.query(PostComment.post_id, func.count(PostComment.comment_id))
        .filter(
            PostComment.post_id.in_(ids),
            PostComment.is_deleted == False,  # noqa: E712
            PostComment.status.in_(["tayang", "direview"]),
        )
    )
    comments_q = exclude_hidden(comments_q, viewer_id, PostComment.user_id)
    for pid, cnt in comments_q.group_by(PostComment.post_id).all():
        stats[int(pid)]["comments_count"] = int(cnt)

    return stats
