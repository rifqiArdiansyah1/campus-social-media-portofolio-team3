# Desain Sistem — CampusFolio (Campus Social Media/Portfolio, Team 3)

Status: **Revisi v1.1** · 27 Oktober 2026 · Turunan dari `04-prd.md` dan `05-initial-backlog.md`  
Perubahan Klien: Penambahan role Moderator (Kaprodi), Pertemanan, Blokir Profil, SKPI/Sertifikat/Artikel Ilmiah, Tinjauan Konten & Portofolio, Pelaporan & Penghapusan Postingan, serta Integrasi Seluruh Aktivitas ke Dashboard Home.

---

## 1. Ringkasan Diagram

| Diagram | Menjawab Pertanyaan | File Gambar / Vektor | Sumber Mermaid |
| :--- | :--- | :--- | :--- |
| **Use Case Diagram** | Siapa yang memakai sistem dan fitur apa yang tersedia untuk masing-masing role? | `diagrams/use-case.svg` / `.png` | `diagrams/mermaid/use-case.mmd` |
| **Activity Diagram AD-01** | Bagaimana alur posting foto+teks, inspeksi AI, laporan pelanggaran, serta tinjauan dan takedown postingan oleh Kaprodi/Admin? | `diagrams/activity-posting-moderasi.svg` / `.png` | `diagrams/mermaid/activity-posting-moderasi.mmd` |
| **Activity Diagram AD-02** | Bagaimana alur navigasi Dashboard Home terpadu, pengelolaan pertemanan mahasiswa, blokir profil, dan rekomendasi kolaborator AI? | `diagrams/activity-pencarian-rekomendasi.svg` / `.png` | `diagrams/mermaid/activity-pencarian-rekomendasi.mmd` |
| **Activity Diagram AD-03** | Bagaimana alur unggah dokumen portofolio (SKPI, Sertifikat, Artikel Ilmiah) dan proses verifikasi oleh Kaprodi? | `diagrams/activity-portofolio-skpi.svg` / `.png` | `diagrams/mermaid/activity-portofolio-skpi.mmd` |
| **Entity Relationship Diagram (ERD)** | Data apa saja yang disimpan dan bagaimana relasi antar entitas (termasuk pertemanan, blokir, takedown, dan verifikasi SKPI)? | `diagrams/erd.svg` / `.png` | `diagrams/mermaid/erd.mmd`, `schema.sql` |

---

## 2. Use Case Diagram

![Use Case Diagram CampusFolio](diagrams/use-case.png)

```mermaid
flowchart LR
    subgraph AKTOR_KIRI[" "]
        MHS(("Mahasiswa\n(Aktor Utama)"))
    end

    subgraph SYSTEM["Sistem CampusFolio (v1.1)"]
        UC01(["UC-01: Registrasi & Login"])
        UC02(["UC-02: Logout"])
        UC03(["UC-03: Kelola Profil & Skills"])
        UC04(["UC-04: Akses Home Dashboard"])
        UC05(["UC-05: Kelola Pertemanan"])
        UC06(["UC-06: Blokir & Buka Blokir Pengguna"])
        UC07(["UC-07: Upload Portofolio (SKPI/Sertifikat/Artikel)"])
        UC08(["UC-08: Buat Postingan (Foto + Teks)"])
        UC09(["UC-09: Klasifikasi Konten Awal (AI)"])
        UC10(["UC-10: Cari Mahasiswa / Karya / Postingan"])
        UC11(["UC-11: Lihat Detail Profil & Portofolio"])
        UC12(["UC-12: Rekomendasi Kolaborator AI"])
        UC13(["UC-13: Hitung Kemiripan TF-IDF & Cosine Similarity"])
        UC14(["UC-14: Laporkan Postingan Melanggar"])
        UC15(["UC-15: Tinjau Antrean Konten & Terima Laporan"])
        UC16(["UC-16: Tinjau Upload Portofolio & Validasi SKPI"])
        UC17(["UC-17: Hapus / Takedown Postingan"])
    end

    subgraph AKTOR_KANAN[" "]
        MOD_ADM(("Moderator (Kaprodi)\n& Admin"))
        AI(("Layanan AI\n(Text Model)"))
    end

    %% Relasi Mahasiswa
    MHS --- UC01
    MHS --- UC02
    MHS --- UC03
    MHS --- UC04
    MHS --- UC05
    MHS --- UC06
    MHS --- UC07
    MHS --- UC08
    MHS --- UC10
    MHS --- UC11
    MHS --- UC12
    MHS --- UC14

    %% Relasi Include & Extend
    UC08 -.->|«include»| UC09
    UC12 -.->|«include»| UC13
    UC17 -.->|«extend»| UC15

    %% Relasi AI
    UC09 --- AI
    UC13 --- AI

    %% Relasi Moderator & Admin
    MOD_ADM --- UC01
    MOD_ADM --- UC04
    MOD_ADM --- UC15
    MOD_ADM --- UC16
    MOD_ADM --- UC17
```

