import json
from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional, Tuple

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased, joinedload

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
    RateLimitError,
)
from app.core.security import can_moderate, get_current_user, require_roles
from app.models.entities import (
    Message,
    Post,
    PostComment,
    Report,
    User,
)
from app.schemas.report import (
    ReportActionRequest,
    ReportCreate,
    ReportedCommentBrief,
    ReportedMessageBrief,
    ReportedMessageContextItem,
    ReportedPostAuthor,
    ReportedPostBrief,
    ReportResponse,
)
from app.services.comments import soft_delete_comment
from app.services.notification import create_notification
from app.services.storage import storage_service
from app.services.visibility import is_target_blocking_viewer, is_viewer_blocking_target

router = APIRouter()

VALID_ACTIONS_BY_TARGET = {
    "post": {"postingan_dihapus", "peringatan", "laporan_ditolak", "sedang_investigasi"},
    "comment": {"komentar_dihapus", "peringatan", "laporan_ditolak", "sedang_investigasi"},
    "message": {"pesan_dihapus", "peringatan", "laporan_ditolak", "sedang_investigasi"},
}


def _format_author(user: Optional[User]) -> Optional[ReportedPostAuthor]:
    if not user:
        return None
    return ReportedPostAuthor(
        user_id=user.user_id,
        nama=user.nama,
        nim=user.nim,
        jurusan=user.jurusan,
        role=user.role,
    )


def format_reported_post_brief(post: Optional[Post]) -> Optional[ReportedPostBrief]:
    if not post:
        return None
    gambar_url = None
    if not (post.is_deleted or post.status == "dihapus"):
        gambar_url = post.gambar_url
        if gambar_url and not (gambar_url.startswith("http://") or gambar_url.startswith("https://")):
            gambar_url = storage_service.get_public_url(settings.POST_IMAGES_BUCKET, gambar_url)

    return ReportedPostBrief(
        post_id=post.post_id,
        isi=post.isi,
        gambar_url=gambar_url,
        tipe=post.tipe,
        status=post.status,
        created_at=post.created_at,
        author=_format_author(post.user),
    )


def _format_reported_comment_brief(r: Report) -> Optional[ReportedCommentBrief]:
    if r.target_type != "comment":
        return None
    c = r.comment
    if not c and r.comment_id is None:
        return None
    return ReportedCommentBrief(
        comment_id=c.comment_id if c else int(r.comment_id),
        post_id=c.post_id if c else 0,
        parent_comment_id=c.parent_comment_id if c else None,
        isi=r.content_snapshot or (c.isi if c else ""),
        status=c.status if c else "dihapus",
        created_at=c.created_at if c else r.created_at,
        author=_format_author(c.user if c and c.user else r.reported_user),
    )


def _format_reported_message_brief(r: Report) -> Optional[ReportedMessageBrief]:
    if r.target_type != "message":
        return None
    m = r.message
    context_items: List[ReportedMessageContextItem] = []
    if r.context_snapshot_json:
        try:
            raw_list = json.loads(r.context_snapshot_json)
            for item in raw_list:
                context_items.append(ReportedMessageContextItem(**item))
        except Exception:
            context_items = []

    return ReportedMessageBrief(
        message_id=m.message_id if m else int(r.message_id or 0),
        conversation_id=m.conversation_id if m else 0,
        isi=r.content_snapshot or (m.isi if m else ""),
        created_at=m.created_at if m else r.created_at,
        sender=_format_author(m.sender if m and m.sender else r.reported_user),
        context_messages=context_items,
    )


def _compute_forwarding_fields(
    viewer: User,
    reported_user: Optional[User],
) -> Tuple[Optional[str], Optional[str]]:
    rep_jurusan = reported_user.jurusan if reported_user else None
    target_dept = rep_jurusan or "Admin Kemahasiswaan"
    if viewer.role == "mahasiswa":
        v_jur = (viewer.jurusan or "").strip().lower()
        r_jur = (rep_jurusan or "").strip().lower()
        if not r_jur or (v_jur and v_jur != r_jur):
            return (
                target_dept,
                f"Laporan Anda diteruskan ke peninjau berwenang ({target_dept}).",
            )
    elif viewer.role == "moderator":
        if not can_moderate(viewer, rep_jurusan):
            return (
                target_dept,
                f"Diteruskan ke peninjau {target_dept} (tampilan read-only).",
            )
    return None, None


