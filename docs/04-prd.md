# 04 — Product Requirements Document (PRD)

**Proyek:** CampusFolio — Campus Social Media & Portfolio  
**Versi:** 1.1 (Revisi Klien: Role Moderator/Kaprodi, Pertemanan, Blokir Profil, SKPI/Sertifikat/Artikel Ilmiah, Moderasi Konten & Dashboard Home Terpadu)  
**Tanggal:** 27 Oktober 2026  

---

## 1. Persona Pengguna

- **Persona 1: Mahasiswa Aktif (Pencari Tim & Pemilik Portofolio)**
  - *Karakteristik:* Mahasiswa yang ingin memamerkan karya proyek perkuliahan, sertifikat pelatihan, capaian SKPI, dan artikel ilmiah yang telah dipublikasikan.
  - *Tujuan:* Membangun jejaring pertemanan antar mahasiswa, mencari rekan kolaborasi lomba/tugas akhir dengan rekomendasi AI, dan mengajukan bukti portofolio untuk validasi SKPI prodi.
- **Persona 2: Moderator / Kepala Program Studi (Kaprodi)**
  - *Karakteristik:* Ketua Program Studi atau dosen/staf yang ditugaskan sebagai pengawas akademik dan etika pada tingkat prodi.
  - *Tujuan:* Memoderasi postingan mahasiswa prodinya, meninjau dan memvalidasi keabsahan dokumen portofolio (SKPI, sertifikat kompetensi, dan artikel ilmiah), serta menerima laporan pelanggaran dan melakukan *takedown* (hapus postingan) jika melanggar ketentuan.
- **Persona 3: Administrator Kemahasiswaan (Super Admin)**
  - *Karakteristik:* Staf Biro Kemahasiswaan & Alumni tingkat universitas.
  - *Tujuan:* Mengawasi ekosistem kampus secara menyeluruh lintas prodi, memantau antrean laporan eskalasi, mengelola pengguna, dan memastikan keamanan platform.

---

## 2. Batasan Ruang Lingkup (Scope Boundaries)

### In-Scope:
1. **Autentikasi & Akun Multi-Role:** Mahasiswa, Moderator (Kaprodi), dan Admin.
2. **Sistem Pertemanan Mahasiswa (Networking):** Kirim permohonan teman, terima/tolak, daftar teman, dan filter feed teman.
3. **Fitur Privasi & Blokir Profil:** Mahasiswa dapat memblokir profil pengguna lain demi keamanan dan kenyamanan privasi.
4. **Portofolio Terintegrasi SKPI, Sertifikat, & Artikel Ilmiah:**
   - Kategori karya: Proyek Aplikasi/Desain, Bukti SKPI, Sertifikat Pelatihan/Kompetensi, dan Publikasi Artikel Ilmiah (Jurnal/Konferensi).
   - Form unggah menyertakan nomor dokumen/DOI, nama penerbit/institusi, tanggal terbit, dan tautan berkas dokumen bukti (PDF).
   - Antrean **Tinjauan Upload Portofolio** oleh Kaprodi / Admin untuk persetujuan status terverifikasi.
5. **Feed Postingan (Fokus Foto & Teks):** Mahasiswa dapat mengunggah postingan linimasa yang berfokus pada foto kegiatan/hasil karya + teks caption informatif.
6. **Sistem Pelaporan Konten (Report System):** Mahasiswa dapat melaporkan postingan yang melanggar norma dengan kategori (spam, ujaran kebencian, konten tidak pantas, plagiarisme).
7. **Tinjauan Konten & Hak Hapus (Moderasi & Takedown):** Moderator (Kaprodi) dan Admin dapat meninjau antrean postingan, menerima laporan masuk, dan mengeksekusi penghapusan postingan (*soft-delete* dengan audit trail).
8. **Dashboard Sentral / Menu Home Terpadu:** Menu Home merangkum seluruh aktivitas sentral:
   - Feed linimasa (semua, teman, rekrutmen tim).
   - Widget pertemanan & permintaan pertemanan tertunda.
   - Widget portofolio SKPI & karya ilmiah terbaru.
   - Rekomendasi kolaborator AI (TF-IDF & Cosine Similarity Matcher).
   - *Quick Action Alert* bagi Moderator/Admin (jumlah postingan pending, laporan masuk, & tinjauan SKPI).