### 2.1 Aktor
1. **Mahasiswa (Aktor Utama):** Pengguna inti platform yang mengelola profil, mengunggah portofolio (karya, sertifikat, SKPI, artikel ilmiah), membuat postingan foto & teks, menjalin pertemanan, memblokir pengguna jika diperlukan, serta melaporkan konten melanggar.
2. **Moderator / Kaprodi (Aktor Utama):** Kepala Program Studi yang memiliki wewenang khusus untuk memoderasi postingan mahasiswa prodinya, meninjau dan memvalidasi pengajuan SKPI dan artikel ilmiah, memproses laporan pelanggaran, serta melakukan takedown (hapus postingan).
3. **Admin Kemahasiswaan (Aktor Utama):** Administrator tingkat universitas yang memiliki kontrol moderasi global lintas program studi, pengelolaan akun, dan eskalasi laporan.
4. **Layanan AI (Aktor Sekunder / Sistem Eksternal):** Model Text NLP (TF-IDF Matcher & Content Moderator) yang bertugas menghitung kecocokan rekomendasi dan memindai teks postingan secara otomatis.

### 2.2 Daftar Use Case

| Kode | Use Case | Aktor | Relasi | User Story |
| :--- | :--- | :--- | :--- | :--- |
| **UC-01** | Registrasi & Login | Mahasiswa, Moderator, Admin | — | US-01 |
| **UC-02** | Logout | Semua Aktor | — | US-12 |
| **UC-03** | Kelola Profil & Skill/Minat | Mahasiswa | — | US-02 |
| **UC-04** | Akses Home Dashboard Terpadu | Mahasiswa, Moderator, Admin | — | US-18 |
| **UC-05** | Kelola Pertemanan (Kirim/Terima/Tolak) | Mahasiswa | — | US-13 |
| **UC-06** | Blokir & Buka Blokir Pengguna (Kelola Daftar Blokir) | Mahasiswa | — | US-14 |
| **UC-07** | Upload Portofolio (Karya, SKPI, Sertifikat, Artikel Ilmiah) | Mahasiswa | — | US-03, US-15 |
| **UC-08** | Buat Postingan (Fokus Foto + Teks) | Mahasiswa | `«include»` UC-09 | US-04 |
| **UC-09** | Klasifikasi Awal Konten Teks (AI) | Layanan AI | di-include UC-08 | US-09 |
| **UC-10** | Cari Mahasiswa / Portofolio / Postingan | Mahasiswa | — | US-05 |
| **UC-11** | Lihat Detail Profil & Portofolio Mahasiswa | Mahasiswa | — | US-06 |
| **UC-12** | Lihat Rekomendasi Kolaborator AI | Mahasiswa | `«include»` UC-13 | US-07 |
| **UC-13** | Hitung Kemiripan TF-IDF & Cosine Similarity | Layanan AI | di-include UC-12 | US-07, US-08 |
| **UC-14** | Laporkan Postingan Melanggar | Mahasiswa | — | US-11 |
| **UC-15** | Tinjau Antrean Postingan & Laporan Konten | Moderator (Kaprodi), Admin | — | US-10 |
| **UC-16** | Tinjau & Validasi Upload Portofolio / SKPI | Moderator (Kaprodi), Admin | — | US-16 |
| **UC-17** | Hapus / Takedown Postingan Pelanggar | Moderator (Kaprodi), Admin | `«extend»` UC-15 | US-17 |

