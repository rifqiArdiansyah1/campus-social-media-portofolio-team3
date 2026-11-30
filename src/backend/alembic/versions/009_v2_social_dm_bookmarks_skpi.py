"""v2_social_dm_bookmarks_skpi

Revision ID: 009_v2_social_dm_bookmarks_skpi
Revises: 008_add_portfolio_review_logs
Create Date: 2026-11-30 08:50:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "009_v2_social_dm_bookmarks_skpi"
down_revision: Union[str, None] = "008_add_portfolio_review_logs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. post_likes
    op.create_table(
        "post_likes",
        sa.Column("post_id", sa.BigInteger(), sa.ForeignKey("posts.post_id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("post_id", "user_id", name="post_likes_pkey"),
    )
    op.create_index("idx_post_likes_user", "post_likes", ["user_id"])
    op.create_index("idx_post_likes_post_created", "post_likes", ["post_id", sa.text("created_at DESC")])

    # 2. post_comments + composite self-FK + 1-level depth trigger
    op.create_table(
        "post_comments",
        sa.Column("comment_id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("post_id", sa.BigInteger(), sa.ForeignKey("posts.post_id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("parent_comment_id", sa.BigInteger(), nullable=True),
        sa.Column("isi", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="tayang", nullable=False),
        sa.Column("is_deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True),
        sa.Column("deleted_by_role", sa.String(length=15), nullable=True),
        sa.Column("alasan_hapus", sa.Text(), nullable=True),
        sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("comment_id", name="post_comments_pkey"),
        sa.UniqueConstraint("post_id", "comment_id", name="uq_comment_post_id"),
        sa.ForeignKeyConstraint(
            ["post_id", "parent_comment_id"],
            ["post_comments.post_id", "post_comments.comment_id"],
            name="fk_comment_same_post_parent",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "status IN ('tayang', 'menunggu_review', 'direview', 'ditolak', 'revisi', 'dihapus')",
            name="post_comments_status_check",
        ),
        sa.CheckConstraint(
            "deleted_by_role IN ('owner', 'moderator', 'admin')",
            name="post_comments_deleted_by_role_check",
        ),
        sa.CheckConstraint("comment_id <> parent_comment_id", name="chk_comment_self_parent"),
        sa.CheckConstraint("char_length(trim(isi)) BETWEEN 1 AND 1000", name="chk_comment_isi_length"),
        sa.CheckConstraint(
            "(is_deleted = FALSE AND status <> 'dihapus' AND deleted_at IS NULL) "
            "OR (is_deleted = TRUE AND status = 'dihapus' AND deleted_at IS NOT NULL AND deleted_by_role IS NOT NULL)",
            name="comments_soft_delete_check",
        ),
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION check_comment_max_depth()
        RETURNS TRIGGER AS $$
        BEGIN
            IF NEW.parent_comment_id IS NOT NULL THEN
                IF EXISTS (
                    SELECT 1 FROM post_comments
                    WHERE comment_id = NEW.parent_comment_id
                      AND parent_comment_id IS NOT NULL
                ) THEN
                    RAISE EXCEPTION 'Balasan komentar maksimal 1 tingkat kedalaman.';
                END IF;
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_check_comment_max_depth
            BEFORE INSERT OR UPDATE OF parent_comment_id ON post_comments
            FOR EACH ROW EXECUTE FUNCTION check_comment_max_depth();
        """
    )
    op.execute(
        "CREATE INDEX idx_comments_top_level ON post_comments (post_id, created_at DESC, comment_id DESC) "
        "WHERE parent_comment_id IS NULL;"
    )
    op.execute(
        "CREATE INDEX idx_comments_parent ON post_comments (parent_comment_id, created_at ASC) "
        "WHERE parent_comment_id IS NOT NULL;"
    )
    op.create_index("idx_comments_user", "post_comments", ["user_id"])
    op.execute(
        "CREATE INDEX idx_comments_mod_pending ON post_comments (created_at ASC) "
        "WHERE status IN ('menunggu_review', 'direview') AND is_deleted = FALSE;"
    )

    # 3. conversations + messages + circular last_read_id FKs
    op.create_table(
        "conversations",
        sa.Column("conversation_id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("participant_one_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("participant_two_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("initiator_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="aktif", nullable=False),
        sa.Column("declined_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("context_type", sa.String(length=20), nullable=True),
        sa.Column("context_ref_id", sa.BigInteger(), nullable=True),
        sa.Column("participant_one_last_read_id", sa.BigInteger(), nullable=True),
        sa.Column("participant_two_last_read_id", sa.BigInteger(), nullable=True),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("conversation_id", name="conversations_pkey"),
        sa.UniqueConstraint("participant_one_id", "participant_two_id", name="uq_conversation_pair"),
        sa.CheckConstraint("status IN ('aktif', 'permintaan', 'ditolak')", name="conversations_status_check"),
        sa.CheckConstraint("context_type IN ('post', 'portfolio')", name="conversations_context_type_check"),
        sa.CheckConstraint("participant_one_id < participant_two_id", name="chk_conversation_canonical_pair"),
        sa.CheckConstraint("initiator_id IN (participant_one_id, participant_two_id)", name="chk_conversation_initiator"),
    )
    op.create_index("idx_conversations_p1", "conversations", ["participant_one_id", sa.text("last_message_at DESC"), sa.text("conversation_id DESC")])
    op.create_index("idx_conversations_p2", "conversations", ["participant_two_id", sa.text("last_message_at DESC"), sa.text("conversation_id DESC")])
    op.create_index("idx_conversations_status", "conversations", ["status"])

    op.create_table(
        "messages",
        sa.Column("message_id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("conversation_id", sa.BigInteger(), sa.ForeignKey("conversations.conversation_id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("client_message_id", sa.String(length=64), nullable=False),
        sa.Column("isi", sa.Text(), nullable=False),
        sa.Column("attachment_type", sa.String(length=20), nullable=True),
        sa.Column("attachment_id", sa.BigInteger(), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True),
        sa.Column("alasan_hapus", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("message_id", name="messages_pkey"),
        sa.UniqueConstraint("conversation_id", "sender_id", "client_message_id", name="uq_message_client_id"),
        sa.CheckConstraint("attachment_type IN ('post', 'portfolio')", name="messages_attachment_type_check"),
        sa.CheckConstraint("char_length(trim(isi)) BETWEEN 1 AND 2000", name="chk_message_isi_length"),
        sa.CheckConstraint(
            "(is_deleted = FALSE AND deleted_at IS NULL) OR (is_deleted = TRUE AND deleted_at IS NOT NULL)",
            name="messages_soft_delete_check",
        ),
    )
    op.create_index("idx_messages_conv_created", "messages", ["conversation_id", sa.text("created_at DESC"), sa.text("message_id DESC")])
    op.create_index("idx_messages_sender", "messages", ["sender_id"])

    op.create_foreign_key(
        "fk_conv_p1_last_read", "conversations", "messages", ["participant_one_last_read_id"], ["message_id"], ondelete="SET NULL"
    )
    op.create_foreign_key(
        "fk_conv_p2_last_read", "conversations", "messages", ["participant_two_last_read_id"], ["message_id"], ondelete="SET NULL"
    )

    # 4. user_bookmarks
    op.create_table(
        "user_bookmarks",
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("target_user_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("catatan", sa.String(length=160), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("user_id", "target_user_id", name="user_bookmarks_pkey"),
        sa.CheckConstraint("user_id <> target_user_id", name="chk_bookmark_self"),
    )
    op.create_index("idx_user_bookmarks_user_created", "user_bookmarks", ["user_id", sa.text("created_at DESC")])

    # 5. skpi_transcripts
    op.create_table(
        "skpi_transcripts",
        sa.Column("transcript_id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("verification_code", sa.String(length=32), nullable=False),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
        sa.Column("issued_by", sa.BigInteger(), sa.ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True),
        sa.Column("snapshot_hash", sa.String(length=64), nullable=False),
        sa.Column("total_poin", sa.Integer(), nullable=False),
        sa.Column("total_terverifikasi", sa.Integer(), nullable=False),
        sa.Column("download_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_downloaded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("transcript_id", name="skpi_transcripts_pkey"),
        sa.UniqueConstraint("verification_code", name="skpi_transcripts_verification_code_key"),
        sa.UniqueConstraint("user_id", "snapshot_hash", name="uq_skpi_transcript_snapshot"),
        sa.CheckConstraint("total_poin >= 0", name="skpi_transcripts_total_poin_check"),
        sa.CheckConstraint("total_terverifikasi > 0", name="skpi_transcripts_total_terverifikasi_check"),
    )
    op.create_index("idx_skpi_transcripts_user", "skpi_transcripts", ["user_id", sa.text("created_at DESC")])

    # 6. Fix posts_soft_delete_check (allow staff deletion via ON DELETE SET NULL + bidirectional invariant)
    op.execute("UPDATE posts SET deleted_at = NULL WHERE is_deleted = FALSE AND deleted_at IS NOT NULL;")
    op.drop_constraint("posts_soft_delete_check", "posts", type_="check")
    op.create_check_constraint(
        "posts_soft_delete_check",
        "posts",
        "(is_deleted = FALSE AND status <> 'dihapus' AND deleted_at IS NULL) "
        "OR (is_deleted = TRUE AND status = 'dihapus' AND deleted_at IS NOT NULL AND alasan_hapus IS NOT NULL)",
    )

    # 7. Extend moderation_records for polymorphic comments + audit snapshot retention
    op.drop_constraint("moderation_records_post_id_fkey", "moderation_records", type_="foreignkey")
    op.alter_column("moderation_records", "post_id", existing_type=sa.BigInteger(), nullable=True)
    op.create_foreign_key(
        "moderation_records_post_id_fkey", "moderation_records", "posts", ["post_id"], ["post_id"], ondelete="SET NULL"
    )
    op.add_column("moderation_records", sa.Column("target_type", sa.String(length=20), server_default="post", nullable=False))
    op.add_column("moderation_records", sa.Column("comment_id", sa.BigInteger(), nullable=True))
    op.add_column("moderation_records", sa.Column("content_snapshot", sa.Text(), nullable=True))
    op.create_foreign_key(
        "moderation_records_comment_id_fkey",
        "moderation_records",
        "post_comments",
        ["comment_id"],
        ["comment_id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "moderation_records_target_type_check",
        "moderation_records",
        "target_type IN ('post', 'comment')",
    )
    op.create_check_constraint(
        "moderation_records_target_check",
        "moderation_records",
        "(target_type = 'post' AND comment_id IS NULL) OR (target_type = 'comment' AND post_id IS NULL)",
    )
    op.execute(
        "CREATE INDEX idx_moderation_comment ON moderation_records (comment_id) WHERE comment_id IS NOT NULL;"
    )

    # 8. Extend reports for polymorphic post/comment/message + audit snapshot retention
    op.execute("DROP INDEX IF EXISTS uq_reports_active_per_user;")
    op.drop_constraint("reports_post_id_fkey", "reports", type_="foreignkey")
    op.alter_column("reports", "post_id", existing_type=sa.BigInteger(), nullable=True)
    op.create_foreign_key("reports_post_id_fkey", "reports", "posts", ["post_id"], ["post_id"], ondelete="SET NULL")
    op.add_column("reports", sa.Column("target_type", sa.String(length=20), server_default="post", nullable=False))
    op.add_column("reports", sa.Column("comment_id", sa.BigInteger(), nullable=True))
    op.add_column("reports", sa.Column("message_id", sa.BigInteger(), nullable=True))
    op.add_column("reports", sa.Column("reported_user_id", sa.BigInteger(), nullable=True))
    op.add_column("reports", sa.Column("content_snapshot", sa.Text(), nullable=True))
    op.add_column("reports", sa.Column("context_snapshot_json", sa.Text(), nullable=True))
    op.create_foreign_key(
        "reports_comment_id_fkey", "reports", "post_comments", ["comment_id"], ["comment_id"], ondelete="SET NULL"
    )
    op.create_foreign_key(
        "reports_message_id_fkey", "reports", "messages", ["message_id"], ["message_id"], ondelete="SET NULL"
    )
    op.create_foreign_key(
        "reports_reported_user_id_fkey", "reports", "users", ["reported_user_id"], ["user_id"], ondelete="SET NULL"
    )
    op.create_check_constraint("reports_target_type_check", "reports", "target_type IN ('post', 'comment', 'message')")
    op.create_check_constraint(
        "reports_target_check",
        "reports",
        "(target_type = 'post' AND comment_id IS NULL AND message_id IS NULL) "
        "OR (target_type = 'comment' AND post_id IS NULL AND message_id IS NULL) "
        "OR (target_type = 'message' AND post_id IS NULL AND comment_id IS NULL)",
    )
    op.drop_constraint("reports_tindakan_diambil_check", "reports", type_="check")
    op.create_check_constraint(
        "reports_tindakan_diambil_check",
        "reports",
        "tindakan_diambil IN ('postingan_dihapus', 'komentar_dihapus', 'pesan_dihapus', 'peringatan', 'laporan_ditolak', 'sedang_investigasi')",
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_reports_active_per_user ON reports (post_id, pelapor_id) "
        "WHERE post_id IS NOT NULL AND status IN ('baru', 'diproses');"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_reports_active_comment_per_user ON reports (comment_id, pelapor_id) "
        "WHERE comment_id IS NOT NULL AND status IN ('baru', 'diproses');"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_reports_active_message_per_user ON reports (message_id, pelapor_id) "
        "WHERE message_id IS NOT NULL AND status IN ('baru', 'diproses');"
    )

    # 9. Expand notifications_jenis_check
    op.drop_constraint("notifications_jenis_check", "notifications", type_="check")
    op.create_check_constraint(
        "notifications_jenis_check",
        "notifications",
        "jenis IN ("
        "'moderasi_disetujui', 'moderasi_revisi', 'moderasi_ditolak', 'moderasi_takedown', "
        "'laporan_selesai', 'laporan_diabaikan', 'pertemanan_diterima', 'pertemanan_baru', "
        "'skpi_terverifikasi', 'skpi_ditolak', "
        "'post_disukai', 'komentar_baru', 'komentar_balasan', "
        "'komentar_disetujui', 'komentar_ditolak', 'komentar_takedown', "
        "'pesan_kolaborasi_baru', 'permintaan_pesan_baru', 'permintaan_pesan_diterima'"
        ")",
    )


def downgrade() -> None:
    # 9. Clean v2 notification rows and restore v1 notifications_jenis_check
    op.execute(
        "DELETE FROM notifications WHERE jenis IN ("
        "'post_disukai', 'komentar_baru', 'komentar_balasan', "
        "'komentar_disetujui', 'komentar_ditolak', 'komentar_takedown', "
        "'pesan_kolaborasi_baru', 'permintaan_pesan_baru', 'permintaan_pesan_diterima'"
        ");"
    )
    op.drop_constraint("notifications_jenis_check", "notifications", type_="check")
    op.create_check_constraint(
        "notifications_jenis_check",
        "notifications",
        "jenis IN ('moderasi_disetujui', 'moderasi_revisi', 'moderasi_ditolak', 'moderasi_takedown', "
        "'laporan_selesai', 'laporan_diabaikan', 'pertemanan_diterima', 'pertemanan_baru', "
        "'skpi_terverifikasi', 'skpi_ditolak')",
    )

    # 8. Clean v2 reports rows and restore v1 reports schema
    op.execute("DELETE FROM reports WHERE target_type <> 'post' OR post_id IS NULL;")
    op.execute("UPDATE reports SET tindakan_diambil = 'peringatan' WHERE tindakan_diambil IN ('komentar_dihapus', 'pesan_dihapus');")
    op.execute("DROP INDEX IF EXISTS uq_reports_active_message_per_user;")
    op.execute("DROP INDEX IF EXISTS uq_reports_active_comment_per_user;")
    op.execute("DROP INDEX IF EXISTS uq_reports_active_per_user;")
    op.drop_constraint("reports_tindakan_diambil_check", "reports", type_="check")
    op.create_check_constraint(
        "reports_tindakan_diambil_check",
        "reports",
        "tindakan_diambil IN ('postingan_dihapus', 'peringatan', 'laporan_ditolak', 'sedang_investigasi')",
    )
    op.drop_constraint("reports_target_check", "reports", type_="check")
    op.drop_constraint("reports_target_type_check", "reports", type_="check")
    op.drop_constraint("reports_reported_user_id_fkey", "reports", type_="foreignkey")
    op.drop_constraint("reports_message_id_fkey", "reports", type_="foreignkey")
    op.drop_constraint("reports_comment_id_fkey", "reports", type_="foreignkey")
    op.drop_column("reports", "context_snapshot_json")
    op.drop_column("reports", "content_snapshot")
    op.drop_column("reports", "reported_user_id")
    op.drop_column("reports", "message_id")
    op.drop_column("reports", "comment_id")
    op.drop_column("reports", "target_type")
    op.drop_constraint("reports_post_id_fkey", "reports", type_="foreignkey")
    op.alter_column("reports", "post_id", existing_type=sa.BigInteger(), nullable=False)
    op.create_foreign_key("reports_post_id_fkey", "reports", "posts", ["post_id"], ["post_id"], ondelete="CASCADE")
    op.execute(
        "CREATE UNIQUE INDEX uq_reports_active_per_user ON reports (post_id, pelapor_id) "
        "WHERE status IN ('baru', 'diproses');"
    )

    # 7. Clean v2 moderation_records rows and restore v1 moderation_records schema
    op.execute("DELETE FROM moderation_records WHERE target_type <> 'post' OR post_id IS NULL;")
    op.execute("DROP INDEX IF EXISTS idx_moderation_comment;")
    op.drop_constraint("moderation_records_target_check", "moderation_records", type_="check")
    op.drop_constraint("moderation_records_target_type_check", "moderation_records", type_="check")
    op.drop_constraint("moderation_records_comment_id_fkey", "moderation_records", type_="foreignkey")
    op.drop_column("moderation_records", "content_snapshot")
    op.drop_column("moderation_records", "comment_id")
    op.drop_column("moderation_records", "target_type")
    op.drop_constraint("moderation_records_post_id_fkey", "moderation_records", type_="foreignkey")
    op.alter_column("moderation_records", "post_id", existing_type=sa.BigInteger(), nullable=False)
    op.create_foreign_key(
        "moderation_records_post_id_fkey", "moderation_records", "posts", ["post_id"], ["post_id"], ondelete="CASCADE"
    )

    # 6. Restore v1 posts_soft_delete_check safely
    op.execute("DELETE FROM posts WHERE is_deleted = TRUE AND deleted_by IS NULL;")
    op.drop_constraint("posts_soft_delete_check", "posts", type_="check")
    op.create_check_constraint(
        "posts_soft_delete_check",
        "posts",
        "(is_deleted = FALSE) OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL AND alasan_hapus IS NOT NULL AND status = 'dihapus')",
    )

    # 5. Drop skpi_transcripts
    op.drop_index("idx_skpi_transcripts_user", table_name="skpi_transcripts")
    op.drop_table("skpi_transcripts")

    # 4. Drop user_bookmarks
    op.drop_index("idx_user_bookmarks_user_created", table_name="user_bookmarks")
    op.drop_table("user_bookmarks")

    # 3. Drop conversations & messages
    op.drop_constraint("fk_conv_p2_last_read", "conversations", type_="foreignkey")
    op.drop_constraint("fk_conv_p1_last_read", "conversations", type_="foreignkey")
    op.drop_index("idx_messages_sender", table_name="messages")
    op.drop_index("idx_messages_conv_created", table_name="messages")
    op.drop_table("messages")
    op.drop_index("idx_conversations_status", table_name="conversations")
    op.drop_index("idx_conversations_p2", table_name="conversations")
    op.drop_index("idx_conversations_p1", table_name="conversations")
    op.drop_table("conversations")

    # 2. Drop post_comments + trigger + function
    op.execute("DROP TRIGGER IF EXISTS trg_check_comment_max_depth ON post_comments;")
    op.execute("DROP FUNCTION IF EXISTS check_comment_max_depth();")
    op.execute("DROP INDEX IF EXISTS idx_comments_mod_pending;")
    op.drop_index("idx_comments_user", table_name="post_comments")
    op.execute("DROP INDEX IF EXISTS idx_comments_parent;")
    op.execute("DROP INDEX IF EXISTS idx_comments_top_level;")
    op.drop_table("post_comments")

    # 1. Drop post_likes
    op.drop_index("idx_post_likes_post_created", table_name="post_likes")
    op.drop_index("idx_post_likes_user", table_name="post_likes")
    op.drop_table("post_likes")
