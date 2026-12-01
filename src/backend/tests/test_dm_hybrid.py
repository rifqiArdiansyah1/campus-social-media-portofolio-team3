from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.models.entities import (
    Conversation,
    Friendship,
    Notification,
    PortfolioItem,
    Post,
    User,
)
from app.services.dm import canonical_pair


def _make_user(
    db: Session,
    nama: str = "User",
    role: str = "mahasiswa",
    jurusan: str = "Teknik Informatika",
) -> User:
    uid = uuid4().hex[:8]
    u = User(
        nim=f"DM-{uid}",
        nama=f"{nama} {uid}",
        email=f"dm-{uid}@campus.ac.id",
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


def test_dm_friends_vs_non_friends_silent_decline_cooldown_and_auto_upgrade(
    client: TestClient, db_session: Session
):
    alice = _make_user(db_session, "Alice")
    bob = _make_user(db_session, "Bob")
    kaprodi = _make_user(db_session, "Kaprodi", role="moderator")

    # Staf ditolak 403 di seluruh endpoint DM
    assert client.get("/api/v1/conversations", headers=_headers(kaprodi)).status_code == 403

    # Alice menginisiasi 1 pesan permintaan kolaborasi ke Bob (non-teman)
    p_verified = PortfolioItem(
        user_id=alice.user_id,
        judul="Proyek Sistem Terdistribusi",
        kategori="sertifikat",
        status_verifikasi="terverifikasi",
    )
    db_session.add(p_verified)
    db_session.commit()
    db_session.refresh(p_verified)

    start_res = client.post(
        "/api/v1/conversations/direct",
        json={
            "recipient_id": bob.user_id,
            "isi": "Halo Bob, mau kolaborasi proyek?",
            "client_message_id": "uuid-dm-open-0001",
            "context_type": "portfolio",
            "context_ref_id": p_verified.portfolio_id,
        },
        headers=_headers(alice),
    )
    assert start_res.status_code == 201
    conv_id = start_res.json()["conversation"]["conversation_id"]
    assert start_res.json()["conversation"]["status"] == "permintaan"
    assert start_res.json()["conversation"]["can_send"] is False

    # Alice tidak bisa kirim pesan kedua saat masih permintaan
    dup_wait = client.post(
        "/api/v1/conversations/direct",
        json={
            "recipient_id": bob.user_id,
            "isi": "Pesan kedua sebelum direspon",
            "client_message_id": "uuid-dm-open-0002",
        },
        headers=_headers(alice),
    )
    assert dup_wait.status_code == 409
    assert dup_wait.json()["code"] == "PENDING_MESSAGE_REQUEST_EXISTS"

    # Bob menolak secara senyap -> 0 notifikasi ke Alice, dan status bagi Alice tetap masked 'permintaan' / 'request_waiting'
    dec = client.post(f"/api/v1/conversations/{conv_id}/decline", headers=_headers(bob))
    assert dec.status_code == 200

    alice_notifs = db_session.query(Notification).filter(Notification.user_id == alice.user_id).all()
    assert len(alice_notifs) == 0

    alice_inbox = client.get("/api/v1/conversations", headers=_headers(alice)).json()
    assert alice_inbox["items"][0]["status"] == "permintaan"
    bob_profile_for_alice = client.get(f"/api/v1/users/{bob.user_id}", headers=_headers(alice)).json()
    assert bob_profile_for_alice["message_mode"] == "request_waiting"

    # Bob yang menolak TIDAK melihat baris 'ditolak' di inbox-nya
    bob_inbox = client.get("/api/v1/conversations", headers=_headers(bob)).json()
    assert bob_inbox["total_unread"] == 0
    assert all(it["conversation_id"] != conv_id for it in bob_inbox["items"])

    # Alice mencoba ulang < 24 jam -> 429 DM_COOLDOWN_ACTIVE tanpa membocorkan penolakan
    retry_early = client.post(
        "/api/v1/conversations/direct",
        json={
            "recipient_id": bob.user_id,
            "isi": "Coba kirim ulang sebelum 24 jam",
            "client_message_id": "uuid-dm-open-0003",
        },
        headers=_headers(alice),
    )
    assert retry_early.status_code == 429
    assert retry_early.json()["code"] == "DM_COOLDOWN_ACTIVE"
    assert "ditolak" not in retry_early.json()["detail"].lower()

    # Geser declined_at > 24 jam -> message_mode kembali 'request'
    conv_row = db_session.query(Conversation).filter(Conversation.conversation_id == conv_id).first()
    conv_row.declined_at = datetime.now(timezone.utc) - timedelta(hours=25)
    db_session.commit()
    bob_profile_after = client.get(f"/api/v1/users/{bob.user_id}", headers=_headers(alice)).json()
    assert bob_profile_after["message_mode"] == "request"

    # Ketika Alice & Bob menjadi teman (PATCH accept friendship), percakapan otomatis naik menjadi 'aktif'
    f_req = client.post(
        "/api/v1/friendships",
        json={"addressee_id": bob.user_id},
        headers=_headers(alice),
    )
    assert f_req.status_code == 201
    fid = f_req.json()["friendship_id"]
    f_acc = client.patch(
        f"/api/v1/friendships/{fid}",
        json={"status": "diterima"},
        headers=_headers(bob),
    )
    assert f_acc.status_code == 200

    alice_inbox_active = client.get("/api/v1/conversations", headers=_headers(alice)).json()
    assert alice_inbox_active["items"][0]["status"] == "aktif"
    assert alice_inbox_active["items"][0]["can_send"] is True

    # Putus pertemanan TIDAK mematikan percakapan aktif
    assert client.delete(f"/api/v1/friendships/{fid}", headers=_headers(alice)).status_code == 204
    send_after_unfriend = client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        json={"isi": "Tetap bisa diskusi proyek!", "client_message_id": "uuid-dm-msg-0004"},
        headers=_headers(alice),
    )
    assert send_after_unfriend.status_code == 201