---

## 3. Activity Diagram

### 3.1 AD-01 — Pembuatan Postingan (Foto + Teks), Pelaporan, & Tinjauan/Hapus Postingan

![Activity Diagram AD-01](diagrams/activity-posting-moderasi.png)

```mermaid
flowchart TB
    subgraph MHS["Mahasiswa"]
        M0(["Mulai"]) --> M1["Tulis caption/teks dan unggah foto; pilih tipe: umum / cari anggota"]
        M1 --> M2["Kirim posting"]
        M_REP["Mahasiswa lain temukan pelanggaran -> Kirim Laporan Postingan"]
        M9["Terima notifikasi status moderasi/takedown; revisi jika diminta"] --> MF(["Selesai"])
    end

    subgraph SIS["Sistem CampusFolio"]
        S1["Validasi input teks & foto, simpan draft"] --> S2["Kirim teks & metadata ke Layanan AI"]
        D1{"Aman dan confidence >= ambang?"}
        S3["Masuk antrean moderasi (status: menunggu_review)"]
        S4["Tayangkan posting di Feed & Home (status: tayang)"] --> SF(["Posting tayang"])
        S_REP["Terima laporan; tandai posting (status: direview) dan masukkan ke Antrean Laporan"]
        S5["Kirim notifikasi keputusan moderasi/penghapusan ke pembuat post"]
        S6["Hapus/takedown posting dari feed (soft delete: is_deleted = true)"]
    end

    subgraph AIL["Layanan AI (NLP & Vision)"]
        A1["Analisis teks: klasifikasi label, kategori, confidence, & penjelasan"]
    end

    subgraph MOD_ADM["Moderator (Kaprodi) / Admin"]
        AD1["Buka Antrean Moderasi & Laporan Konten"] --> D2{"Jenis tindakan evaluasi?"}
        AD2["Isi catatan penolakan / minta revisi"]
        AD3["Hapus / Takedown Postingan (pelanggaran berat)"]
    end

    M2 --> S1
    S2 --> A1 --> D1
    D1 -- "Ya" --> S4
    D1 -- "Tidak / Perlu Review / AI Gagal" --> S3 --> AD1
    
    M_REP --> S_REP --> AD1
    
    D2 -- "Setujui" --> S4
    D2 -- "Minta Revisi / Tolak" --> AD2 --> S5 --> M9
    D2 -- "Hapus Postingan" --> AD3 --> S6 --> S5
```

---

### 3.2 AD-02 — Home Dashboard Terpadu, Pertemanan, Blokir Profil, & Rekomendasi AI

![Activity Diagram AD-02](diagrams/activity-pencarian-rekomendasi.png)

