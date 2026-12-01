from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.models.entities import Friendship, Notification, PortfolioItem, Report, User


def _make_user(
    db: Session,
    nama: str = "User",
    role: str = "mahasiswa",
    jurusan: str = "Teknik Informatika",
) -> User:
    uid = uuid4().hex[:8]
    u = User(
        nim=f"BRS-{uid}",
        nama=f"{nama} {uid}",
        email=f"brs-{uid}@campus.ac.id",
        password_hash="fakehash",
        role=role,
        jurusan=jurusan,
        angkatan=2022,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _headers(u: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token(subject=u.user_id)}"}


def test_private_bookmarks_crud_search_and_block_exclusion(
    client: TestClient, db_session: Session
):
    seeker = _make_user(db_session, "Seeker")
    cand1 = _make_user(db_session, "Andi Backend", jurusan="Teknik Informatika")
    cand2 = _make_user(db_session, "Budi Designer", jurusan="Sistem Informasi")

    # Tolak bookmark diri sendiri
    assert (
        client.put(
            f"/api/v1/bookmarks/{seeker.user_id}",
            json={"catatan": "Diri sendiri"},
            headers=_headers(seeker),
        ).status_code
        == 422
    )

    # Simpan bookmark privat + catatan (0 notifikasi ke target!)
    put_res = client.put(
        f"/api/v1/bookmarks/{cand1.user_id}",
        json={"catatan": "Kandidat kuat arsitektur API & FastAPI"},
        headers=_headers(seeker),
    )
    assert put_res.status_code == 200
    assert put_res.json()["is_bookmarked"] is True
    assert client.put(
        f"/api/v1/bookmarks/{cand2.user_id}",
        json={"catatan": "Desain antarmuka Figma"},
        headers=_headers(seeker),
    ).status_code == 200

    assert db_session.query(Notification).filter(Notification.user_id == cand1.user_id).count() == 0

    # Refleksi di GET /users/{id} & GET /search
    prof = client.get(f"/api/v1/users/{cand1.user_id}", headers=_headers(seeker)).json()
    assert prof["is_bookmarked"] is True
    assert prof["bookmark_note"] == "Kandidat kuat arsitektur API & FastAPI"
    assert prof["can_message"] is True
    assert prof["message_mode"] == "request"

    # Search filter q di GET /bookmarks
    bm_list = client.get("/api/v1/bookmarks?q=FastAPI", headers=_headers(seeker)).json()
    assert bm_list["total"] == 1
    assert bm_list["items"][0]["target_user_id"] == cand1.user_id

    # Mutual block menyembunyikan bookmark (exclude_hidden)
    assert client.post("/api/v1/blocks", json={"blocked_id": cand1.user_id}, headers=_headers(seeker)).status_code == 201
    bm_after_block = client.get("/api/v1/bookmarks", headers=_headers(seeker)).json()
    assert all(it["target_user_id"] != cand1.user_id for it in bm_after_block["items"])

    # Hapus bookmark idempoten
    del1 = client.delete(f"/api/v1/bookmarks/{cand2.user_id}", headers=_headers(seeker))
    del2 = client.delete(f"/api/v1/bookmarks/{cand2.user_id}", headers=_headers(seeker))
    assert del1.status_code == 200 and del1.json()["is_bookmarked"] is False
    assert del2.status_code == 200 and del2.json()["is_bookmarked"] is False


def test_polymorphic_reports_anti_idor_and_dm_snapshot_after_takedown(
    client: TestClient, db_session: Session
):
    sender = _make_user(db_session, "SenderTI", jurusan="Teknik Informatika")
    victim = _make_user(db_session, "VictimSI", jurusan="Sistem Informasi")
    outsider = _make_user(db_session, "Outsider", jurusan="Teknik Informatika")
    kaprodi_ti = _make_user(db_session, "KaprodiTI", role="moderator", jurusan="Teknik Informatika")
    kaprodi_si = _make_user(db_session, "KaprodiSI", role="moderator", jurusan="Sistem Informasi")

    db_session.add(Friendship(requester_id=sender.user_id, addressee_id=victim.user_id, status="diterima"))
    db_session.commit()

    m1 = client.post(
        "/api/v1/conversations/direct",
        json={"recipient_id": victim.user_id, "isi": "Pesan konteks ke-1", "client_message_id": "uuid-rep-msg-01"},
        headers=_headers(sender),
    ).json()
    conv_id = m1["conversation"]["conversation_id"]
    m2 = client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        json={"isi": "Kata kasar pelanggaran berat dalam DM!", "client_message_id": "uuid-rep-msg-02"},
        headers=_headers(sender),
    ).json()
    m3 = client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        json={"isi": "Tolong hentikan pesan seperti itu.", "client_message_id": "uuid-rep-msg-03"},
        headers=_headers(victim),
    ).json()
    assert m3["message_id"] > m2["message_id"]
    target_msg_id = m2["message_id"]

    # Anti-IDOR: non-peserta & pengirim sendiri -> 404
    assert (
        client.post(
            "/api/v1/reports",
            json={"target_type": "message", "target_id": target_msg_id, "kategori_laporan": "ujaran_kebencian"},
            headers=_headers(outsider),
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/reports",
            json={"target_type": "message", "target_id": target_msg_id, "kategori_laporan": "ujaran_kebencian"},
            headers=_headers(sender),
        ).status_code
        == 404
    )

    # Korban lintas prodi melaporkan m2 -> diteruskan ke prodi terlapor (TI) + snapshot 3 pesan
    rep = client.post(
        "/api/v1/reports",
        json={"target_type": "message", "target_id": target_msg_id, "kategori_laporan": "ujaran_kebencian"},
        headers=_headers(victim),
    )
    assert rep.status_code == 201
    rep_data = rep.json()
    assert rep_data["forwarded_to_department"] == "Teknik Informatika"
    assert len(rep_data["reported_message"]["context_messages"]) == 3
    report_id = rep_data["report_id"]

    # Kaprodi SI (bukan prodi pengirim terlapor) ditolak 403; Kaprodi TI berwenang mengeksekusi pesan_dihapus
    assert (
        client.patch(
            f"/api/v1/reports/{report_id}",
            json={
                "status": "selesai",
                "tindakan_diambil": "pesan_dihapus",
                "catatan_tinjauan": "Mencoba akses lintas yurisdiksi",
            },
            headers=_headers(kaprodi_si),
        ).status_code
        == 403
    )

    act = client.patch(
        f"/api/v1/reports/{report_id}",
        json={
            "status": "selesai",
            "tindakan_diambil": "pesan_dihapus",
            "catatan_tinjauan": "Melanggar etika komunikasi mahasiswa.",
        },
        headers=_headers(kaprodi_ti),
    )
    assert act.status_code == 200
    assert act.json()["tindakan_diambil"] == "pesan_dihapus"

    # Room chat sekarang menampilkan tombstone netral, sementara snapshot bukti di laporan tetap utuh!
    room_after = client.get(f"/api/v1/conversations/{conv_id}/messages", headers=_headers(victim)).json()
    tomb_m2 = next(it for it in room_after["items"] if it["message_id"] == target_msg_id)
    assert tomb_m2["is_deleted"] is True
    assert tomb_m2["isi"] == "Pesan ini telah dihapus oleh moderator"

    audit_list = client.get(
        "/api/v1/reports?target_type=message&status=selesai", headers=_headers(kaprodi_ti)
    ).json()
    rep_row = next(r for r in audit_list if r["report_id"] == report_id)
    assert rep_row["content_snapshot"] == "Kata kasar pelanggaran berat dalam DM!"
    assert len(rep_row["reported_message"]["context_messages"]) == 3
    assert any(
        cm["is_reported_target"] and cm["isi"] == "Kata kasar pelanggaran berat dalam DM!"
        for cm in rep_row["reported_message"]["context_messages"]
    )
    assert db_session.query(Report).filter(Report.report_id == report_id).first() is not None


