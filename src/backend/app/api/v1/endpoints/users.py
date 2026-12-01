from typing import List

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.exceptions import ConflictError, ForbiddenError, InvalidInputError, NotFoundError
from app.core.normalizers import normalize_jurusan
from app.core.security import can_moderate, get_current_user
from app.models.entities import PortfolioItem, PortfolioSkill, Skill, User, UserSkill
from app.schemas.portfolio import (
    PortfolioPublicResponse,
    SkillBriefResponse,
    SkpiSummaryResponse,
    SkpiTranscriptPreviewResponse,
    mask_document_number,
)
from app.schemas.profile import (
    MyProfileResponse,
    PublicProfileResponse,
    UpdateProfileRequest,
    UpdateUserSkillsRequest,
    UserSkillResponse,
)
from app.services.collaboration import compute_collaboration_capabilities
from app.services.friendship import get_friendship_relation, is_friendship_cooldown_active
from app.services.skpi_calculator import calculate_skpi_summary
from app.services.skpi_transcript import (
    build_skpi_transcript_preview,
    get_authorized_skpi_target,
    render_skpi_transcript_pdf,
)
from app.services.visibility import is_target_blocking_viewer, is_viewer_blocking_target

router = APIRouter()


def get_user_skills(db: Session, user_id: int) -> List[UserSkillResponse]:
    rows = (
        db.query(UserSkill, Skill)
        .join(Skill, UserSkill.skill_id == Skill.skill_id)
        .filter(UserSkill.user_id == user_id)
        .all()
    )
    return [
        UserSkillResponse(
            skill_id=s.skill_id,
            nama=s.nama,
            tipe=s.tipe,
            level=us.level or "pemula",
        )
        for us, s in rows
    ]


@router.get("/me", response_model=MyProfileResponse, summary="Ambil Profil Pengguna Aktif Beserta Skills")
def get_my_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    skills = get_user_skills(db, current_user.user_id)
    return MyProfileResponse(
        user_id=current_user.user_id,
        nim=current_user.nim,
        nama=current_user.nama,
        email=current_user.email,
        role=current_user.role,
        jurusan=current_user.jurusan,
        angkatan=current_user.angkatan,
        bio=current_user.bio,
        kontak_url=current_user.kontak_url,
        created_at=current_user.created_at,
        skills=skills,
    )