```mermaid
flowchart TB
    subgraph MHS["Mahasiswa"]
        M0(["Buka Menu Home / Dashboard"]) --> M_DASH["Akses Dashboard Sentral: Feed Aktivitas, Postingan Teman, & Widget Rekomendasi"]
        M_DASH --> M1["Eksplorasi Profil / Cari Rekan Kolaborasi"]
        M1 --> D_ACT{"Pilihan Aksi Mahasiswa?"}
        
        D_ACT -- "Tambah Pertemanan" --> M_FR["Kirim Permintaan Pertemanan (Friend Request)"]
        D_ACT -- "Privasi Terganggu" --> M_BLK["Blokir Profil Pengguna"]
        D_ACT -- "Ajak Kolaborasi" --> M_KOLAB["Hubungi via Kontak Profil / Kolaborasi Proyek"] --> MF1(["Kolaborasi Dimulai"])
        
        M_ACC["Terima / Tolak Permintaan Pertemanan di Home Dashboard"] --> MF_FR(["Jaringan Pertemanan Diperbarui"])
    end

    subgraph SIS["Sistem CampusFolio"]
        S_HOME["Agregasi Aktivitas: Postingan, Status Verifikasi SKPI, Rekomendasi AI, & Notifikasi Teman"] --> M_DASH
        S_REQ["Simpan Permintaan Pertemanan (status: menunggu) & kirim notifikasi"] --> M_ACC
        S_BLK["Catat Blokir di user_blocks; sembunyikan profil & postingan timbal balik"] --> MF_BLK(["Profil Diblokir"])
        
        S_SEARCH["Pencarian Berbasis Kata Kunci / Tag Keahlian"]
        S_AI_FETCH["Ambil Profil, Skill, & Minat Pemohon vs Kandidat"]
        D2{"Skor di atas ambang & AI berhasil?"}
        S_REC_OUT["Susun Daftar Rekomendasi + Skor Kecocokan (%) & Alasan"]
        S_SHOW["Tampilkan Hasil Pencarian & Kartu Rekomendasi AI di Feed/Home"]
    end

    subgraph AIL["Layanan AI (TF-IDF & NLP Matcher)"]
        A1["Hitung kemiripan teks profil, skill pelengkap, dan deskripsi kebutuhan"]
    end

    M1 --> SIS_IN{"Mode Pencarian?"}
    SIS_IN -- "Kata Kunci / Skill" --> S_SEARCH --> S_SHOW
    SIS_IN -- "Rekomendasi AI" --> S_AI_FETCH --> A1 --> D2
    D2 -- "Ya" --> S_REC_OUT --> S_SHOW
    D2 -- "Tidak / Fallback" --> S_SEARCH
    
    S_SHOW --> D_ACT
    M_FR --> S_REQ
    M_BLK --> S_BLK
```

---

### 3.3 AD-03 — Unggah dan Tinjauan Portofolio (SKPI, Sertifikat, & Artikel Ilmiah)

![Activity Diagram AD-03](diagrams/activity-portofolio-skpi.png)

```mermaid
flowchart TB
    subgraph MHS["Mahasiswa"]
        P0(["Mulai"]) --> P1["Buka Menu Portofolio -> Tambah Capaian Baru"]
        P1 --> P2["Pilih Kategori: Proyek / SKPI / Sertifikat / Artikel Ilmiah"]
        P2 --> P3["Unggah Dokumen Bukti (PDF/Gambar), Isi No. Dokumen & Penerbit"]
        P3 --> P4["Submit Pengajuan Portofolio"]
        P_NOTIF["Terima Notifikasi Hasil Verifikasi (Terverifikasi / Ditolak)"] --> PF(["Selesai"])
    end

    subgraph SIS["Sistem CampusFolio"]
        S1["Validasi kelengkapan form & berkas dokumen bukti"] --> S2["Simpan portofolio (status: menunggu_review)"]
        S2 --> S3["Arahkan ke Antrean Tinjauan Portofolio Kaprodi (sesuai jurusan)"]
        S_OK["Ubah status: terverifikasi; beri Badge Resmi & Catat Poin SKPI"] --> S_NOTIF
        S_REJ["Ubah status: ditolak; simpan catatan perbaikan dari verifikator"] --> S_NOTIF
        S_NOTIF["Kirim notifikasi real-time & perbarui tampilan Home Dashboard"] --> P_NOTIF
    end

    subgraph MOD["Moderator (Kaprodi Jurusan) / Admin"]
        V1["Buka Antrean Tinjauan Upload Portofolio & SKPI Prodi"] --> V2["Periksa keabsahan sertifikat / DOI artikel ilmiah / dokumen"]
        V2 --> D_VERIF{"Hasil Tinjauan Kelayakan?"}
        V_ACC["Pilih: Setujui & Verifikasi Capaian"]
        V_REJ["Pilih: Tolak / Minta Perbaikan Dokumen (isi catatan)"]
    end

    P4 --> S1
    S3 --> V1
    D_VERIF -- "Valid & Memenuhi Syarat" --> V_ACC --> S_OK
    D_VERIF -- "Tidak Valid / Berkas Kurang" --> V_REJ --> S_REJ
```

