from sqlalchemy import create_engine, text

from app.core.config import settings

EXPECTED_TABLES = {
    "users",
    "skills",
    "user_skills",
    "friendships",
    "user_blocks",
    "portfolio_items",
    "portfolio_skills",
    "posts",
    "post_skills",
    "moderation_records",
    "reports",
    "recommendation_logs",
    "notifications",
    "portfolio_review_logs",
    "post_likes",
    "post_comments",
    "conversations",
    "messages",
    "user_bookmarks",
    "skpi_transcripts",
}

EXPECTED_INDEXES = {
    "idx_user_skills_skill",
    "idx_portfolio_user",
    "idx_portfolio_kategori",
    "idx_portfolio_verifikasi",
    "idx_portfolio_review_logs_item",
    "idx_portfolio_review_logs_reviewer",
    "idx_posts_user",
    "idx_posts_status",
    "idx_posts_deleted",
    "idx_post_likes_user",
    "idx_post_likes_post_created",
    "idx_comments_top_level",
    "idx_comments_parent",
    "idx_comments_user",
    "idx_comments_mod_pending",
    "idx_conversations_p1",
    "idx_conversations_p2",
    "idx_conversations_status",
    "idx_messages_conv_created",
    "idx_messages_sender",
    "idx_friendships_requester",
    "idx_friendships_addressee",
    "idx_friendships_status",
    "idx_user_blocks_blocker",
    "idx_user_blocks_blocked",
    "idx_moderation_post",
    "idx_moderation_comment",
    "idx_moderation_pending",
    "idx_reports_post",
    "idx_reports_status",
    "idx_reports_kategori",
    "idx_reclog_pemohon",
    "uq_skills_nama_lower",
    "uq_friendship_pair",
    "idx_portfolio_review_fifo",
    "idx_notifications_user_created",
    "idx_notifications_unread",
    "uq_notifications_ref",
    "uq_reports_active_per_user",
    "uq_reports_active_comment_per_user",
    "uq_reports_active_message_per_user",
    "idx_user_bookmarks_user_created",
    "idx_skpi_transcripts_user",
}

EXPECTED_CONSTRAINTS = {
    "users_email_key",
    "users_nim_key",
    "users_role_check",
    "skills_tipe_check",
    "user_skills_level_check",
    "friendships_status_check",
    "chk_friendship_self",
    "uq_friendship",
    "chk_block_self",
    "uq_user_block",
    "portfolio_items_kategori_check",
    "portfolio_items_status_verifikasi_check",
    "posts_tipe_check",
    "posts_status_check",
    "posts_soft_delete_check",
    "post_comments_status_check",
    "post_comments_deleted_by_role_check",
    "uq_comment_post_id",
    "fk_comment_same_post_parent",
    "chk_comment_self_parent",
    "chk_comment_isi_length",
    "comments_soft_delete_check",
    "conversations_status_check",
    "conversations_context_type_check",
    "chk_conversation_canonical_pair",
    "chk_conversation_initiator",
    "uq_conversation_pair",
    "fk_conv_p1_last_read",
    "fk_conv_p2_last_read",
    "uq_message_client_id",
    "messages_attachment_type_check",
    "chk_message_isi_length",
    "messages_soft_delete_check",
    "chk_bookmark_self",
    "skpi_transcripts_verification_code_key",
    "uq_skpi_transcript_snapshot",
    "skpi_transcripts_total_poin_check",
    "skpi_transcripts_total_terverifikasi_check",
    "moderation_records_target_type_check",
    "moderation_records_target_check",
    "moderation_records_label_ai_check",
    "moderation_records_confidence_check",
    "moderation_records_keputusan_admin_check",
    "moderation_records_keputusan_moderator_check",
    "reports_target_type_check",
    "reports_target_check",
    "reports_kategori_check",
    "reports_status_check",
    "reports_tindakan_diambil_check",
    "recommendation_logs_skor_check",
    "recommendation_logs_umpan_balik_check",
    "chk_recommendation_self",
    "notifications_jenis_check",
    "notifications_tautan_check",
}