### Out-of-Scope (Rilis v1.0.0 — Academic Capstone; Bagian Fitur Dipromosikan ke v2.0.0):
- **Fitur Suka (Likes) & Komentar (Comments):** Ditunda pada rilis v1.0.0, **resmi dipromosikan ke Ruang Lingkup v2.0.0** (`FR-13`, `FR-14`, `FR-15`) dengan arsitektur moderasi AI-2 komentar, pelaporan komentar `reports.comment_id`, *takedown* prodi, dan isolasi blokir timbal balik.
- **Fitur Chat Direct Message Kolaborasi:** Ditunda pada rilis v1.0.0 (sebelumnya diarahkan ke kontak eksternal), **resmi dipromosikan ke Ruang Lingkup v2.0.0** (`FR-16`, `FR-17`) dengan **Model Hybrid** (bebas untuk teman + maks. 1 *Permintaan Pesan Kolaborasi* bagi non-teman).
- **Video Hosting Berdurasi Panjang:** Tetap **Out-of-Scope** pada v2.0.0; fokus media linimasa tetap pada foto kegiatan/hasil karya + teks caption informatif (tautan video eksternal dapat disematkan di portofolio).
- **Integrasi Otomatis Payment Gateway:** Tetap **Out-of-Scope**; verifikasi portofolio SKPI murni validasi dokumen akademik.

### Tambahan Ruang Lingkup v2.0.0 (Social Engagement, Kolaborasi DM, & Utilitas Akademik):
9. **Apresiasi Postingan (`Likes` — FR-13):** Operasi idempoten berbasis relasi unik `(post_id, user_id)` bebas *race condition* dengan *rate limit* 60 aksi/menit, hitungan per penonton yang disaring `exclude_hidden`, dan isolasi *Anti-Leak 404*. Terbuka untuk Mahasiswa maupun Staf (Kaprodi/Admin) pada feed publik.
10. **Diskusi Komentar & Moderasi Relasional (FR-14, FR-15):** Thread maks. 1 tingkat balasan se-postingan (`parent_comment_id` via FK komposit & trigger DB), sortir `terbaru`/`terlama` *(tanpa like komentar atau sortir Terpopuler)*, prescreening wajib via AI-2 sebelum tayang publik (`menunggu_review` hanya terlihat penulis & staf), pelaporan komentar + *Post-Report Shielding*, tombstone anonim (`user_id` & `status` disembunyikan), serta kewenangan moderasi berdasarkan **prodi penulis komentar** (ter-normalisasi; fallback ke Admin bila prodi kosong/tanpa Kaprodi; tampilan *read-only* bagi Kaprodi pemilik postingan).
11. **Direct Message (DM) Kolaborasi Model Hybrid (FR-16, FR-17):** Chat 1-on-1 khusus antar Mahasiswa via WebSocket dengan REST fallback (dan polling 30 detik di klien saat aktif). Teman (`diterima`) bebas chat; non-teman hanya dapat mengirim maks. 1 pesan pembuka ke antrean *Permintaan Kolaborasi* (maks. 5 permintaan/24 jam) dengan idempotensi `client_message_id` dan pointer `last_read_message_id`. Penolakan bersifat **senyap** (tampak `permintaan` / `request_waiting` bagi pengirim disertai **cooldown 24 jam** sebelum boleh mencoba lagi). Pemblokiran mengubah room secara dinamis menjadi *read-only* netral (`"unavailable"`, tanpa membocorkan arah blokir). Kaprodi/Admin hanya mengaudit **cuplikan snapshot pesan terlapor** (+ maks. 2 pesan sekitar) berdasarkan **prodi pengirim terlapor**, sedangkan korban lintas prodi mendapat status `"diteruskan_ke_prodi_terlapor"`.
12. **Bookmark Profil Privat (FR-18):** Penyimpanan profil kandidat kolaborator secara privat (tanpa notifikasi ke target) dengan catatan singkat pribadi (maks. 160 karakter) dan filter *Anti-Leak* `exclude_hidden`.
13. **Export PDF Transkrip SKPI Resmi (FR-19):** Unduhan transkrip SKPI resmi format PDF (`fpdf2` + font Unicode TTF) yang hanya memuat item berstatus `terverifikasi` sesuai bobot resmi (`skpi=1`, `sertifikat=1`, `artikel_ilmiah=2`, `proyek=0`), mencatat kode verifikasi di tabel `skpi_transcripts` (dengan endpoint lookup verifikasi), header `Cache-Control: no-store`, dan dibatasi ketat (*RBAC 403* bagi pihak tidak berhak; `404` bila saling blokir) hanya untuk Pemilik, Kaprodi se-jurusan, dan Admin.

---

## 3. Kebutuhan Fungsional (Functional Requirements)