---

## 4. Entity Relationship Diagram (ERD)

![ERD CampusFolio](diagrams/erd.png)

```mermaid
erDiagram
    users ||--o{ portfolio_items : memiliki
    users ||--o{ posts : menulis
    users ||--o{ user_skills : memiliki
    users ||--o{ moderation_records : "admin_id / moderator_id"
    users ||--o{ reports : "pelapor_id"
    users ||--o{ reports : "ditinjau_oleh"
    users ||--o{ recommendation_logs : "pemohon_id"
    users ||--o{ recommendation_logs : "kandidat_id"
    users ||--o{ friendships : "requester_id"
    users ||--o{ friendships : "addressee_id"
    users ||--o{ user_blocks : "blocker_id"
    users ||--o{ user_blocks : "blocked_id"
    users ||--o{ post_likes : "menyukai"
    posts ||--o{ post_likes : "disukai"
    users ||--o{ post_comments : "menulis"
    posts ||--o{ post_comments : "memiliki"
    post_comments ||--o{ post_comments : "membalas (1 level)"
    post_comments ||--o{ moderation_records : "ditinjau"
    post_comments ||--o{ reports : "dilaporkan"
    users ||--o{ conversations : "participant_one / two"
    conversations ||--o{ messages : "berisi"
    users ||--o{ messages : "mengirim"
    messages ||--o{ reports : "dilaporkan"
    users ||--o{ user_bookmarks : "menyimpan"
    users ||--o{ skpi_transcripts : "transkrip_resmi"
    skills ||--o{ user_skills : ""
    skills ||--o{ portfolio_skills : ""
    skills ||--o{ post_skills : ""
    portfolio_items ||--o{ portfolio_skills : "diberi tag"
    posts ||--o{ post_skills : "diberi tag"
    posts ||--o{ moderation_records : ditinjau
    posts ||--o{ reports : dilaporkan

    users {
        bigint user_id PK
        varchar(20) nim UK
        varchar(100) nama
        varchar(100) email UK
        varchar(255) password_hash
        varchar(100) jurusan
        int angkatan
        text bio
        varchar(255) kontak_url
        enum role "mahasiswa, moderator, admin"
        timestamp created_at
    }
    skills {
        bigint skill_id PK
        varchar(60) nama UK
        enum tipe "skill, minat"
    }
    user_skills {
        bigint user_id PK, FK
        bigint skill_id PK, FK
        enum level "pemula, menengah, mahir"
    }
    friendships {
        bigint friendship_id PK
        bigint requester_id FK
        bigint addressee_id FK
        enum status "menunggu, diterima, ditolak"
        timestamp created_at
        timestamp updated_at
    }
    user_blocks {
        bigint block_id PK
        bigint blocker_id FK
        bigint blocked_id FK
        text alasan
        timestamp created_at
    }
    portfolio_items {
        bigint portfolio_id PK
        bigint user_id FK
        varchar(150) judul
        text deskripsi
        varchar(255) tautan_url
        varchar(255) gambar_url
        enum kategori "proyek, skpi, sertifikat, artikel_ilmiah"
        varchar(100) nomor_dokumen
        varchar(150) penerbit
        date tanggal_terbit
        varchar(255) file_url
        enum status_verifikasi "draft, menunggu_review, terverifikasi, ditolak"
        bigint diverifikasi_oleh FK
        text catatan_verifikasi
        timestamp verified_at
        timestamp created_at
    }
    portfolio_skills {
        bigint portfolio_id PK, FK
        bigint skill_id PK, FK
    }
    posts {
        bigint post_id PK
        bigint user_id FK
        text isi
        varchar(255) gambar_url "fokus foto + teks"
        enum tipe "umum, cari_anggota"
        enum status "draft, tayang, menunggu_review, direview, ditolak, revisi, dihapus"
        boolean is_deleted
        timestamp deleted_at
        bigint deleted_by FK
        text alasan_hapus
        timestamp created_at
    }
    post_skills {
        bigint post_id PK, FK
        bigint skill_id PK, FK
    }
    moderation_records {
        bigint moderation_id PK
        bigint post_id FK
        bigint admin_id FK
        bigint moderator_id FK "Kaprodi"
        enum label_ai "aman, perlu_review, berpotensi_melanggar"
        varchar(60) kategori_ai
        float confidence
        text penjelasan_ai
        enum keputusan_admin "setujui, tolak, minta_revisi, hapus_konten"
        enum keputusan_moderator "setujui, tolak, minta_revisi, hapus_konten"
        text catatan_admin
        timestamp created_at
        timestamp decided_at
    }
    reports {
        bigint report_id PK
        bigint post_id FK
        bigint pelapor_id FK
        text alasan
        enum kategori_laporan "spam, konten_tidak_pantas, ujaran_kebencian, dll"
        enum status "baru, diproses, selesai, diabaikan"
        bigint ditinjau_oleh FK "moderator / admin"
        varchar(50) tindakan_diambil "postingan_dihapus, peringatan, dll"
        text catatan_tinjauan
        timestamp created_at
        timestamp resolved_at
    }
    recommendation_logs {
        bigint rec_id PK
        bigint pemohon_id FK
        bigint kandidat_id FK
        text kebutuhan_teks
        float skor
        text alasan
        enum umpan_balik "relevan, tidak_relevan"
        timestamp created_at
    }
```