def test_schema_parity_tables_and_indexes():
    db_url = settings.MIGRATION_DATABASE_URL or settings.DATABASE_URL
    engine = create_engine(db_url)

    with engine.connect() as conn:
        # 1. Verify tables
        tables_res = conn.execute(text("""
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
        """)).fetchall()
        existing_tables = {t[0] for t in tables_res}

        missing_tables = EXPECTED_TABLES - existing_tables
        assert not missing_tables, f"Tabel berikut belum ada di basis data: {missing_tables}"

        # 2. Verify indexes
        indexes_res = conn.execute(text("""
            SELECT indexname FROM pg_indexes
            WHERE schemaname = 'public';
        """)).fetchall()
        existing_indexes = {i[0] for i in indexes_res}

        missing_indexes = EXPECTED_INDEXES - existing_indexes
        assert not missing_indexes, f"Indeks berikut belum ada di basis data: {missing_indexes}"

        # 3. Verify partial index definition on moderation_records
        partial_idx = conn.execute(text("""
            SELECT indexdef FROM pg_indexes
            WHERE schemaname = 'public' AND indexname = 'idx_moderation_pending';
        """)).scalar()
        assert partial_idx is not None, "Indeks idx_moderation_pending tidak ditemukan"
        assert "WHERE" in partial_idx, f"Indeks idx_moderation_pending harus berupa partial index: {partial_idx}"

        # 4. Verify partial unique index on reports
        partial_reports_idx = conn.execute(text("""
            SELECT indexdef FROM pg_indexes
            WHERE schemaname = 'public' AND indexname = 'uq_reports_active_per_user';
        """)).scalar()
        assert partial_reports_idx is not None, "Indeks uq_reports_active_per_user tidak ditemukan"
        assert "WHERE" in partial_reports_idx, f"Indeks uq_reports_active_per_user harus berupa partial index: {partial_reports_idx}"

        # 5. Verify check & unique constraints
        constraints_res = conn.execute(text("""
            SELECT constraint_name FROM information_schema.table_constraints
            WHERE table_schema = 'public';
        """)).fetchall()
        existing_constraints = {c[0] for c in constraints_res}

        missing_constraints = EXPECTED_CONSTRAINTS - existing_constraints
        assert not missing_constraints, f"Constraint berikut belum ada di basis data: {missing_constraints}"


