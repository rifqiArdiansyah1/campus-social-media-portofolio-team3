import hashlib
import json
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Tuple

from fpdf import FPDF
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import can_moderate
from app.models.entities import PortfolioItem, SkpiTranscript, User
from app.schemas.portfolio import (
    SkpiCategoryBreakdown,
    SkpiTranscriptItemResponse,
    SkpiTranscriptPreviewResponse,
    SkpiTranscriptStudentInfo,
    mask_document_number,
)
from app.services.skpi_calculator import POIN_WEIGHTS
from app.services.visibility import is_target_blocking_viewer, is_viewer_blocking_target

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"


def get_authorized_skpi_target(db: Session, target_user_id: int, viewer: User) -> User:
    """
    Enforces strict FR-19 access control for SKPI Transcript preview & PDF export:
    - Nonexistent or mutually blocked (for non-staff) -> 404
    - Allowed ONLY for profile owner, Kaprodi of matching normalized prodi, or Admin -> else 403
    """
    target_user = db.query(User).filter(User.user_id == target_user_id).first()
    if not target_user:
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan.")

    is_staff_viewer = viewer.role in ("moderator", "admin")
    if not is_staff_viewer and (
        is_target_blocking_viewer(db, viewer.user_id, target_user.user_id)
        or is_viewer_blocking_target(db, viewer.user_id, target_user.user_id)
    ):
        raise NotFoundError(code="USER_NOT_FOUND", detail="Pengguna tidak ditemukan.")

    is_owner = int(viewer.user_id) == int(target_user.user_id)
    if not is_owner and not can_moderate(viewer, target_user.jurusan):
        raise ForbiddenError(
            code="FORBIDDEN_SKPI_ACCESS",
            detail="Transkrip SKPI resmi hanya dapat diakses oleh pemilik, Kaprodi se-prodi, atau Admin.",
        )

    return target_user