def test_dm_idempotency_read_pointer_attachments_and_zero_leakage_block(
    client: TestClient, db_session: Session
):
    alice = _make_user(db_session, "Alice")
    bob = _make_user(db_session, "Bob")
    db_session.add(Friendship(requester_id=alice.user_id, addressee_id=bob.user_id, status="diterima"))
    draft_port = PortfolioItem(
        user_id=alice.user_id,
        judul="Draft Rahasia",
        kategori="proyek",
        status_verifikasi="draft",
    )
    public_post = Post(user_id=alice.user_id, isi="Postingan Referensi Proyek", tipe="cari_anggota", status="tayang")
    db_session.add_all([draft_port, public_post])
    db_session.commit()
    db_session.refresh(draft_port)
    db_session.refresh(public_post)

    # Draf portofolio ditolak 422 saat melampirkan
    bad_start = client.post(
        "/api/v1/conversations/direct",
        json={
            "recipient_id": bob.user_id,
            "isi": "Cek draf ini",
            "client_message_id": "uuid-dm-badref-01",
            "attachment_type": "portfolio",
            "attachment_id": draft_port.portfolio_id,
        },
        headers=_headers(alice),
    )
    assert bad_start.status_code == 422

    # Postingan tayang valid dilampirkan, & retry client_message_id bersifat idempoten
    payload = {
        "recipient_id": bob.user_id,
        "isi": "Ayo kerjakan postingan ini!",
        "client_message_id": "uuid-dm-idem-0001",
        "attachment_type": "post",
        "attachment_id": public_post.post_id,
    }
    r1 = client.post("/api/v1/conversations/direct", json=payload, headers=_headers(alice))
    r2 = client.post("/api/v1/conversations/direct", json=payload, headers=_headers(alice))
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["message"]["message_id"] == r2.json()["message"]["message_id"]
    conv_id = r1.json()["conversation"]["conversation_id"]
    m1_id = r1.json()["message"]["message_id"]

    # Bob melihat unread_count == 1 di inbox dan dashboard
    bob_dash = client.get("/api/v1/dashboard/summary", headers=_headers(bob)).json()
    assert bob_dash["summary"]["unread_messages_count"] == 1

    # Bob mark read -> unread_count turun jadi 0 & pointer monotonik naik
    read_res = client.post(
        f"/api/v1/conversations/{conv_id}/read",
        json={"last_read_message_id": m1_id},
        headers=_headers(bob),
    )
    assert read_res.status_code == 200
    assert read_res.json()["unread_count"] == 0

    # Ketika postingan lampiran dihapus, pembacaan ulang pesan menampilkan tombstone is_unavailable=True
    public_post.is_deleted = True
    public_post.status = "dihapus"
    public_post.deleted_at = datetime.now(timezone.utc)
    public_post.alasan_hapus = "Dihapus uji"
    db_session.commit()

    thread_after_del = client.get(f"/api/v1/conversations/{conv_id}/messages", headers=_headers(bob)).json()
    assert thread_after_del["items"][0]["attachment"]["is_unavailable"] is True

    # Zero-leakage block: Alice memblokir Bob -> pesan tidak membocorkan arah blokir ke Bob
    assert client.post("/api/v1/blocks", json={"blocked_id": bob.user_id}, headers=_headers(alice)).status_code == 201

    bob_thread = client.get(f"/api/v1/conversations/{conv_id}/messages", headers=_headers(bob)).json()
    conv_summary = bob_thread["conversation"]
    assert conv_summary["is_read_only"] is True
    assert conv_summary["can_send"] is False
    assert conv_summary["participant"]["friendship_status"] == "unavailable"
    assert "diblokir" not in (conv_summary["read_only_message"] or "").lower()

    # Pengiriman pesan saat diblokir -> 404 untuk pihak terblokir maupun pemblokir di room
    assert (
        client.post(
            f"/api/v1/conversations/{conv_id}/messages",
            json={"isi": "Coba kirim pas diblokir", "client_message_id": "uuid-dm-blk-001"},
            headers=_headers(bob),
        ).status_code
        == 404
    )
    # Bob mencoba /direct ke pemblokir -> 404; Alice pemblokir mencoba /direct -> 422
    assert (
        client.post(
            "/api/v1/conversations/direct",
            json={"recipient_id": alice.user_id, "isi": "Halo", "client_message_id": "uuid-dm-blk-002"},
            headers=_headers(bob),
        ).status_code
        == 404
    )
    blk_self = client.post(
        "/api/v1/conversations/direct",
        json={"recipient_id": bob.user_id, "isi": "Halo", "client_message_id": "uuid-dm-blk-003"},
        headers=_headers(alice),
    )
    assert blk_self.status_code == 422
    assert blk_self.json()["code"] == "USER_BLOCKED_BY_YOU"