def test_skpi_transcript_preview_pdf_unicode_and_verification_rbac(
    client: TestClient, db_session: Session
):
    student = _make_user(db_session, "MahasiswaSKPI", jurusan="Teknik Informatika")
    other_student = _make_user(db_session, "OtherMhs", jurusan="Teknik Informatika")
    kaprodi_ti = _make_user(db_session, "KaprodiTI", role="moderator", jurusan="Teknik Informatika")
    kaprodi_si = _make_user(db_session, "KaprodiSI", role="moderator", jurusan="Sistem Informasi")
    admin = _make_user(db_session, "Admin", role="admin", jurusan="Kemahasiswaan")

    # 1. Akun dengan 0 dokumen terverifikasi (hanya 1 proyek draft) -> PDF ditolak 409 & can_download_pdf=False
    draft_proj = PortfolioItem(
        user_id=student.user_id,
        judul="Proyek Belum Diverifikasi",
        kategori="proyek",
        status_verifikasi="draft",
    )
    db_session.add(draft_proj)
    db_session.commit()

    prev_empty = client.get(f"/api/v1/users/{student.user_id}/skpi-transcript-preview", headers=_headers(student))
    assert prev_empty.status_code == 200
    assert prev_empty.json()["total_terverifikasi"] == 0
    assert prev_empty.json()["can_download_pdf"] is False
    assert prev_empty.json()["disabled_reason"] is not None
    assert (
        client.get(f"/api/v1/users/{student.user_id}/skpi-transcript.pdf", headers=_headers(student)).status_code
        == 409
    )

    # 2. Tambah capaian terverifikasi dengan karakter non-ASCII & judul panjang (<=150 char DB limit)
    long_unicode_title = (
        "Analisis Optimasi Kinerja Jaringan Saraf Tiruan α-β & Evaluasi Model — "
        "Studi Kasus Pengolahan Citra Medis di Café Riset 2026"
    )
    art = PortfolioItem(
        user_id=student.user_id,
        judul=long_unicode_title,
        kategori="artikel_ilmiah",
        penerbit="Jurnal Riset — Café Scientifique",
        nomor_dokumen="10.1000/test-doi-2026",
        tanggal_terbit=date(2026, 5, 20),
        status_verifikasi="terverifikasi",
        diverifikasi_oleh=kaprodi_ti.user_id,
        verified_at=datetime.now(timezone.utc).replace(tzinfo=None),
    )
    cert = PortfolioItem(
        user_id=student.user_id,
        judul="Sertifikat Cloud Architect",
        kategori="sertifikat",
        penerbit="Cloud Native Foundation",
        nomor_dokumen="CERT-998877",
        tanggal_terbit=date(2026, 4, 10),
        status_verifikasi="terverifikasi",
        diverifikasi_oleh=kaprodi_ti.user_id,
        verified_at=datetime.now(timezone.utc).replace(tzinfo=None),
    )
    db_session.add_all([art, cert])
    db_session.commit()

    prev = client.get(f"/api/v1/users/{student.user_id}/skpi-transcript-preview", headers=_headers(student))
    assert prev.status_code == 200
    pdata = prev.json()
    assert pdata["total_terverifikasi"] == 2
    assert pdata["total_poin"] == 3  # artikel_ilmiah=2 + sertifikat=1
    assert pdata["poin_per_kategori"]["artikel_ilmiah"] == 2
    assert pdata["poin_per_kategori"]["sertifikat"] == 1
    assert pdata["can_download_pdf"] is True
    vcode = pdata["verification_code"]
    assert vcode and vcode.startswith("CF-SKPI-")

    # Download PDF non-ASCII sukses + Cache-Control: no-store
    pdf_res = client.get(f"/api/v1/users/{student.user_id}/skpi-transcript.pdf", headers=_headers(student))
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.headers.get("cache-control") == "no-store"
    assert pdf_res.content[:4] == b"%PDF"

    # Endpoint verifikasi mengembalikan metadata matching dengan verification_code preview & PDF
    ver_res = client.get(f"/api/v1/skpi-transcripts/verify/{vcode}", headers=_headers(admin))
    assert ver_res.status_code == 200
    assert ver_res.json()["is_valid"] is True
    assert ver_res.json()["verification_code"] == vcode
    assert ver_res.json()["total_poin"] == 3
    assert ver_res.json()["student_nim"] == student.nim

    # RBAC: Mahasiswa lain & Kaprodi lintas prodi -> 403; Kaprodi se-prodi & Admin -> 200
    assert (
        client.get(f"/api/v1/users/{student.user_id}/skpi-transcript-preview", headers=_headers(other_student)).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/users/{student.user_id}/skpi-transcript.pdf", headers=_headers(other_student)).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/users/{student.user_id}/skpi-transcript-preview", headers=_headers(kaprodi_si)).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/users/{student.user_id}/skpi-transcript.pdf", headers=_headers(kaprodi_ti)).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/users/{student.user_id}/skpi-transcript.pdf", headers=_headers(admin)).status_code
        == 200
    )
    assert client.get("/api/v1/skpi-transcripts/verify/CF-SKPI-NOTEXIST", headers=_headers(admin)).status_code == 404
