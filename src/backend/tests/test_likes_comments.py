from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.models.entities import ModerationRecord, Notification, Post, PostComment, User
from app.services.ai_engine.moderator import ContentModerator, get_moderator_engine


def _make_user(
    db: Session,
    nama: str = "User",
    role: str = "mahasiswa",
    jurusan: str = "Teknik Informatika",
) -> User:
    uid = uuid4().hex[:8]
    u = User(
        nim=f"LC-{uid}",
        nama=f"{nama} {uid}",
        email=f"lc-{uid}@campus.ac.id",
        password_hash="fakehash",
        role=role,
        jurusan=jurusan,
        angkatan=2023,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _headers(u: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token(subject=u.user_id)}"}


def _make_post(db: Session, author: User, isi: str = "Postingan kolaborasi") -> Post:
    p = Post(user_id=author.user_id, isi=isi, tipe="umum", status="tayang")
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def test_likes_idempotency_staff_permissions_and_block_filtering(
    client: TestClient, db_session: Session
):
    author = _make_user(db_session, "Author")
    liker_b = _make_user(db_session, "LikerB")
    liker_c = _make_user(db_session, "LikerC")
    kaprodi = _make_user(db_session, "Kaprodi", role="moderator", jurusan="Teknik Informatika")
    admin = _make_user(db_session, "Admin", role="admin", jurusan="Kemahasiswaan")
    post = _make_post(db_session, author)

    # Mahasiswa, Kaprodi, dan Admin boleh Like di feed terbuka (idempoten)
    for actor in (liker_b, liker_b, kaprodi, admin, liker_c):
        res = client.put(f"/api/v1/posts/{post.post_id}/like", headers=_headers(actor))
        assert res.status_code == 200
        assert res.json()["is_liked"] is True

    detail = client.get(f"/api/v1/posts/{post.post_id}", headers=_headers(author)).json()
    assert detail["likes_count"] == 4
    assert detail["can_like"] is True
    assert detail["can_comment"] is True

    # Notifikasi post_disukai diagregasi 1 baris per post
    notifs = (
        db_session.query(Notification)
        .filter(Notification.user_id == author.user_id, Notification.jenis == "post_disukai")
        .all()
    )
    assert len(notifs) == 1
    assert "orang lainnya" in notifs[0].isi

    # B memblokir C -> dari kacamata B, C tidak dihitung & tidak muncul di daftar liker
    assert (
        client.post("/api/v1/blocks", json={"blocked_id": liker_c.user_id}, headers=_headers(liker_b)).status_code
        == 201
    )
    likes_view_b = client.get(f"/api/v1/posts/{post.post_id}/likes", headers=_headers(liker_b))
    assert likes_view_b.status_code == 200
    b_data = likes_view_b.json()
    assert b_data["total"] == 3
    assert all(item["user_id"] != liker_c.user_id for item in b_data["items"])

    # Penulis memblokir C -> C mendapat 404 saat mencoba like/lihat liker
    assert (
        client.post("/api/v1/blocks", json={"blocked_id": liker_c.user_id}, headers=_headers(author)).status_code
        == 201
    )
    assert client.put(f"/api/v1/posts/{post.post_id}/like", headers=_headers(liker_c)).status_code == 404
    assert client.get(f"/api/v1/posts/{post.post_id}/likes", headers=_headers(liker_c)).status_code == 404

    # Unlike idempoten
    del1 = client.delete(f"/api/v1/posts/{post.post_id}/like", headers=_headers(liker_b))
    del2 = client.delete(f"/api/v1/posts/{post.post_id}/like", headers=_headers(liker_b))
    assert del1.status_code == 200 and del1.json()["is_liked"] is False
    assert del2.status_code == 200 and del2.json()["likes_count"] == del1.json()["likes_count"]


def test_comments_depth_1_ai2_tombstone_and_notifications(
    client: TestClient, db_session: Session
):
    author = _make_user(db_session, "Author")
    student_b = _make_user(db_session, "StudentB")
    kaprodi = _make_user(db_session, "Kaprodi", role="moderator", jurusan="Teknik Informatika")
    admin = _make_user(db_session, "Admin", role="admin", jurusan="Kemahasiswaan")
    post = _make_post(db_session, author)

    # Komentar ke-1 & ke-2 dari B -> keduanya harus memicu notifikasi (ref_type='comment')
    c1 = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Komentar pertama sangat bagus!"},
        headers=_headers(student_b),
    )
    c2 = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Komentar kedua tetap masuk notifikasi!"},
        headers=_headers(student_b),
    )
    assert c1.status_code == 201 and c2.status_code == 201
    c1_id = c1.json()["comment_id"]

    notifs = (
        db_session.query(Notification)
        .filter(Notification.user_id == author.user_id, Notification.jenis == "komentar_baru")
        .all()
    )
    assert len(notifs) == 2
    assert {n.ref_type for n in notifs} == {"comment"}

    # Badge peran resmi
    c_kap = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Pembinaan prodi untuk riset ini.", "parent_comment_id": c1_id},
        headers=_headers(kaprodi),
    )
    c_adm = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Apresiasi dari Kemahasiswaan.", "parent_comment_id": c1_id},
        headers=_headers(admin),
    )
    c_own = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Terima kasih masukannya!", "parent_comment_id": c1_id},
        headers=_headers(author),
    )
    assert c_kap.status_code == 201 and c_kap.json()["author"]["role_badge"] == "Kaprodi Teknik Informatika"
    assert c_adm.status_code == 201 and c_adm.json()["author"]["role_badge"] == "Admin"
    assert c_own.status_code == 201 and c_own.json()["author"]["role_badge"] == "Pembuat Postingan"

    # Tambah balasan ke-4 & uji limit 3 preview + GET /comments/{id}/replies
    c_rep4 = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Balasan keempat", "parent_comment_id": c1_id},
        headers=_headers(student_b),
    )
    assert c_rep4.status_code == 201
    rep1_id = c_kap.json()["comment_id"]

    # Depth-2 reply wajib ditolak 422
    too_deep = client.post(
        f"/api/v1/posts/{post.post_id}/comments",
        json={"isi": "Balasan tingkat 2", "parent_comment_id": rep1_id},
        headers=_headers(student_b),
    )
    assert too_deep.status_code == 422
    assert too_deep.json()["code"] == "MAX_COMMENT_DEPTH_EXCEEDED"

    # Cross-post reply wajib ditolak 404
    other_post = _make_post(db_session, student_b, "Postingan lain")
    cross = client.post(
        f"/api/v1/posts/{other_post.post_id}/comments",
        json={"isi": "Lintas post", "parent_comment_id": c1_id},
        headers=_headers(student_b),
    )
    assert cross.status_code == 404

    # AI-2 timeout graceful degradation -> menunggu_review (tersembunyi dari publik)
    class _FailingMod(ContentModerator):
        def moderate_text(self, post_id: str, content: str):
            raise RuntimeError("AI timeout/error simulation")

    client.app.dependency_overrides[get_moderator_engine] = lambda: _FailingMod()
    try:
        pending_res = client.post(
            f"/api/v1/posts/{post.post_id}/comments",
            json={"isi": "Komentar saat AI gagal"},
            headers=_headers(student_b),
        )
        assert pending_res.status_code == 201
        assert pending_res.json()["status"] == "menunggu_review"
    finally:
        client.app.dependency_overrides.pop(get_moderator_engine, None)

    # Publik (student_c) tidak melihat komentar pending milik B
    student_c = _make_user(db_session, "StudentC")
    thread_c = client.get(f"/api/v1/posts/{post.post_id}/comments?sort=terlama", headers=_headers(student_c))
    assert thread_c.status_code == 200
    root_ids = [item["comment_id"] for item in thread_c.json()["items"]]
    assert pending_res.json()["comment_id"] not in root_ids

    c1_item = next(item for item in thread_c.json()["items"] if item["comment_id"] == c1_id)
    assert c1_item["replies_count"] == 4
    assert len(c1_item["replies"]) == 3

    replies_page = client.get(f"/api/v1/comments/{c1_id}/replies?limit=2", headers=_headers(student_c))
    assert replies_page.status_code == 200
    assert replies_page.json()["total"] == 4
    assert replies_page.json()["has_more"] is True
    assert len(replies_page.json()["items"]) == 2

    # Hapus komentar c1 yang memiliki balasan -> tombstone anonim bagi publik
    del_c1 = client.delete(f"/api/v1/comments/{c1_id}", headers=_headers(student_b))
    assert del_c1.status_code == 200

    thread_after = client.get(f"/api/v1/posts/{post.post_id}/comments", headers=_headers(student_c)).json()
    tomb = next(item for item in thread_after["items"] if item["comment_id"] == c1_id)
    assert tomb["is_deleted"] is True
    assert tomb["user_id"] is None
    assert tomb["author"] is None
    assert tomb["status"] is None
    assert tomb["replies_count"] == 4

    # Edit komentar c2 oleh pemilik
    patch_res = client.patch(
        f"/api/v1/comments/{c2.json()['comment_id']}",
        json={"isi": "Komentar kedua sudah diedit rapi."},
        headers=_headers(student_b),
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["edited_at"] is not None
    assert patch_res.json()["isi"] == "Komentar kedua sudah diedit rapi."


def test_comment_moderation_cross_prodi_readonly_and_staff_deletion_survival(
    client: TestClient, db_session: Session
):
    ti_author = _make_user(db_session, "TIAuthor", jurusan="Teknik Informatika")
    si_commenter = _make_user(db_session, "SICommenter", jurusan="Sistem Informasi")
    kaprodi_ti = _make_user(db_session, "KaprodiTI", role="moderator", jurusan="Teknik Informatika")
    kaprodi_si = _make_user(db_session, "KaprodiSI", role="moderator", jurusan="Sistem Informasi")
    post_ti = _make_post(db_session, ti_author)

    # Komentar kata kasar oleh mahasiswa SI di atas postingan TI -> menunggu_review
    flagged = client.post(
        f"/api/v1/posts/{post_ti.post_id}/comments",
        json={"isi": "Dasar tolol banget komentar ini!"},
        headers=_headers(si_commenter),
    )
    assert flagged.status_code == 201
    flagged_id = flagged.json()["comment_id"]
    assert flagged.json()["status"] == "menunggu_review"

    # Kaprodi TI melihat read-only (can_decide=False), Kaprodi SI berhak memutuskan (can_decide=True)
    q_ti = client.get("/api/v1/moderation/comments/queue", headers=_headers(kaprodi_ti)).json()
    ti_entry = next(x for x in q_ti if x["comment_id"] == flagged_id)
    assert ti_entry["can_decide"] is False
    assert ti_entry["forwarded_to_department"] == "Sistem Informasi"

    forbid = client.post(
        f"/api/v1/moderation/comments/{flagged_id}/decision",
        json={"keputusan": "setujui"},
        headers=_headers(kaprodi_ti),
    )
    assert forbid.status_code == 403

    q_si = client.get("/api/v1/moderation/comments/queue", headers=_headers(kaprodi_si)).json()
    si_entry = next(x for x in q_si if x["comment_id"] == flagged_id)
    assert si_entry["can_decide"] is True

    approve = client.post(
        f"/api/v1/moderation/comments/{flagged_id}/decision",
        json={"keputusan": "setujui"},
        headers=_headers(kaprodi_si),
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "tayang"

    # Takedown oleh Kaprodi SI lalu hapus akun staf -> tidak melanggar CHECK & snapshot audit bertahan
    td = client.post(
        f"/api/v1/comments/{flagged_id}/takedown",
        json={"alasan_hapus": "Pelanggaran etika diskusi prodi."},
        headers=_headers(kaprodi_si),
    )
    assert td.status_code == 200 and td.json()["status"] == "dihapus"

    db_session.delete(kaprodi_si)
    db_session.commit()

    persisted_comment = db_session.query(PostComment).filter(PostComment.comment_id == flagged_id).first()
    assert persisted_comment is not None
    assert persisted_comment.is_deleted is True
    assert persisted_comment.deleted_by is None
    mod_logs = (
        db_session.query(ModerationRecord)
        .filter(ModerationRecord.comment_id == flagged_id, ModerationRecord.target_type == "comment")
        .all()
    )
    assert any(m.content_snapshot == "Dasar tolol banget komentar ini!" for m in mod_logs)