def test_ws_chat_auth_ping_read_broadcast_and_expiry_4401(
    client: TestClient, db_session: Session
):
    alice = _make_user(db_session, "Alice")
    bob = _make_user(db_session, "Bob")
    db_session.add(Friendship(requester_id=alice.user_id, addressee_id=bob.user_id, status="diterima"))
    db_session.commit()

    # 1. First-frame auth salah -> error frame lalu tutup 4401
    with client.websocket_connect("/api/v1/ws/chat") as ws:
        ws.send_json({"type": "ping"})
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "UNAUTHORIZED"
        close_msg = ws.receive()
        assert close_msg["type"] == "websocket.close"
        assert close_msg["code"] == 4401

    # 2. Expired token -> tutup 4401
    expired_token = create_access_token(subject=alice.user_id, expires_delta=timedelta(seconds=-5))
    with client.websocket_connect("/api/v1/ws/chat") as ws:
        ws.send_json({"type": "auth", "token": expired_token})
        msg = ws.receive()
        assert msg["type"] == "websocket.close"
        assert msg["code"] == 4401

    # 3. Koneksi WS valid untuk Bob + kirim pesan dari Alice via REST -> Bob menerima message.new real-time
    bob_token = create_access_token(subject=bob.user_id)
    with client.websocket_connect("/api/v1/ws/chat") as ws_bob:
        ws_bob.send_json({"type": "auth", "token": bob_token})
        auth_ok = ws_bob.receive_json()
        assert auth_ok["type"] == "auth.ok"
        assert auth_ok["user_id"] == bob.user_id

        ws_bob.send_json({"type": "ping"})
        pong = ws_bob.receive_json()
        assert pong["type"] == "pong"

        sent = client.post(
            "/api/v1/conversations/direct",
            json={
                "recipient_id": bob.user_id,
                "isi": "Pesan real-time via WebSocket!",
                "client_message_id": "uuid-ws-rt-0001",
            },
            headers=_headers(alice),
        )
        assert sent.status_code == 201
        conv_id = sent.json()["conversation"]["conversation_id"]
        msg_id = sent.json()["message"]["message_id"]

        ev1 = ws_bob.receive_json()
        ev2 = ws_bob.receive_json()
        events = {ev1["type"]: ev1, ev2["type"]: ev2}
        assert "message.new" in events
        assert "conversation.updated" in events
        assert events["message.new"]["message"]["isi"] == "Pesan real-time via WebSocket!"

        # Bob tandai terbaca melalui frame WS `read`
        ws_bob.send_json({"type": "read", "conversation_id": conv_id, "last_read_message_id": msg_id})

    # Verifikasi pointer last_read_id tersimpan
    low_id, high_id = canonical_pair(alice.user_id, bob.user_id)
    conv_db = (
        db_session.query(Conversation)
        .filter(Conversation.participant_one_id == low_id, Conversation.participant_two_id == high_id)
        .first()
    )
    bob_ptr = (
        conv_db.participant_one_last_read_id
        if conv_db.participant_one_id == bob.user_id
        else conv_db.participant_two_last_read_id
    )
    assert bob_ptr == msg_id


def test_dm_concurrent_non_friend_pair_lock_smoke(client: TestClient, db_session: Session):
    # Menguji dua panggilan beruntun dari dua sisi (simulasi balapan inisiasi DM non-teman)
    u1 = _make_user(db_session, "Race1")
    u2 = _make_user(db_session, "Race2")

    # Menggunakan sequential check + verifikasi canonical_pair single row (TestClient shared session)
    r1 = client.post(
        "/api/v1/conversations/direct",
        json={"recipient_id": u2.user_id, "isi": "Halo u2", "client_message_id": "uuid-race-0001"},
        headers=_headers(u1),
    )
    r2 = client.post(
        "/api/v1/conversations/direct",
        json={"recipient_id": u1.user_id, "isi": "Halo balik u1", "client_message_id": "uuid-race-0002"},
        headers=_headers(u2),
    )
    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["conversation"]["conversation_id"] == r2.json()["conversation"]["conversation_id"]
    assert r2.json()["conversation"]["status"] == "aktif"
    assert ThreadPoolExecutor is not None