---

## 5. Matriks Keterlacakan (Traceability Matrix)

| User Story | Use Case | Activity Diagram | Tabel Basis Data Terkait |
| :--- | :--- | :--- | :--- |
| **US-01** Login & Sesi | UC-01 | — | `users` |
| **US-02** Kelola Profil & Skill | UC-03 | — | `users`, `user_skills`, `skills` |
| **US-03** Tambah Portofolio Karya | UC-07 | AD-03 | `portfolio_items`, `portfolio_skills` |
| **US-04** Posting Foto + Teks | UC-08 | AD-01 | `posts`, `post_skills` |
| **US-05** Pencarian Mahasiswa & Skill | UC-10 | AD-02 | `users`, `portfolio_items`, `posts`, `skills` |
| **US-06** Lihat Detail Profil Rekan | UC-11 | AD-02 | `users`, `portfolio_items`, `user_skills` |
| **US-07** Rekomendasi Kolaborator AI | UC-12, UC-13 | AD-02 | `user_skills`, `recommendation_logs` |
| **US-08** Rekomendasi Kebutuhan Proyek | UC-13 | AD-02 | `post_skills`, `recommendation_logs` |
| **US-09** Klasifikasi Konten Awal (AI) | UC-09 | AD-01 | `moderation_records` |
| **US-10** Tinjauan Konten & Laporan | UC-15 | AD-01 | `moderation_records`, `reports`, `posts` |
| **US-11** Laporkan Konten Melanggar | UC-14 | AD-01 | `reports` |
| **US-12** Logout Akun | UC-02 | — | `users` |
| **US-13** Tambah Pertemanan Mahasiswa | UC-05 | AD-02 | `friendships` |
| **US-14** Blokir & Buka Blokir Pengguna | UC-06 | AD-02 | `user_blocks` |
| **US-15** Upload SKPI & Artikel Ilmiah | UC-07 | AD-03 | `portfolio_items` (`kategori`, `file_url`, `nomor_dokumen`) |
| **US-16** Tinjauan Portofolio oleh Kaprodi | UC-16 | AD-03 | `portfolio_items` (`status_verifikasi`, `diverifikasi_oleh`) |
| **US-17** Hapus / Takedown Postingan | UC-17 | AD-01 | `posts` (`is_deleted`, `deleted_by`, `alasan_hapus`) |
| **US-18** Home Dashboard Terpadu | UC-04 | AD-02 | `posts`, `friendships`, `portfolio_items`, `recommendation_logs` |
| **US-19** Apresiasi / Likes Postingan (v2.0) | UC-08 | AD-01 | `post_likes`, `posts`, `notifications` |
| **US-20** Komentar & Reply 1 Level + AI-2 (v2.0) | UC-08, UC-09 | AD-01 | `post_comments`, `moderation_records`, `notifications` |
| **US-21** Pelaporan & Takedown Komentar (v2.0) | UC-14, UC-15, UC-17 | AD-01 | `reports`, `post_comments`, `moderation_records` |
| **US-22** Direct Message Hybrid & Request (v2.0) | UC-05, UC-12 | AD-02 | `conversations`, `messages`, `friendships`, `user_blocks` |
| **US-23** Pelaporan & Audit Snapshot DM (v2.0) | UC-14, UC-15 | AD-01 | `reports`, `messages`, `conversations` |
| **US-24** Bookmark Profil Privat (v2.0) | UC-10, UC-11 | AD-02 | `user_bookmarks`, `user_blocks` |
| **US-25** Export PDF & Verifikasi SKPI (v2.0) | UC-07, UC-16 | AD-03 | `portfolio_items`, `skpi_transcripts`, `users` |

