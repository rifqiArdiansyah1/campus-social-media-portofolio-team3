-- CampusFolio — Skema Basis Data (PostgreSQL)
-- Versi: v1.2 (Modul M08: Moderasi, Laporan, Takedown, & Notifikasi)
-- Sumber Perancangan: docs/08-system-design.md & docs/diagrams/erd.svg

-- 1. TABEL PENGGUNA (USERS)
-- Role mencakup: 'mahasiswa', 'moderator' (digunakan oleh masing-masing Kaprodi), dan 'admin'.
CREATE TABLE users (
    user_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nim            VARCHAR(20)  NOT NULL UNIQUE,
    nama           VARCHAR(100) NOT NULL,
    email          VARCHAR(100) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    jurusan        VARCHAR(100),
    angkatan       INT,
    bio            TEXT,
    kontak_url     VARCHAR(255),
    role           VARCHAR(15)  NOT NULL DEFAULT 'mahasiswa'
                   CHECK (role IN ('mahasiswa', 'moderator', 'admin')),
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. TABEL KEAHLIAN & MINAT (SKILLS)
CREATE TABLE skills (
    skill_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama      VARCHAR(60) NOT NULL UNIQUE,
    tipe      VARCHAR(10) NOT NULL CHECK (tipe IN ('skill', 'minat'))
);

CREATE TABLE user_skills (
    user_id   BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    skill_id  BIGINT NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
    level     VARCHAR(10) CHECK (level IN ('pemula', 'menengah', 'mahir')),
    PRIMARY KEY (user_id, skill_id)
);

-- 3. TABEL PERTEMANAN MAHASISWA (FRIENDSHIPS)
CREATE TABLE friendships (
    friendship_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requester_id    BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    addressee_id    BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    status          VARCHAR(20) NOT NULL DEFAULT 'menunggu'
                    CHECK (status IN ('menunggu', 'diterima', 'ditolak')),
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP,
    CONSTRAINT uq_friendship UNIQUE (requester_id, addressee_id),
    CONSTRAINT chk_friendship_self CHECK (requester_id <> addressee_id)
);

-- 4. TABEL BLOKIR PROFIL (USER_BLOCKS)
CREATE TABLE user_blocks (
    block_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    blocker_id      BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    blocked_id      BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    alasan          TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_block UNIQUE (blocker_id, blocked_id),
    CONSTRAINT chk_block_self CHECK (blocker_id <> blocked_id)
);

-- 5. TABEL PORTOFOLIO, SKPI, SERTIFIKAT, & ARTIKEL ILMIAH (PORTFOLIO_ITEMS)
-- Memfasilitasi validasi pencatatan SKPI & karya ilmiah oleh Moderator (Kaprodi) / Admin.
CREATE TABLE portfolio_items (
    portfolio_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id             BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    judul               VARCHAR(150) NOT NULL,
    deskripsi           TEXT,
    tautan_url          VARCHAR(255),
    gambar_url          VARCHAR(255),
    kategori            VARCHAR(30) NOT NULL DEFAULT 'proyek'
                        CHECK (kategori IN ('proyek', 'skpi', 'sertifikat', 'artikel_ilmiah')),
    nomor_dokumen       VARCHAR(100),
    penerbit            VARCHAR(150),
    tanggal_terbit      DATE,
    file_url            VARCHAR(255),
    status_verifikasi   VARCHAR(25) NOT NULL DEFAULT 'draft'
                        CHECK (status_verifikasi IN ('draft', 'menunggu_review', 'terverifikasi', 'ditolak')),
    diverifikasi_oleh   BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    catatan_verifikasi  TEXT,
    verified_at         TIMESTAMP,
    submitted_at        TIMESTAMP,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE portfolio_skills (
    portfolio_id  BIGINT NOT NULL REFERENCES portfolio_items(portfolio_id) ON DELETE CASCADE,
    skill_id      BIGINT NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
    PRIMARY KEY (portfolio_id, skill_id)
);

CREATE TABLE portfolio_review_logs (
    log_id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    portfolio_id        BIGINT NOT NULL REFERENCES portfolio_items(portfolio_id) ON DELETE CASCADE,
    reviewer_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    status_sebelumnya   VARCHAR(25) NOT NULL,
    status_baru         VARCHAR(25) NOT NULL,
    catatan_verifikasi  TEXT NOT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6. TABEL POSTINGAN FEED (POSTS)
-- Fokus pada konten Foto + Teks serta jejak audit penghapusan/takedown.
CREATE TABLE posts (
    post_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    isi           TEXT NOT NULL,
    gambar_url    VARCHAR(255),
    tipe          VARCHAR(15) NOT NULL DEFAULT 'umum'
                  CHECK (tipe IN ('umum', 'cari_anggota')),
    status        VARCHAR(20) NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft', 'tayang', 'menunggu_review', 'direview', 'ditolak', 'revisi', 'dihapus')),
    is_deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at    TIMESTAMP,
    deleted_by    BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    alasan_hapus  TEXT,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT posts_soft_delete_check CHECK (
        (is_deleted = FALSE AND status <> 'dihapus' AND deleted_at IS NULL)
        OR
        (is_deleted = TRUE AND status = 'dihapus' AND deleted_at IS NOT NULL AND alasan_hapus IS NOT NULL)
    )
);

CREATE TABLE post_skills (
    post_id   BIGINT NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    skill_id  BIGINT NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, skill_id)
);

-- 7. TABEL APRESIASI POSTINGAN (POST_LIKES) — v2.0.0
CREATE TABLE post_likes (
    post_id     BIGINT NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    user_id     BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id)
);

-- 8. TABEL KOMENTAR POSTINGAN (POST_COMMENTS) — v2.0.0
CREATE TABLE post_comments (
    comment_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    post_id             BIGINT NOT NULL REFERENCES posts(post_id) ON DELETE CASCADE,
    user_id             BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    parent_comment_id   BIGINT,
    isi                 TEXT NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'tayang'
                        CONSTRAINT post_comments_status_check
                        CHECK (status IN ('tayang', 'menunggu_review', 'direview', 'ditolak', 'revisi', 'dihapus')),
    is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at          TIMESTAMP WITH TIME ZONE,
    deleted_by          BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    deleted_by_role     VARCHAR(15)
                        CONSTRAINT post_comments_deleted_by_role_check
                        CHECK (deleted_by_role IN ('owner', 'moderator', 'admin')),
    alasan_hapus        TEXT,
    edited_at           TIMESTAMP WITH TIME ZONE,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_comment_post_id UNIQUE (post_id, comment_id),
    CONSTRAINT fk_comment_same_post_parent FOREIGN KEY (post_id, parent_comment_id)
        REFERENCES post_comments (post_id, comment_id) ON DELETE CASCADE,
    CONSTRAINT chk_comment_self_parent CHECK (comment_id <> parent_comment_id),
    CONSTRAINT chk_comment_isi_length CHECK (char_length(trim(isi)) BETWEEN 1 AND 1000),
    CONSTRAINT comments_soft_delete_check CHECK (
        (is_deleted = FALSE AND status <> 'dihapus' AND deleted_at IS NULL)
        OR
        (is_deleted = TRUE AND status = 'dihapus' AND deleted_at IS NOT NULL AND deleted_by_role IS NOT NULL)
    )
);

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

CREATE TRIGGER trg_check_comment_max_depth
    BEFORE INSERT OR UPDATE OF parent_comment_id ON post_comments
    FOR EACH ROW EXECUTE FUNCTION check_comment_max_depth();

-- 9. TABEL PERCAKAPAN & PESAN KOLABORASI (CONVERSATIONS & MESSAGES) — v2.0.0
CREATE TABLE conversations (
    conversation_id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    participant_one_id             BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    participant_two_id             BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    initiator_id                   BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    status                         VARCHAR(20) NOT NULL DEFAULT 'aktif'
                                   CONSTRAINT conversations_status_check
                                   CHECK (status IN ('aktif', 'permintaan', 'ditolak')),
    declined_at                    TIMESTAMP WITH TIME ZONE,
    context_type                   VARCHAR(20)
                                   CONSTRAINT conversations_context_type_check
                                   CHECK (context_type IN ('post', 'portfolio')),
    context_ref_id                 BIGINT,
    participant_one_last_read_id   BIGINT,
    participant_two_last_read_id   BIGINT,
    last_message_at                TIMESTAMP WITH TIME ZONE,
    created_at                     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_conversation_canonical_pair CHECK (participant_one_id < participant_two_id),
    CONSTRAINT chk_conversation_initiator CHECK (initiator_id IN (participant_one_id, participant_two_id)),
    CONSTRAINT uq_conversation_pair UNIQUE (participant_one_id, participant_two_id)
);

CREATE TABLE messages (
    message_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id   BIGINT NOT NULL REFERENCES conversations(conversation_id) ON DELETE CASCADE,
    sender_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    client_message_id VARCHAR(64) NOT NULL,
    isi               TEXT NOT NULL,
    attachment_type   VARCHAR(20)
                      CONSTRAINT messages_attachment_type_check
                      CHECK (attachment_type IN ('post', 'portfolio')),
    attachment_id     BIGINT,
    is_deleted        BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at        TIMESTAMP WITH TIME ZONE,
    deleted_by        BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    alasan_hapus      TEXT,
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_message_client_id UNIQUE (conversation_id, sender_id, client_message_id),
    CONSTRAINT chk_message_isi_length CHECK (char_length(trim(isi)) BETWEEN 1 AND 2000),
    CONSTRAINT messages_soft_delete_check CHECK (
        (is_deleted = FALSE AND deleted_at IS NULL)
        OR
        (is_deleted = TRUE AND deleted_at IS NOT NULL)
    )
);

ALTER TABLE conversations
    ADD CONSTRAINT fk_conv_p1_last_read FOREIGN KEY (participant_one_last_read_id) REFERENCES messages(message_id) ON DELETE SET NULL,
    ADD CONSTRAINT fk_conv_p2_last_read FOREIGN KEY (participant_two_last_read_id) REFERENCES messages(message_id) ON DELETE SET NULL;

-- 10. TABEL REKAMAN MODERASI (MODERATION_RECORDS)
CREATE TABLE moderation_records (
    moderation_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    target_type         VARCHAR(20) NOT NULL DEFAULT 'post'
                        CONSTRAINT moderation_records_target_type_check
                        CHECK (target_type IN ('post', 'comment')),
    post_id             BIGINT REFERENCES posts(post_id) ON DELETE SET NULL,
    comment_id          BIGINT REFERENCES post_comments(comment_id) ON DELETE SET NULL,
    content_snapshot    TEXT,
    admin_id            BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    moderator_id        BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    label_ai            VARCHAR(25)
                        CHECK (label_ai IN ('aman', 'perlu_review', 'berpotensi_melanggar')),
    kategori_ai         VARCHAR(60),
    confidence          REAL CHECK (confidence BETWEEN 0 AND 1),
    penjelasan_ai       TEXT,
    keputusan_admin     VARCHAR(20)
                        CHECK (keputusan_admin IN ('setujui', 'tolak', 'minta_revisi', 'hapus_konten')),
    keputusan_moderator VARCHAR(20)
                        CHECK (keputusan_moderator IN ('setujui', 'tolak', 'minta_revisi', 'hapus_konten')),
    catatan_admin       TEXT,
    catatan_moderator   TEXT,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at          TIMESTAMP,
    CONSTRAINT moderation_records_target_check CHECK (
        (target_type = 'post' AND comment_id IS NULL)
        OR
        (target_type = 'comment' AND post_id IS NULL)
    )
);

-- 11. TABEL LAPORAN KONTEN & INTERAKSI (REPORTS)
CREATE TABLE reports (
    report_id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    target_type           VARCHAR(20) NOT NULL DEFAULT 'post'
                          CONSTRAINT reports_target_type_check
                          CHECK (target_type IN ('post', 'comment', 'message')),
    post_id               BIGINT REFERENCES posts(post_id) ON DELETE SET NULL,
    comment_id            BIGINT REFERENCES post_comments(comment_id) ON DELETE SET NULL,
    message_id            BIGINT REFERENCES messages(message_id) ON DELETE SET NULL,
    reported_user_id      BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    pelapor_id            BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    alasan                TEXT NOT NULL,
    content_snapshot      TEXT,
    context_snapshot_json TEXT,
    kategori_laporan      VARCHAR(50) NOT NULL DEFAULT 'konten_tidak_pantas'
                          CHECK (kategori_laporan IN ('spam', 'konten_tidak_pantas', 'ujaran_kebencian', 'misinformasi', 'plagiarisme', 'lainnya')),
    status                VARCHAR(15) NOT NULL DEFAULT 'baru'
                          CHECK (status IN ('baru', 'diproses', 'selesai', 'diabaikan')),
    ditinjau_oleh         BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    tindakan_diambil      VARCHAR(50)
                          CHECK (tindakan_diambil IN ('postingan_dihapus', 'komentar_dihapus', 'pesan_dihapus', 'peringatan', 'laporan_ditolak', 'sedang_investigasi')),
    catatan_tinjauan      TEXT,
    created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at           TIMESTAMP,
    CONSTRAINT reports_target_check CHECK (
        (target_type = 'post' AND comment_id IS NULL AND message_id IS NULL)
        OR
        (target_type = 'comment' AND post_id IS NULL AND message_id IS NULL)
        OR
        (target_type = 'message' AND post_id IS NULL AND comment_id IS NULL)
    )
);

-- 12. TABEL LOG REKOMENDASI (RECOMMENDATION_LOGS)
CREATE TABLE recommendation_logs (
    rec_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pemohon_id      BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    kandidat_id     BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    kebutuhan_teks  TEXT,
    skor            REAL NOT NULL CHECK (skor BETWEEN 0 AND 1),
    alasan          TEXT,
    umpan_balik     VARCHAR(15) CHECK (umpan_balik IN ('relevan', 'tidak_relevan')),
    is_fallback     BOOLEAN NOT NULL DEFAULT FALSE,
    sumber          VARCHAR(20) NOT NULL DEFAULT 'match' CHECK (sumber IN ('match', 'for_post')),
    post_id         BIGINT REFERENCES posts(post_id) ON DELETE SET NULL,
    model_version   VARCHAR(20) NOT NULL DEFAULT 'tfidf-v1',
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_recommendation_self CHECK (pemohon_id <> kandidat_id)
);

-- 13. TABEL NOTIFIKASI PENGGUNA (NOTIFICATIONS)
CREATE TABLE notifications (
    notification_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    jenis           VARCHAR(30) NOT NULL
                    CHECK (jenis IN (
                        'moderasi_disetujui', 'moderasi_revisi', 'moderasi_ditolak', 'moderasi_takedown',
                        'laporan_selesai', 'laporan_diabaikan', 'pertemanan_diterima', 'pertemanan_baru',
                        'skpi_terverifikasi', 'skpi_ditolak',
                        'post_disukai', 'komentar_baru', 'komentar_balasan',
                        'komentar_disetujui', 'komentar_ditolak', 'komentar_takedown',
                        'pesan_kolaborasi_baru', 'permintaan_pesan_baru', 'permintaan_pesan_diterima'
                    )),
    judul           VARCHAR(150) NOT NULL,
    isi             TEXT NOT NULL,
    tautan          VARCHAR(255) CHECK (tautan IS NULL OR tautan LIKE '/%'),
    ref_type        VARCHAR(30),
    ref_id          BIGINT,
    is_read         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 14. TABEL BOOKMARK PROFIL PRIVAT (USER_BOOKMARKS) — v2.0.0
CREATE TABLE user_bookmarks (
    user_id         BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    target_user_id  BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    catatan         VARCHAR(160),
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, target_user_id),
    CONSTRAINT chk_bookmark_self CHECK (user_id <> target_user_id)
);

-- 15. TABEL VERIFIKASI TRANSKRIP SKPI (SKPI_TRANSCRIPTS) — v2.0.0
CREATE TABLE skpi_transcripts (
    transcript_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    verification_code   VARCHAR(32) NOT NULL UNIQUE,
    user_id             BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    issued_by           BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    snapshot_hash       VARCHAR(64) NOT NULL,
    total_poin          INT NOT NULL CHECK (total_poin >= 0),
    total_terverifikasi INT NOT NULL CHECK (total_terverifikasi > 0),
    download_count      INT NOT NULL DEFAULT 0,
    last_downloaded_at  TIMESTAMP WITH TIME ZONE,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_skpi_transcript_snapshot UNIQUE (user_id, snapshot_hash)
);

-- 16. INDEKS PERFORMA & FILTER
CREATE INDEX idx_user_skills_skill             ON user_skills (skill_id);
CREATE INDEX idx_portfolio_user                ON portfolio_items (user_id);
CREATE INDEX idx_portfolio_kategori            ON portfolio_items (kategori);
CREATE INDEX idx_portfolio_verifikasi          ON portfolio_items (status_verifikasi);
CREATE INDEX idx_portfolio_review_fifo         ON portfolio_items (submitted_at ASC) WHERE status_verifikasi = 'menunggu_review';
CREATE INDEX idx_portfolio_review_logs_item    ON portfolio_review_logs (portfolio_id, created_at);
CREATE INDEX idx_portfolio_review_logs_reviewer ON portfolio_review_logs (reviewer_id, created_at);
CREATE INDEX idx_posts_user                    ON posts (user_id);
CREATE INDEX idx_posts_status                  ON posts (status);
CREATE INDEX idx_posts_deleted                 ON posts (is_deleted);
CREATE INDEX idx_post_likes_user               ON post_likes (user_id);
CREATE INDEX idx_post_likes_post_created       ON post_likes (post_id, created_at DESC);
CREATE INDEX idx_comments_top_level            ON post_comments (post_id, created_at DESC, comment_id DESC) WHERE parent_comment_id IS NULL;
CREATE INDEX idx_comments_parent               ON post_comments (parent_comment_id, created_at ASC) WHERE parent_comment_id IS NOT NULL;
CREATE INDEX idx_comments_user                 ON post_comments (user_id);
CREATE INDEX idx_comments_mod_pending          ON post_comments (created_at ASC) WHERE status IN ('menunggu_review', 'direview') AND is_deleted = FALSE;
CREATE INDEX idx_conversations_p1              ON conversations (participant_one_id, last_message_at DESC, conversation_id DESC);
CREATE INDEX idx_conversations_p2              ON conversations (participant_two_id, last_message_at DESC, conversation_id DESC);
CREATE INDEX idx_conversations_status          ON conversations (status);
CREATE INDEX idx_messages_conv_created         ON messages (conversation_id, created_at DESC, message_id DESC);
CREATE INDEX idx_messages_sender               ON messages (sender_id);
CREATE INDEX idx_friendships_requester         ON friendships (requester_id);
CREATE INDEX idx_friendships_addressee         ON friendships (addressee_id);
CREATE INDEX idx_friendships_status            ON friendships (status);
CREATE INDEX idx_user_blocks_blocker           ON user_blocks (blocker_id);
CREATE INDEX idx_user_blocks_blocked           ON user_blocks (blocked_id);
CREATE INDEX idx_moderation_post               ON moderation_records (post_id);
CREATE INDEX idx_moderation_comment            ON moderation_records (comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX idx_moderation_pending            ON moderation_records (created_at) WHERE keputusan_admin IS NULL AND keputusan_moderator IS NULL;
CREATE INDEX idx_reports_post                  ON reports (post_id);
CREATE INDEX idx_reports_status                ON reports (status);
CREATE INDEX idx_reports_kategori              ON reports (kategori_laporan);
CREATE UNIQUE INDEX uq_reports_active_per_user         ON reports (post_id, pelapor_id) WHERE post_id IS NOT NULL AND status IN ('baru', 'diproses');
CREATE UNIQUE INDEX uq_reports_active_comment_per_user ON reports (comment_id, pelapor_id) WHERE comment_id IS NOT NULL AND status IN ('baru', 'diproses');
CREATE UNIQUE INDEX uq_reports_active_message_per_user ON reports (message_id, pelapor_id) WHERE message_id IS NOT NULL AND status IN ('baru', 'diproses');
CREATE INDEX idx_reclog_pemohon                ON recommendation_logs (pemohon_id);
CREATE INDEX idx_reclog_eval                   ON recommendation_logs (pemohon_id, created_at);
CREATE INDEX idx_reclog_post                   ON recommendation_logs (post_id);
CREATE INDEX idx_notifications_user_created    ON notifications (user_id, created_at DESC);
CREATE INDEX idx_notifications_unread          ON notifications (user_id, created_at DESC) WHERE is_read = FALSE;
CREATE UNIQUE INDEX uq_notifications_ref       ON notifications (user_id, jenis, ref_type, ref_id) WHERE ref_type IS NOT NULL AND ref_id IS NOT NULL;
CREATE INDEX idx_user_bookmarks_user_created   ON user_bookmarks (user_id, created_at DESC);
CREATE INDEX idx_skpi_transcripts_user         ON skpi_transcripts (user_id, created_at DESC);