def format_report_response(r: Report, viewer: User) -> ReportResponse:
    pelapor_nama = r.reporter.nama if r.reporter else None
    reported_u = r.reported_user
    if not reported_u:
        if r.post and r.post.user:
            reported_u = r.post.user
        elif r.comment and r.comment.user:
            reported_u = r.comment.user
        elif r.message and r.message.sender:
            reported_u = r.message.sender

    fwd_dept, fwd_note = _compute_forwarding_fields(viewer, reported_u)
    snippet = None
    if r.post:
        snippet = r.post.isi[:100]
    elif r.content_snapshot:
        snippet = r.content_snapshot[:100]

    return ReportResponse(
        report_id=r.report_id,
        target_type=r.target_type or "post",
        post_id=r.post_id,
        comment_id=r.comment_id,
        message_id=r.message_id,
        pelapor_id=r.pelapor_id,
        pelapor_nama=pelapor_nama,
        reported_user_id=r.reported_user_id or (reported_u.user_id if reported_u else None),
        post_isi_snippet=snippet,
        content_snapshot=r.content_snapshot,
        alasan=r.alasan,
        kategori_laporan=r.kategori_laporan,
        status=r.status,
        ditinjau_oleh=r.ditinjau_oleh,
        tindakan_diambil=r.tindakan_diambil,
        catatan_tinjauan=r.catatan_tinjauan,
        forwarded_to_department=fwd_dept,
        forwarding_note=fwd_note,
        created_at=r.created_at,
        resolved_at=r.resolved_at,
        post=format_reported_post_brief(r.post),
        reported_comment=_format_reported_comment_brief(r),
        reported_message=_format_reported_message_brief(r),
    )


def _capture_message_context_snapshot(
    db: Session, conv_id: int, target_msg: Message
) -> str:
    """Captures target message + up to 1 neighbor before & 1 after (max 3 total) for audit."""
    prev_msg = (
        db.query(Message)
        .options(joinedload(Message.sender))
        .filter(
            Message.conversation_id == conv_id,
            or_(
                Message.created_at < target_msg.created_at,
                and_(
                    Message.created_at == target_msg.created_at,
                    Message.message_id < target_msg.message_id,
                ),
            ),
        )
        .order_by(Message.created_at.desc(), Message.message_id.desc())
        .first()
    )
    next_msg = (
        db.query(Message)
        .options(joinedload(Message.sender))
        .filter(
            Message.conversation_id == conv_id,
            or_(
                Message.created_at > target_msg.created_at,
                and_(
                    Message.created_at == target_msg.created_at,
                    Message.message_id > target_msg.message_id,
                ),
            ),
        )
        .order_by(Message.created_at.asc(), Message.message_id.asc())
        .first()
    )

    ordered = [m for m in (prev_msg, target_msg, next_msg) if m is not None]
    serialized = []
    for m in ordered:
        serialized.append(
            {
                "message_id": int(m.message_id),
                "sender_id": int(m.sender_id),
                "sender_nama": m.sender.nama if m.sender else "Pengguna CampusFolio",
                "isi": (
                    "Pesan ini telah dihapus oleh moderator"
                    if m.is_deleted
                    else m.isi
                ),
                "is_reported_target": int(m.message_id) == int(target_msg.message_id),
                "created_at": m.created_at.isoformat(),
            }
        )
    return json.dumps(serialized, ensure_ascii=False)