---

## 6. Keputusan Desain & Aturan Bisnis

1. **Role Kaprodi sebagai Moderator:** Kaprodi memiliki peran pengawasan setingkat Program Studi menggunakan `jurusan` ter-normalisasi. Untuk postingan, portofolio, komentar, dan laporan DM, kewenangan mengikuti prodi **penulis konten / pengirim terlapor** (Admin memiliki wewenang lintas prodi dan menangani item tanpa prodi/Kaprodi). Kaprodi pemilik postingan melihat komentar lintas prodi secara *read-only*, dan pelapor lintas prodi mendapat status `"diteruskan_ke_prodi_terlapor"`.
2. **Soft Delete Postingan, Komentar, & Bukti Snapshot Audit:** Konten yang di-takedown memakai `is_deleted = TRUE` + `deleted_by_role` dan tidak melanggar constraint saat akun staf dihapus (`ON DELETE SET NULL`). Tabel audit (`reports`, `moderation_records`) menyimpan `content_snapshot` (dan `context_snapshot_json` untuk DM) dengan FK `ON DELETE SET NULL` agar bukti tetap utuh.
3. **Pencatatan & Export PDF SKPI Terverifikasi:** Hanya portofolio berstatus `terverifikasi` yang dihitung sebagai poin SKPI resmi dan dicetak ke PDF melalui tabel verifikasi `skpi_transcripts`.
4. **Agregasi Dashboard Home:** Dashboard Home menyajikan *All-in-One Feed*: postingan mahasiswa, permintaan pertemanan tertunda, capaian SKPI terbaru, rekomendasi kolaborator AI, dan alert ringkasan review (termasuk antrean komentar AI) untuk Kaprodi/Admin.
5. **Privasi Blokir Zero-Leakage & DM Hybrid:** Seluruh permukaan v2 menyembunyikan status blokir dari pihak terblokir (`404` / `"unavailable"` tanpa `is_blocked_pair`). Penolakan permintaan DM bersifat senyap (`permintaan` / `request_waiting`) disertai masa tenggang 24 jam sebelum pengirim dapat mengajukan permintaan baru.