def build_skpi_transcript_preview(
    db: Session,
    target_user: User,
    issuer: User,
) -> Tuple[SkpiTranscriptPreviewResponse, SkpiTranscript | None]:
    """
    Builds verified-only SKPI transcript preview and creates/retrieves the persisted
    verification code record in skpi_transcripts whenever total_terverifikasi > 0.
    """
    verified_items = (
        db.query(PortfolioItem)
        .options(joinedload(PortfolioItem.verifier))
        .filter(
            PortfolioItem.user_id == target_user.user_id,
            PortfolioItem.status_verifikasi == "terverifikasi",
        )
        .order_by(PortfolioItem.tanggal_terbit.desc().nullslast(), PortfolioItem.created_at.desc(), PortfolioItem.portfolio_id.asc())
        .all()
    )

    counts = {"skpi": 0, "sertifikat": 0, "artikel_ilmiah": 0, "proyek": 0}
    points = {"skpi": 0, "sertifikat": 0, "artikel_ilmiah": 0, "proyek": 0}
    item_responses = []

    for it in verified_items:
        cat = it.kategori if it.kategori in counts else "skpi"
        poin = int(POIN_WEIGHTS.get(cat, 0))
        counts[cat] += 1
        points[cat] += poin
        item_responses.append(
            SkpiTranscriptItemResponse(
                portfolio_id=it.portfolio_id,
                judul=it.judul,
                kategori=cat,
                penerbit=it.penerbit,
                nomor_dokumen_masked=mask_document_number(it.nomor_dokumen) if cat != "proyek" else None,
                tanggal_terbit=it.tanggal_terbit,
                poin_skpi=poin,
                verified_at=it.verified_at,
                verifier_nama=it.verifier.nama if it.verifier else None,
            )
        )

    total_terverifikasi = len(verified_items)
    total_poin = sum(points.values())

    student_info = SkpiTranscriptStudentInfo(
        user_id=target_user.user_id,
        nama=target_user.nama,
        nim=target_user.nim,
        jurusan=target_user.jurusan,
        angkatan=target_user.angkatan,
    )

    if total_terverifikasi == 0:
        return (
            SkpiTranscriptPreviewResponse(
                student=student_info,
                total_poin=0,
                total_terverifikasi=0,
                jumlah_per_kategori=SkpiCategoryBreakdown(**counts),
                poin_per_kategori=SkpiCategoryBreakdown(**points),
                items=[],
                can_view_transcript=True,
                can_download_pdf=False,
                disabled_reason="Belum ada portofolio atau capaian berstatus terverifikasi.",
                verification_code=None,
                generated_at=None,
            ),
            None,
        )

    snapshot_payload = {
        "user_id": int(target_user.user_id),
        "nim": target_user.nim,
        "nama": target_user.nama,
        "jurusan": target_user.jurusan,
        "items": [
            [
                int(it.portfolio_id),
                it.kategori,
                it.judul,
                int(POIN_WEIGHTS.get(it.kategori, 0)),
                it.verified_at.isoformat() if it.verified_at else None,
            ]
            for it in sorted(verified_items, key=lambda x: x.portfolio_id)
        ],
    }
    snapshot_hash = hashlib.sha256(
        json.dumps(snapshot_payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    transcript = (
        db.query(SkpiTranscript)
        .filter(
            SkpiTranscript.user_id == target_user.user_id,
            SkpiTranscript.snapshot_hash == snapshot_hash,
        )
        .first()
    )
    if not transcript:
        code = f"CF-SKPI-{secrets.token_hex(4).upper()}"
        stmt = (
            pg_insert(SkpiTranscript)
            .values(
                verification_code=code,
                user_id=target_user.user_id,
                issued_by=issuer.user_id,
                snapshot_hash=snapshot_hash,
                total_poin=total_poin,
                total_terverifikasi=total_terverifikasi,
                download_count=0,
                created_at=datetime.now(timezone.utc),
            )
            .on_conflict_do_nothing(constraint="uq_skpi_transcript_snapshot")
        )
        db.execute(stmt)
        db.commit()
        transcript = (
            db.query(SkpiTranscript)
            .filter(
                SkpiTranscript.user_id == target_user.user_id,
                SkpiTranscript.snapshot_hash == snapshot_hash,
            )
            .first()
        )

    return (
        SkpiTranscriptPreviewResponse(
            student=student_info,
            total_poin=total_poin,
            total_terverifikasi=total_terverifikasi,
            jumlah_per_kategori=SkpiCategoryBreakdown(**counts),
            poin_per_kategori=SkpiCategoryBreakdown(**points),
            items=item_responses,
            can_view_transcript=True,
            can_download_pdf=True,
            disabled_reason=None,
            verification_code=transcript.verification_code,
            generated_at=transcript.created_at,
        ),
        transcript,
    )


def render_skpi_transcript_pdf(preview: SkpiTranscriptPreviewResponse) -> bytes:
    """Renders official Unicode SKPI Transcript PDF via fpdf2 + bundled Inter TTF fonts."""
    regular_font = FONT_DIR / "Inter-Regular.ttf"
    bold_font = FONT_DIR / "Inter-Bold.ttf"

    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_font("Inter", "", str(regular_font))
    pdf.add_font("Inter", "B", str(bold_font))

    pdf.add_page()

    # Header
    pdf.set_font("Inter", "B", 15)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 8, "TRANSKRIP PORTOFOLIO & SKPI RESMI", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Inter", "", 9.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(
        0,
        5,
        "CampusFolio — Surat Keterangan Pendamping Ijazah & Capaian Mahasiswa Terverifikasi",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(3)
    pdf.set_draw_color(203, 213, 225)
    pdf.line(10, pdf.get_y(), 200, pdf.get_y())
    pdf.ln(4)

    # Student metadata
    pdf.set_text_color(15, 23, 42)
    meta_rows = [
        ("Nama Mahasiswa", preview.student.nama),
        ("NIM", preview.student.nim or "-"),
        ("Program Studi", preview.student.jurusan or "-"),
        ("Angkatan", str(preview.student.angkatan) if preview.student.angkatan else "-"),
        ("Kode Verifikasi", preview.verification_code or "-"),
    ]
    for label, value in meta_rows:
        pdf.set_font("Inter", "B", 9.5)
        pdf.cell(42, 6, label)
        pdf.set_font("Inter", "", 9.5)
        pdf.multi_cell(0, 6, f": {value}", new_x="LMARGIN", new_y="NEXT")

    pdf.ln(3)

    # Summary KPI Box
    pdf.set_fill_color(248, 250, 252)
    pdf.set_font("Inter", "B", 10)
    summary_line = (
        f"Total Poin SKPI: {preview.total_poin}   |   "
        f"Dokumen Terverifikasi: {preview.total_terverifikasi}   |   "
        f"SKPI: {preview.jumlah_per_kategori.skpi} ({preview.poin_per_kategori.skpi} pt)   |   "
        f"Sertifikat: {preview.jumlah_per_kategori.sertifikat} ({preview.poin_per_kategori.sertifikat} pt)   |   "
        f"Artikel Ilmiah: {preview.jumlah_per_kategori.artikel_ilmiah} ({preview.poin_per_kategori.artikel_ilmiah} pt)   |   "
        f"Proyek: {preview.jumlah_per_kategori.proyek}"
    )
    pdf.multi_cell(0, 7, summary_line, border=1, fill=True, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(5)

    # Items List (cards/table rows supporting arbitrary non-ASCII & long titles)
    pdf.set_font("Inter", "B", 10.5)
    pdf.cell(0, 7, "Daftar Capaian Terverifikasi", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(1)

    for idx, item in enumerate(preview.items, start=1):
        pdf.set_font("Inter", "B", 9.5)
        pdf.set_text_color(15, 23, 42)
        cat_label = item.kategori.replace("_", " ").upper()
        pdf.multi_cell(
            0,
            5.5,
            f"{idx}. [{cat_label}] {item.judul} (+{item.poin_skpi} Poin)",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        pdf.set_font("Inter", "", 8.5)
        pdf.set_text_color(71, 85, 105)
        detail_parts = [
            f"Penerbit: {item.penerbit or '-'}",
            f"No. Dok: {item.nomor_dokumen_masked or '-'}",
            f"Tanggal: {item.tanggal_terbit.isoformat() if item.tanggal_terbit else '-'}",
            f"Verifikator: {item.verifier_nama or 'Staf Akademik'}",
        ]
        pdf.multi_cell(0, 5, "   " + " | ".join(detail_parts), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1.5)

    # Verification Footer
    pdf.ln(4)
    pdf.set_draw_color(203, 213, 225)
    pdf.line(10, pdf.get_y(), 200, pdf.get_y())
    pdf.ln(3)
    pdf.set_font("Inter", "", 8)
    pdf.set_text_color(100, 116, 139)
    gen_ts = (
        preview.generated_at.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        if preview.generated_at
        else datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    )
    pdf.multi_cell(
        0,
        4.5,
        f"Dokumen dihasilkan secara resmi oleh CampusFolio pada {gen_ts}. "
        f"Validasi keaslian melalui endpoint /api/v1/skpi-transcripts/verify/{preview.verification_code or '-'}.",
    )

    return bytes(pdf.output())