@router.post(
    "",
    response_model=ReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Laporkan Postingan, Komentar, atau Pesan DM Melanggar (US-11 / US-23)",
)
def create_report(
    payload: ReportCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    since_24h = datetime.now(timezone.utc) - timedelta(hours=24)
    daily_count = (
        db.query(func.count(Report.report_id))
        .filter(
            Report.pelapor_id == current_user.user_id,
            Report.created_at >= since_24h,
        )
        .scalar()
        or 0
    )
    if daily_count >= 20:
        raise RateLimitError(
            code="REPORT_RATE_LIMIT_EXCEEDED",
            detail="Batas pelaporan maksimal 20 laporan per 24 jam tercapai. Silakan coba lagi nanti.",
        )

    target_type = payload.target_type or "post"
    reported_user_obj: Optional[User] = None
    snapshot_text: Optional[str] = None
    context_json: Optional[str] = None
    post_obj: Optional[Post] = None
    comment_obj: Optional[PostComment] = None
    message_obj: Optional[Message] = None

    if target_type == "post":
        post_obj = (
            db.query(Post)
            .options(joinedload(Post.user))
            .filter(Post.post_id == payload.post_id)
            .with_for_update(of=Post)
            .first()
        )
        if not post_obj or post_obj.is_deleted or post_obj.status in ("draft", "dihapus"):
            raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

        if is_target_blocking_viewer(db, current_user.user_id, post_obj.user_id) or is_viewer_blocking_target(
            db, current_user.user_id, post_obj.user_id
        ):
            raise NotFoundError(code="POST_NOT_FOUND", detail="Postingan tidak ditemukan.")

        if int(post_obj.user_id) == int(current_user.user_id):
            raise InvalidInputError(
                code="SELF_REPORT_NOT_ALLOWED",
                detail="Anda tidak dapat melaporkan postingan milik sendiri.",
            )

        dup = (
            db.query(Report.report_id)
            .filter(
                Report.post_id == post_obj.post_id,
                Report.pelapor_id == current_user.user_id,
                Report.status.in_(["baru", "diproses"]),
            )
            .first()
        )
        if dup:
            raise ConflictError(
                code="DUPLICATE_ACTIVE_REPORT",
                detail="Anda sudah memiliki laporan aktif untuk postingan ini yang sedang menunggu tinjauan.",
            )

        if post_obj.status == "tayang":
            post_obj.status = "direview"

        reported_user_obj = post_obj.user
        snapshot_text = post_obj.isi

    elif target_type == "comment":
        comment_obj = (
            db.query(PostComment)
            .options(joinedload(PostComment.user), joinedload(PostComment.post))
            .filter(PostComment.comment_id == payload.target_id)
            .with_for_update(of=PostComment)
            .first()
        )
        if (
            not comment_obj
            or comment_obj.is_deleted
            or not comment_obj.post
            or comment_obj.post.is_deleted
            or comment_obj.status not in ("tayang", "direview")
        ):
            raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

        if is_target_blocking_viewer(
            db, current_user.user_id, comment_obj.user_id
        ) or is_viewer_blocking_target(db, current_user.user_id, comment_obj.user_id):
            raise NotFoundError(code="COMMENT_NOT_FOUND", detail="Komentar tidak ditemukan.")

        if int(comment_obj.user_id) == int(current_user.user_id):
            raise InvalidInputError(
                code="SELF_REPORT_NOT_ALLOWED",
                detail="Anda tidak dapat melaporkan komentar milik sendiri.",
            )

        dup = (
            db.query(Report.report_id)
            .filter(
                Report.comment_id == comment_obj.comment_id,
                Report.pelapor_id == current_user.user_id,
                Report.status.in_(["baru", "diproses"]),
            )
            .first()
        )
        if dup:
            raise ConflictError(
                code="DUPLICATE_ACTIVE_REPORT",
                detail="Anda sudah memiliki laporan aktif untuk komentar ini.",
            )

        if comment_obj.status == "tayang":
            comment_obj.status = "direview"

        reported_user_obj = comment_obj.user
        snapshot_text = comment_obj.isi

    else:  # target_type == "message"
        message_obj = (
            db.query(Message)
            .options(joinedload(Message.sender), joinedload(Message.conversation))
            .filter(Message.message_id == payload.target_id)
            .with_for_update(of=Message)
            .first()
        )
        conv = message_obj.conversation if message_obj else None
        # Strict Anti-IDOR: non-participant, sender themselves, or deleted message -> 404
        if (
            not message_obj
            or message_obj.is_deleted
            or not conv
            or int(current_user.user_id) not in (int(conv.participant_one_id), int(conv.participant_two_id))
            or int(message_obj.sender_id) == int(current_user.user_id)
        ):
            raise NotFoundError(code="MESSAGE_NOT_FOUND", detail="Pesan tidak ditemukan.")

        dup = (
            db.query(Report.report_id)
            .filter(
                Report.message_id == message_obj.message_id,
                Report.pelapor_id == current_user.user_id,
                Report.status.in_(["baru", "diproses"]),
            )
            .first()
        )
        if dup:
            raise ConflictError(
                code="DUPLICATE_ACTIVE_REPORT",
                detail="Anda sudah memiliki laporan aktif untuk pesan ini.",
            )

        reported_user_obj = message_obj.sender
        snapshot_text = message_obj.isi
        context_json = _capture_message_context_snapshot(db, conv.conversation_id, message_obj)

    new_report = Report(
        target_type=target_type,
        post_id=post_obj.post_id if post_obj else None,
        comment_id=comment_obj.comment_id if comment_obj else None,
        message_id=message_obj.message_id if message_obj else None,
        reported_user_id=reported_user_obj.user_id if reported_user_obj else None,
        pelapor_id=current_user.user_id,
        alasan=payload.alasan,
        content_snapshot=snapshot_text,
        context_snapshot_json=context_json,
        kategori_laporan=payload.kategori_laporan,
        status="baru",
    )
    db.add(new_report)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ConflictError(
            code="DUPLICATE_ACTIVE_REPORT",
            detail="Anda sudah memiliki laporan aktif untuk konten ini yang sedang menunggu tinjauan.",
        )

    db.refresh(new_report)
    new_report = (
        db.query(Report)
        .options(
            joinedload(Report.post).joinedload(Post.user),
            joinedload(Report.comment).joinedload(PostComment.user),
            joinedload(Report.message).joinedload(Message.sender),
            joinedload(Report.reported_user),
            joinedload(Report.reporter),
        )
        .filter(Report.report_id == new_report.report_id)
        .first()
    )
    return format_report_response(new_report, current_user)


def cleanup_dangling_reports(db: Session) -> int:
    """Idempotent cleanup: resolves active reports pointing to deleted posts or deleted comments."""
    now = datetime.utcnow()
    deleted_posts_subq = (
        db.query(Post.post_id)
        .filter(or_(Post.is_deleted.is_(True), Post.status == "dihapus"))
        .scalar_subquery()
    )
    updated_posts = (
        db.query(Report)
        .filter(
            Report.target_type == "post",
            Report.post_id.isnot(None),
            Report.post_id.in_(deleted_posts_subq),
            Report.status.in_(["baru", "diproses"]),
        )
        .update(
            {
                Report.status: "selesai",
                Report.tindakan_diambil: "postingan_dihapus",
                Report.catatan_tinjauan: "Postingan terkait telah dihapus.",
                Report.resolved_at: now,
                Report.ditinjau_oleh: None,
            },
            synchronize_session="fetch",
        )
    )

    deleted_comments_subq = (
        db.query(PostComment.comment_id)
        .filter(or_(PostComment.is_deleted.is_(True), PostComment.status == "dihapus"))
        .scalar_subquery()
    )
    updated_comments = (
        db.query(Report)
        .filter(
            Report.target_type == "comment",
            Report.comment_id.isnot(None),
            Report.comment_id.in_(deleted_comments_subq),
            Report.status.in_(["baru", "diproses"]),
        )
        .update(
            {
                Report.status: "selesai",
                Report.tindakan_diambil: "komentar_dihapus",
                Report.catatan_tinjauan: "Komentar terkait telah dihapus.",
                Report.resolved_at: now,
                Report.ditinjau_oleh: None,
            },
            synchronize_session="fetch",
        )
    )
    total_updated = int(updated_posts) + int(updated_comments)
    if total_updated > 0:
        db.commit()
    return total_updated


@router.get(
    "",
    response_model=List[ReportResponse],
    summary="Daftar Antrean Laporan Pelanggaran Polimorfik (Kaprodi Se-Prodi & Admin)",
)
def get_reports(
    status_filter: Optional[Literal["baru", "diproses", "selesai", "diabaikan"]] = Query(
        None, alias="status", description="Filter berdasarkan status laporan"
    ),
    kategori_filter: Optional[str] = Query(
        None, alias="kategori", description="Filter berdasarkan kategori pelanggaran"
    ),
    target_type_filter: Optional[Literal["post", "comment", "message"]] = Query(
        None, alias="target_type", description="Filter jenis target laporan"
    ),
    limit: int = Query(20, ge=1, le=50, description="Jumlah data per halaman (maksimal 50)"),
    offset: int = Query(0, ge=0, description="Offset pagination"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("moderator", "admin")),
):
    cleanup_dangling_reports(db)

    if current_user.role == "moderator" and not current_user.jurusan:
        return []

    post_author = aliased(User)
    comment_author = aliased(User)
    comment_post = aliased(Post)
    comment_post_author = aliased(User)
    reported_u = aliased(User)

    query = (
        db.query(Report)
        .outerjoin(Post, Report.post_id == Post.post_id)
        .outerjoin(post_author, Post.user_id == post_author.user_id)
        .outerjoin(PostComment, Report.comment_id == PostComment.comment_id)
        .outerjoin(comment_author, PostComment.user_id == comment_author.user_id)
        .outerjoin(comment_post, PostComment.post_id == comment_post.post_id)
        .outerjoin(comment_post_author, comment_post.user_id == comment_post_author.user_id)
        .outerjoin(reported_u, Report.reported_user_id == reported_u.user_id)
        .options(
            joinedload(Report.post).joinedload(Post.user),
            joinedload(Report.comment).joinedload(PostComment.user),
            joinedload(Report.message).joinedload(Message.sender),
            joinedload(Report.reported_user),
            joinedload(Report.reporter),
        )
    )

    if current_user.role == "moderator":
        norm_kaprodi = current_user.jurusan.strip().lower()
        query = query.filter(
            or_(
                and_(
                    Report.target_type == "post",
                    func.lower(func.trim(post_author.jurusan)) == norm_kaprodi,
                ),
                and_(
                    Report.target_type == "comment",
                    or_(
                        func.lower(func.trim(comment_author.jurusan)) == norm_kaprodi,
                        func.lower(func.trim(comment_post_author.jurusan)) == norm_kaprodi,
                    ),
                ),
                and_(
                    Report.target_type == "message",
                    func.lower(func.trim(reported_u.jurusan)) == norm_kaprodi,
                ),
            )
        )

    if not status_filter or status_filter in ("baru", "diproses"):
        query = query.filter(
            or_(
                Report.target_type != "post",
                and_(Post.is_deleted == False, Post.status != "dihapus"),  # noqa: E712
            ),
            or_(
                Report.target_type != "comment",
                and_(PostComment.is_deleted == False, PostComment.status != "dihapus"),  # noqa: E712
            ),
        )

    if target_type_filter:
        query = query.filter(Report.target_type == target_type_filter)

    if status_filter:
        query = query.filter(Report.status == status_filter)

    if kategori_filter:
        query = query.filter(Report.kategori_laporan == kategori_filter)

    reports = (
        query.order_by(Report.created_at.desc(), Report.report_id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [format_report_response(r, current_user) for r in reports]


@router.patch(
    "/{id}",
    response_model=ReportResponse,
    summary="Tindak Lanjut Laporan Individu (Post, Komentar, atau Pesan DM)",
)
def update_report_action(
    id: int,
    payload: ReportActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("moderator", "admin")),
):
    report = (
        db.query(Report)
        .options(
            joinedload(Report.post).joinedload(Post.user),
            joinedload(Report.comment).joinedload(PostComment.user),
            joinedload(Report.message).joinedload(Message.sender),
            joinedload(Report.reported_user),
            joinedload(Report.reporter),
        )
        .filter(Report.report_id == id)
        .with_for_update(of=Report)
        .first()
    )

    if not report:
        raise NotFoundError(code="REPORT_NOT_FOUND", detail="Laporan tidak ditemukan.")

    target_type = report.target_type or "post"
    if payload.tindakan_diambil not in VALID_ACTIONS_BY_TARGET[target_type]:
        raise InvalidInputError(
            code="INVALID_REPORT_ACTION",
            detail=f"Tindakan '{payload.tindakan_diambil}' tidak sesuai untuk target '{target_type}'.",
        )

    reported_u = report.reported_user
    if not reported_u:
        if report.post and report.post.user:
            reported_u = report.post.user
        elif report.comment and report.comment.user:
            reported_u = report.comment.user
        elif report.message and report.message.sender:
            reported_u = report.message.sender

    reported_jurusan = reported_u.jurusan if reported_u else None
    if not can_moderate(current_user, reported_jurusan):
        raise ForbiddenError(
            code="FORBIDDEN_MODERATION",
            detail="Anda tidak memiliki izin memoderasi laporan dari program studi ini.",
        )

    if reported_u and reported_u.role in ("moderator", "admin") and current_user.role != "admin":
        raise ForbiddenError(
            code="CANNOT_MODERATE_STAFF",
            detail="Hanya Administrator Kampus yang berwenang memutuskan laporan terhadap akun staf.",
        )

    now = datetime.now(timezone.utc)
    report.status = payload.status
    report.tindakan_diambil = payload.tindakan_diambil
    report.catatan_tinjauan = payload.catatan_tinjauan
    report.ditinjau_oleh = current_user.user_id

    if payload.status in ("selesai", "diabaikan"):
        report.resolved_at = now
        jenis_notif = "laporan_selesai" if payload.status == "selesai" else "laporan_diabaikan"
        create_notification(
            db=db,
            user_id=report.pelapor_id,
            jenis=jenis_notif,
            judul="Laporan Selesai Ditinjau",
            isi=(
                "Laporan Anda telah ditinjau oleh tim moderasi kampus. "
                "Terima kasih telah berpartisipasi menjaga kenyamanan komunitas CampusFolio."
            ),
            ref_type="report",
            ref_id=report.report_id,
        )

        # Apply target takedown actions if requested
        if payload.tindakan_diambil == "komentar_dihapus" and report.comment and not report.comment.is_deleted:
            soft_delete_comment(
                db=db,
                comment=report.comment,
                actor=current_user,
                alasan_hapus=payload.catatan_tinjauan or "Melanggar pedoman komunitas",
                is_staff_takedown=True,
            )
            # Re-fetch report since soft_delete_comment commits
            db.refresh(report)
            return format_report_response(report, current_user)

        elif payload.tindakan_diambil == "pesan_dihapus" and report.message and not report.message.is_deleted:
            msg = report.message
            msg.is_deleted = True
            msg.deleted_at = now
            msg.deleted_by = current_user.user_id
            msg.alasan_hapus = payload.catatan_tinjauan or "Pesan melanggar pedoman komunitas"
            msg.isi = "Pesan ini telah dihapus oleh moderator"
            # Resolve sibling active reports for same message while keeping content_snapshot & context_snapshot_json!
            sibling_reps = (
                db.query(Report.report_id, Report.pelapor_id)
                .filter(
                    Report.message_id == msg.message_id,
                    Report.report_id != report.report_id,
                    Report.status.in_(["baru", "diproses"]),
                )
                .all()
            )
            if sibling_reps:
                db.query(Report).filter(
                    Report.message_id == msg.message_id,
                    Report.report_id != report.report_id,
                    Report.status.in_(["baru", "diproses"]),
                ).update(
                    {
                        Report.status: "selesai",
                        Report.tindakan_diambil: "pesan_dihapus",
                        Report.catatan_tinjauan: payload.catatan_tinjauan or "Pesan telah dihapus oleh moderator.",
                        Report.resolved_at: now,
                        Report.ditinjau_oleh: current_user.user_id,
                    },
                    synchronize_session="fetch",
                )
                for s_rep_id, s_pelapor_id in sibling_reps:
                    create_notification(
                        db=db,
                        user_id=s_pelapor_id,
                        jenis="laporan_selesai",
                        judul="Laporan Pesan Selesai Ditinjau",
                        isi="Laporan Anda terhadap sebuah pesan DM telah ditindaklanjuti oleh tim moderasi kampus.",
                        ref_type="report",
                        ref_id=s_rep_id,
                    )

            if int(msg.sender_id) != int(current_user.user_id):
                create_notification(
                    db=db,
                    user_id=msg.sender_id,
                    jenis="moderasi_takedown",
                    judul="Pesan Kolaborasi Anda Dihapus Moderator",
                    isi=f"Salah satu pesan DM Anda dihapus karena melanggar pedoman: {msg.alasan_hapus}",
                    tautan=f"/messages?conversationId={msg.conversation_id}",
                    ref_type="message",
                    ref_id=msg.message_id,
                )

        elif payload.tindakan_diambil == "postingan_dihapus" and report.post and not report.post.is_deleted:
            from app.api.v1.endpoints.posts import takedown_post

            takedown_post(
                db,
                report.post,
                current_user,
                payload.catatan_tinjauan or "Melanggar pedoman komunitas",
            )
            db.refresh(report)
            return format_report_response(report, current_user)

        # Revert 'direview' -> 'tayang' if no remaining open reports for post or comment
        if target_type == "post" and report.post:
            remaining = (
                db.query(Report)
                .filter(
                    Report.post_id == report.post_id,
                    Report.report_id != report.report_id,
                    Report.status.in_(["baru", "diproses"]),
                )
                .count()
            )
            if remaining == 0 and report.post.status == "direview" and not report.post.is_deleted:
                report.post.status = "tayang"

        elif target_type == "comment" and report.comment:
            remaining = (
                db.query(Report)
                .filter(
                    Report.comment_id == report.comment_id,
                    Report.report_id != report.report_id,
                    Report.status.in_(["baru", "diproses"]),
                )
                .count()
            )
            if remaining == 0 and report.comment.status == "direview" and not report.comment.is_deleted:
                report.comment.status = "tayang"
    else:
        report.resolved_at = None

    db.commit()
    db.refresh(report)
    return format_report_response(report, current_user)