| Kode | Kebutuhan Fungsional | Aktor | User Story |
| :--- | :--- | :--- | :--- |
| **FR-01** | Autentikasi multi-role (Mahasiswa, Moderator/Kaprodi, Admin). | Semua Pengguna | US-01, US-12 |
| **FR-02** | Pengelolaan profil, bio, dan tag keahlian & minat. | Mahasiswa | US-02, US-06 |
| **FR-03** | Unggah portofolio dengan kategori Proyek, SKPI, Sertifikat, & Artikel Ilmiah. | Mahasiswa | US-03, US-15 |
| **FR-04** | Tinjauan & validasi berkas portofolio/SKPI oleh Kaprodi dan Admin. | Moderator, Admin | US-15 |
| **FR-05** | Publikasi postingan feed berfokus pada kombinasi Foto + Teks. | Mahasiswa | US-04 |
| **FR-06** | Kirim, terima, dan batalkan permintaan pertemanan mahasiswa. | Mahasiswa | US-13 |
| **FR-07** | Fitur blokir dan buka blokir profil pengguna secara mandiri, pengelolaan daftar akun diblokir (dengan paginasi), serta isolasi visibilitas postingan, pencarian, dan rekomendasi secara timbal balik. | Mahasiswa | US-14 |
| **FR-08** | Pelaporan postingan melanggar oleh mahasiswa. | Mahasiswa | US-11 |
| **FR-09** | Tinjauan konten postingan dan antrean laporan oleh Moderator & Admin. | Moderator, Admin | US-10, US-16 |
| **FR-10** | Fitur hapus/takedown postingan pelanggar oleh Moderator & Admin. | Moderator, Admin | US-17 |
| **FR-11** | Rekomendasi kolaborator tim cerdas dengan algoritma TF-IDF & Cosine Similarity. | Mahasiswa | US-07, US-08 |
| **FR-12** | Tampilan Home Dashboard terpadu yang memadukan seluruh aktivitas linimasa, jaringan, dan verifikasi. | Semua Pengguna | US-18 |
| **FR-13** | Apresiasi (*Likes*) postingan idempoten bebas *race condition* dengan isolasi pemblokiran dan *rate limit*. | Mahasiswa, Moderator, Admin | US-19 |
| **FR-14** | Komentar dan balasan 1 level pada postingan tayang dengan prescreening wajib AI-2 sebelum tampil publik. | Mahasiswa, Moderator, Admin | US-20 |
| **FR-15** | Pelaporan komentar (*Post-Report Shielding*) serta antrean moderasi dan *soft-delete takedown* komentar oleh Staf. | Mahasiswa (Lapor), Moderator/Admin (Takedown) | US-21 |
| **FR-16** | Direct Message (DM) 1-on-1 Model Hybrid (bebas untuk teman; maks. 1 *Permintaan Pesan Kolaborasi* untuk non-teman) via WebSocket + REST fallback, serta mode *read-only* netral saat terblokir. | Mahasiswa | US-22 |
| **FR-17** | Pelaporan pesan DM dari ruang obrolan dan audit cuplikan pesan terlapor menjaga privasi (*privacy-preserving snippet*) oleh Staf. | Mahasiswa (Lapor), Moderator/Admin (Audit) | US-23 |
| **FR-18** | Bookmark Profil secara privat beserta catatan pribadi kandidat kolaborasi dan penyaringan *Anti-Leak*. | Mahasiswa, Moderator | US-24 |
| **FR-19** | Pratinjau dan unduhan Export PDF Transkrip SKPI Resmi khusus capaian `terverifikasi` dengan kontrol akses ketat (Pemilik, Kaprodi se-prodi, Admin). | Mahasiswa (Milik Sendiri), Moderator (Se-Prodi), Admin | US-25 |

---

## 4. Kebutuhan Non-Fungsional (Non-Functional Requirements)

- **Keamanan (Security & Access Control):** Role-Based Access Control (RBAC) ketat antara Mahasiswa, Moderator prodi, dan Admin. Password di-hash menggunakan `bcrypt`.
- **Integritas Moderasi:** Tindakan takedown/hapus postingan wajib mencatat siapa moderator yang menghapus (`deleted_by`), waktu penghapusan (`deleted_at`), dan alasan pelanggaran (`alasan_hapus`).
- **Explainability Rekomendasi:** Skor kecocokan kolaborator ditampilkan dalam bentuk persentase (e.g. 88% Match) beserta highlight skill yang beririsan.
- **Kinerja Basis Data:** Pencarian feed dan dashboard aktivitas teragregasi < 1 detik dengan pemanfaatan indeks basis data yang tepat.