@router.patch("/me", response_model=MyProfileResponse, summary="Perbarui Data Profil Mandiri")
def update_my_profile(
    payload: UpdateProfileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    data = payload.model_dump(exclude_unset=True)

    if "jurusan" in data:
        # RBAC Protection: Moderator and Admin cannot change their own department via profile
        if current_user.role in ("moderator", "admin"):
            raise ForbiddenError(
                code="FORBIDDEN_OPERATION",
                detail="Moderator dan Admin tidak diizinkan mengubah jurusan sendiri melalui profil. Perubahan harus dilakukan oleh Administrator melalui manajemen staf.",
            )

        if data["jurusan"] is not None:
            norm_jurusan = normalize_jurusan(data["jurusan"], "mahasiswa")
            if not norm_jurusan:
                raise InvalidInputError(
                    code="INVALID_DEPARTMENT",
                    detail=f"Jurusan '{data['jurusan']}' tidak terdaftar dalam program studi resmi kampus",
                )
            data["jurusan"] = norm_jurusan

        # Department locking if student has active or verified portfolios (M07)
        if data.get("jurusan") != current_user.jurusan:
            has_locked_portfolio = (
                db.query(PortfolioItem.portfolio_id)
                .filter(
                    PortfolioItem.user_id == current_user.user_id,
                    PortfolioItem.status_verifikasi.in_(["menunggu_review", "terverifikasi"]),
                )
                .first()
            )
            if has_locked_portfolio:
                raise ConflictError(
                    code="DEPARTMENT_LOCKED_ACTIVE_PORTFOLIO",
                    detail="Jurusan tidak dapat diubah karena Anda memiliki portofolio yang sedang dalam antrean review atau telah terverifikasi resmi.",
                )

    if "nama" in data and not data["nama"]:
        raise InvalidInputError(code="INVALID_NAME", detail="Nama tidak boleh kosong")

    for field, value in data.items():
        setattr(current_user, field, value)

    db.commit()
    db.refresh(current_user)

    skills = get_user_skills(db, current_user.user_id)
    return MyProfileResponse(
        user_id=current_user.user_id,
        nim=current_user.nim,
        nama=current_user.nama,
        email=current_user.email,
        role=current_user.role,
        jurusan=current_user.jurusan,
        angkatan=current_user.angkatan,
        bio=current_user.bio,
        kontak_url=current_user.kontak_url,
        created_at=current_user.created_at,
        skills=skills,
    )


@router.put("/me/skills", response_model=List[UserSkillResponse], summary="Perbarui Seluruh Keahlian & Minat Mahasiswa")
def update_my_skills(
    payload: UpdateUserSkillsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    target_skills = []
    seen_skill_ids = set()

    for item in payload.items:
        skill = None
        if item.skill_id is not None:
            skill = db.query(Skill).filter(Skill.skill_id == item.skill_id).first()
            if not skill:
                raise NotFoundError(
                    code="SKILL_NOT_FOUND",
                    detail=f"Keahlian dengan ID {item.skill_id} tidak ditemukan di master data",
                )
        elif item.nama:
            # Case-insensitive lookup
            skill = (
                db.query(Skill)
                .filter(func.lower(Skill.nama) == func.lower(item.nama))
                .first()
            )
            if not skill:
                try:
                    with db.begin_nested():
                        skill = Skill(nama=item.nama, tipe=item.tipe)
                        db.add(skill)
                        db.flush()
                except IntegrityError:
                    # Handled concurrent creation
                    skill = (
                        db.query(Skill)
                        .filter(func.lower(Skill.nama) == func.lower(item.nama))
                        .first()
                    )

        if skill:
            if skill.skill_id in seen_skill_ids:
                raise InvalidInputError(
                    code="DUPLICATE_SKILL",
                    detail=f"Keahlian '{skill.nama}' duplikat dalam permintaan",
                )
            seen_skill_ids.add(skill.skill_id)
            target_skills.append((skill.skill_id, skill.nama, skill.tipe, item.level))

    # Atomic Replacement
    db.query(UserSkill).filter(UserSkill.user_id == current_user.user_id).delete()

    for sid, _, _, lvl in target_skills:
        db.add(UserSkill(user_id=current_user.user_id, skill_id=sid, level=lvl))

    db.commit()

    return [
        UserSkillResponse(skill_id=sid, nama=snama, tipe=stipe, level=lvl)
        for sid, snama, stipe, lvl in target_skills
    ]


@router.get("/{id}", response_model=PublicProfileResponse, summary="Ambil Profil Publik Mahasiswa")
def get_user_public_profile(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    target_user = db.query(User).filter(User.user_id == id).first()
    if not target_user:
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan")

    is_staff_viewer = current_user.role in ("moderator", "admin")

    # If target has blocked viewer, return 404 to avoid leaking block status (anti-leak)
    # Exemption: Staff (moderator/admin) can always view profiles for verification/moderation
    if not is_staff_viewer and is_target_blocking_viewer(db, viewer_id=current_user.user_id, target_id=id):
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan")

    # If viewer has blocked target, return restricted profile so viewer can unblock
    blocked_by_me = is_viewer_blocking_target(db, viewer_id=current_user.user_id, target_id=id)
    if blocked_by_me and not is_staff_viewer:
        return PublicProfileResponse(
            user_id=target_user.user_id,
            nama=target_user.nama,
            role=target_user.role,
            created_at=target_user.created_at,
            friendship_status="blocked",
            friendship_id=None,
            friendship_direction=None,
            blocked_by_me=True,
            can_friend=False,
            can_block=False,
            can_unblock=True,
            skills=[],
            bio=None,
            kontak_url=None,
            jurusan=None,
            angkatan=None,
            nim=None,
            email=None,
        )

    # Fetch skills
    skills = get_user_skills(db, id)

    friendship_status, friendship_id, friendship_direction = get_friendship_relation(
        db, viewer_id=current_user.user_id, target_id=id
    )

    is_viewer_student = current_user.role == "mahasiswa"
    is_target_student = target_user.role == "mahasiswa"
    is_self = current_user.user_id == target_user.user_id
    target_is_staff = target_user.role in ("moderator", "admin")

    # can_friend: student vs student, not self, status == 'none', not in 24h cooldown
    cooldown_active = False
    if is_viewer_student and is_target_student and not is_self and friendship_status == "none":
        cooldown_active = is_friendship_cooldown_active(
            db, requester_id=current_user.user_id, addressee_id=target_user.user_id
        )

    can_friend = (
        is_viewer_student
        and is_target_student
        and not is_self
        and friendship_status == "none"
        and not cooldown_active
    )

    # can_block: student viewer, not self, target not staff, not already blocked
    can_block = (
        is_viewer_student
        and not is_self
        and not target_is_staff
        and not blocked_by_me
    )

    can_unblock = blocked_by_me

    # Privacy Protection:
    # NIM & Email are ONLY visible to the owner themselves, Kaprodi of the same department, or Admin
    can_view_sensitive = is_self or can_moderate(current_user, target_user.jurusan)
    collab_caps = compute_collaboration_capabilities(db, current_user, [target_user]).get(
        int(target_user.user_id), {}
    )

    return PublicProfileResponse(
        user_id=target_user.user_id,
        nama=target_user.nama,
        jurusan=target_user.jurusan,
        angkatan=target_user.angkatan,
        bio=target_user.bio,
        kontak_url=target_user.kontak_url,
        role=target_user.role,
        created_at=target_user.created_at,
        skills=skills,
        friendship_status=friendship_status,
        friendship_id=friendship_id,
        friendship_direction=friendship_direction,
        blocked_by_me=blocked_by_me,
        can_friend=can_friend,
        can_block=can_block,
        can_unblock=can_unblock,
        nim=target_user.nim if can_view_sensitive else None,
        email=target_user.email if can_view_sensitive else None,
        is_bookmarked=collab_caps.get("is_bookmarked", False),
        bookmark_note=collab_caps.get("bookmark_note"),
        can_bookmark=collab_caps.get("can_bookmark", False),
        can_message=collab_caps.get("can_message", False),
        message_mode=collab_caps.get("message_mode", "forbidden"),
    )


@router.get("/{id}/skpi-summary", response_model=SkpiSummaryResponse, summary="Ambil Ringkasan Poin SKPI Resmi & Capaian Mahasiswa")
def get_user_skpi_summary(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    target_user = db.query(User).filter(User.user_id == id).first()
    if not target_user:
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan")

    is_staff_viewer = current_user.role in ("moderator", "admin")

    # Anti-leak mutual block
    if not is_staff_viewer and is_target_blocking_viewer(db, viewer_id=current_user.user_id, target_id=id):
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan")

    is_owner = current_user.user_id == target_user.user_id
    can_view_private = is_owner or (is_staff_viewer and can_moderate(current_user, target_user.jurusan))

    # Fetch portfolios of target user
    items_query = (
        db.query(PortfolioItem)
        .options(
            selectinload(PortfolioItem.skills).joinedload(PortfolioSkill.skill),
        )
        .filter(PortfolioItem.user_id == id)
        .order_by(PortfolioItem.created_at.desc())
    )

    all_items = items_query.all()
    skpi_calc = calculate_skpi_summary(all_items)

    public_items = []
    for item in all_items:
        if item.status_verifikasi == "terverifikasi" or (item.kategori == "proyek" and item.status_verifikasi != "menunggu_review"):
            skills = [
                SkillBriefResponse(
                    skill_id=ps.skill.skill_id,
                    nama=ps.skill.nama,
                    kategori=ps.skill.tipe,
                )
                for ps in item.skills
                if ps.skill is not None
            ]
            public_items.append(
                PortfolioPublicResponse(
                    portfolio_id=item.portfolio_id,
                    user_id=item.user_id,
                    judul=item.judul,
                    deskripsi=item.deskripsi,
                    tautan_url=item.tautan_url,
                    gambar_url=item.gambar_url,
                    kategori=item.kategori,
                    nomor_dokumen=mask_document_number(item.nomor_dokumen) if item.kategori != "proyek" else None,
                    penerbit=item.penerbit,
                    tanggal_terbit=item.tanggal_terbit,
                    has_file=bool(item.file_url),
                    status_verifikasi=item.status_verifikasi,
                    created_at=item.created_at,
                    skills=skills,
                )
            )

    return SkpiSummaryResponse(
        user_id=id,
        total_poin=skpi_calc["total_poin"],
        total_terverifikasi=skpi_calc["total_terverifikasi"],
        menunggu_review=skpi_calc["total_menunggu"] if can_view_private else None,
        jumlah_per_kategori=skpi_calc["jumlah_per_kategori"],
        poin_per_kategori=skpi_calc["poin_per_kategori"],
        items=public_items,
    )


@router.get(
    "/{id}/skpi-transcript-preview",
    response_model=SkpiTranscriptPreviewResponse,
    summary="Pratinjau Transkrip SKPI Resmi Khusus Item Terverifikasi (US-25)",
)
def get_skpi_transcript_preview(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mengambil pratinjau transkrip SKPI resmi & status kelayakan unduh PDF (Pemilik, Kaprodi se-prodi, Admin)."""
    target_user = get_authorized_skpi_target(db, id, current_user)
    preview, _ = build_skpi_transcript_preview(db, target_user, current_user)
    return preview


@router.get(
    "/{id}/skpi-transcript.pdf",
    response_class=Response,
    responses={
        200: {
            "content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
            "description": "Berkas PDF Transkrip Portofolio & SKPI Resmi (Cache-Control: no-store)",
        }
    },
    summary="Unduh Berkas PDF Transkrip SKPI Resmi (US-25)",
)
def download_skpi_transcript_pdf(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Menghasilkan dan mengunduh PDF Transkrip SKPI resmi dengan kode verifikasi & Cache-Control: no-store."""
    from datetime import datetime, timezone

    target_user = get_authorized_skpi_target(db, id, current_user)
    preview, transcript = build_skpi_transcript_preview(db, target_user, current_user)

    if not preview.can_download_pdf or not transcript:
        raise ConflictError(
            code="NO_VERIFIED_PORTFOLIO",
            detail=preview.disabled_reason
            or "Belum ada capaian berstatus terverifikasi untuk diekspor menjadi PDF.",
        )

    transcript.download_count = int(transcript.download_count or 0) + 1
    transcript.last_downloaded_at = datetime.now(timezone.utc)
    db.commit()

    pdf_bytes = render_skpi_transcript_pdf(preview)
    safe_nim = "".join(ch for ch in (target_user.nim or str(target_user.user_id)) if ch.isalnum() or ch in "-_")
    filename = f"Transkrip-SKPI-{safe_nim}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "Pragma": "no-cache",
        },
    )