def test_v2_constraints_and_triggers_rolled_back(db_session):
    """Memverifikasi trigger kedalaman komentar, FK komposit lintas post, CHECK soft-delete, DM & laporan v2 dalam savepoint rollback."""
    from datetime import datetime, timezone

    import pytest
    from sqlalchemy.exc import DBAPIError, IntegrityError

    from app.core.security import hash_password
    from app.models.entities import (
        Conversation,
        Message,
        ModerationRecord,
        Notification,
        Post,
        PostComment,
        PostLike,
        Report,
        SkpiTranscript,
        User,
        UserBookmark,
    )

    u1 = User(
        nim="V2CHECK001",
        nama="Mahasiswa Uji Satu",
        email="v2check1@campus.ac.id",
        password_hash=hash_password("Pass123!"),
        role="mahasiswa",
        jurusan="Teknik Informatika",
    )
    u2 = User(
        nim="V2CHECK002",
        nama="Mahasiswa Uji Dua",
        email="v2check2@campus.ac.id",
        password_hash=hash_password("Pass123!"),
        role="mahasiswa",
        jurusan="Sistem Informasi",
    )
    db_session.add_all([u1, u2])
    db_session.flush()

    p1 = Post(user_id=u1.user_id, isi="Postingan uji 1", status="tayang")
    p2 = Post(user_id=u2.user_id, isi="Postingan uji 2", status="tayang")
    db_session.add_all([p1, p2])
    db_session.flush()

    # 1. post_likes & user_bookmarks
    db_session.add(PostLike(post_id=p1.post_id, user_id=u2.user_id))
    db_session.add(UserBookmark(user_id=u1.user_id, target_user_id=u2.user_id, catatan="Cocok untuk tim backend"))
    db_session.flush()

    # 2. post_comments + level-1 reply + tolak level-2 via trg_check_comment_max_depth
    c_root = PostComment(post_id=p1.post_id, user_id=u1.user_id, isi="Komentar root")
    db_session.add(c_root)
    db_session.flush()

    c_reply = PostComment(
        post_id=p1.post_id, user_id=u2.user_id, parent_comment_id=c_root.comment_id, isi="Balasan tingkat 1"
    )
    db_session.add(c_reply)
    db_session.flush()

    with pytest.raises(DBAPIError):
        with db_session.begin_nested():
            db_session.add(
                PostComment(
                    post_id=p1.post_id,
                    user_id=u1.user_id,
                    parent_comment_id=c_reply.comment_id,
                    isi="Balasan tingkat 2 terlarang",
                )
            )
            db_session.flush()

    # 3. Tolak reply lintas postingan via composite FK fk_comment_same_post_parent
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                PostComment(
                    post_id=p2.post_id,
                    user_id=u2.user_id,
                    parent_comment_id=c_root.comment_id,
                    isi="Lintas post terlarang",
                )
            )
            db_session.flush()

    # 4. Soft-delete komentar tanpa deleted_by (simulasi akun staf dihapus ON DELETE SET NULL)
    c_tomb = PostComment(
        post_id=p1.post_id,
        user_id=u2.user_id,
        isi="Tombstone staf",
        status="dihapus",
        is_deleted=True,
        deleted_at=datetime.now(timezone.utc),
        deleted_by=None,
        deleted_by_role="moderator",
        alasan_hapus="Melanggar etika",
    )
    db_session.add(c_tomb)
    db_session.flush()

    # 5. Conversations & Messages idempotency + canonical pair
    low_id, high_id = sorted([u1.user_id, u2.user_id])
    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                Conversation(
                    participant_one_id=high_id,
                    participant_two_id=low_id,
                    initiator_id=u1.user_id,
                    status="permintaan",
                )
            )
            db_session.flush()

    conv = Conversation(
        participant_one_id=low_id,
        participant_two_id=high_id,
        initiator_id=u1.user_id,
        status="permintaan",
    )
    db_session.add(conv)
    db_session.flush()

    m1 = Message(
        conversation_id=conv.conversation_id,
        sender_id=u1.user_id,
        client_message_id="uuid-idempotency-1234",
        isi="Halo, ayo kolaborasi!",
    )
    db_session.add(m1)
    db_session.flush()

    with pytest.raises(IntegrityError):
        with db_session.begin_nested():
            db_session.add(
                Message(
                    conversation_id=conv.conversation_id,
                    sender_id=u1.user_id,
                    client_message_id="uuid-idempotency-1234",
                    isi="Pesan duplikat harus ditolak",
                )
            )
            db_session.flush()

    # 6. Polymorphic reports, moderation_records, notifications, skpi_transcripts
    db_session.add(
        Report(
            target_type="message",
            message_id=m1.message_id,
            reported_user_id=u1.user_id,
            pelapor_id=u2.user_id,
            alasan="Spam DM",
            content_snapshot=m1.isi,
            kategori_laporan="spam",
        )
    )
    db_session.add(
        ModerationRecord(
            target_type="comment",
            comment_id=c_root.comment_id,
            content_snapshot=c_root.isi,
            label_ai="aman",
            confidence=0.95,
        )
    )
    db_session.add(
        Notification(
            user_id=u1.user_id,
            jenis="komentar_baru",
            judul="Komentar Baru",
            isi="Seseorang mengomentari postingan Anda",
            tautan=f"/posts/{p1.post_id}",
            ref_type="comment",
            ref_id=c_root.comment_id,
        )
    )
    db_session.add(
        SkpiTranscript(
            verification_code="CF-SKPI-TEST0001",
            user_id=u1.user_id,
            issued_by=u1.user_id,
            snapshot_hash="a" * 64,
            total_poin=3,
            total_terverifikasi=2,
        )
    )
    db_session.flush()
