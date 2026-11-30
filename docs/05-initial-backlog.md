# 05 — Product Backlog

**Proyek:** CampusFolio  
**Standar Format:** *"Sebagai [pengguna], saya ingin [tindakan], sehingga [manfaat]."*  
**Prioritas:** MoSCoW (*Must Have, Should Have, Could Have, Won't Have*)  
**Versi:** v1.1 (Diperbarui dengan Penambahan Fitur & Revisi Klien)  

---

## Tabel Backlog Utama (US-01 s.d. US-18)

| ID | User Story | Prioritas | PIC Utama | Acceptance Criteria Singkat | Status QA (v1.0.0 Release) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **US-01** | Sebagai mahasiswa, saya ingin login ke akun saya agar data dan portofolio saya dapat dikaitkan dengan identitas saya. | **Must** | Hacker | Pengguna dapat masuk dengan email kampus dan kata sandi terenkripsi. | `[x]` **VERIFIED (100% Passed)** |
| **US-02** | Sebagai mahasiswa, saya ingin membuat dan mengedit profil (nama, jurusan, bio, skill, minat) agar orang lain mengetahui keahlian saya. | **Must** | Hacker / Hipster | Form edit profil dapat menyimpan teks bio, jurusan, pemilihan tag skill, dan minat. | `[x]` **VERIFIED (100% Passed)** |
| **US-03** | Sebagai mahasiswa, saya ingin menambahkan item portofolio proyek karya agar karya saya dapat dinilai orang lain. | **Must** | Hacker | Pengguna dapat menambahkan karya baru, mengunggah/menautkan gambar cover, dan menyematkan tag keahlian. | `[x]` **VERIFIED (100% Passed)** |
| **US-04** | Sebagai mahasiswa, saya ingin membuat postingan linimasa yang memuat foto dan teks agar dapat berbagi progres karya atau mencari rekan tim. | **Must** | Hacker | Form posting menyediakan opsi unggah gambar/foto, teks caption, tag skill yang dicari, dan jenis postingan. | `[x]` **VERIFIED (100% Passed)** |
| **US-05** | Sebagai mahasiswa, saya ingin mencari mahasiswa lain berdasarkan skill atau minat agar menemukan rekan kolaborasi yang sesuai. | **Must** | Hustler / Hacker | Kolom pencarian mendukung filter kata kunci, tag keahlian, dan jurusan dengan hasil yang relevan. | `[x]` **VERIFIED (100% Passed)** |
| **US-06** | Sebagai mahasiswa, saya ingin melihat halaman detail profil dan portofolio mahasiswa lain agar dapat mengevaluasi kecocokan kerja sama. | **Must** | Hipster | Tampilan profil publik menampilkan identitas, badge keahlian, riwayat karya, dan tombol aksi interaksi. | `[x]` **VERIFIED (100% Passed)** |
| **US-07** | Sebagai mahasiswa, saya ingin melihat rekomendasi teman dengan skill/minat yang saling melengkapi agar proses pencarian lebih cepat. | **Should** | Hustler / Hacker | Modul AI menampilkan kartu rekomendasi dilengkapi persentase kecocokan dan penjelasan alasan. | `[x]` **VERIFIED (100% Passed)** |
| **US-08** | Sebagai mahasiswa, saya ingin menulis kebutuhan proyek pada postingan dan mendapat rekomendasi kandidat tim yang relevan secara otomatis. | **Should** | Hustler / Hacker | Algoritma mencocokkan teks deskripsi proyek dengan basis data profil pengguna lain via TF-IDF matcher. | `[x]` **VERIFIED (100% Passed)** |
| **US-09** | Sebagai sistem, saya ingin konten postingan diklasifikasikan secara awal oleh sistem AI agar proses moderasi lebih efisien. | **Should** | Hustler / Hacker | Setiap postingan dipindai AI dan diberi label status (`aman`, `perlu_review`, `berpotensi_melanggar`). | `[x]` **VERIFIED (100% Passed)** |
| **US-10** | Sebagai admin / moderator, saya ingin meninjau antrean postingan yang ditandai agar keputusan moderasi akhir tetap di tangan manusia. | **Should** | Hacker | Halaman khusus menampilkan antrean review dengan tombol Setujui, Tolak, atau Minta Revisi. | `[x]` **VERIFIED (100% Passed)** |
| **US-11** | Sebagai mahasiswa, saya ingin melaporkan postingan yang melanggar aturan kampus agar lingkungan kampus tetap sehat dan aman. | **Should** | Hipster | Tersedia modal/tombol aksi 'Laporkan Postingan' dengan pilihan kategori pelanggaran (spam, ujaran kebencian, dll). | `[x]` **VERIFIED (100% Passed)** |
| **US-12** | Sebagai mahasiswa, saya ingin keluar dari akun (logout) agar sesi perangkat saya dapat diamankan. | **Should** | Hacker / Hipster | Tombol logout menghapus token autentikasi lokal dan mengarahkan kembali ke halaman login. | `[x]` **VERIFIED (100% Passed)** |
| **US-13** | Sebagai mahasiswa, saya ingin mengirim dan menerima permintaan pertemanan agar dapat memperluas jaringan koneksi sesama mahasiswa. | **Must** | Hacker / Hipster | Pengguna dapat mengirim pertemanan (Friend Request), menerima, menolak, dan melihat daftar teman. | `[x]` **VERIFIED (100% Passed)** |
| **US-14** | Sebagai mahasiswa, saya ingin memblokir dan membuka blokir profil pengguna lain agar dapat mengelola privasi dan relasi interaksi secara mandiri. | **Should** | Hacker | Tersedia tombol 'Blokir Pengguna' di profil, banner/aksi 'Buka Blokir' pada akun terblokir, tab dan modal 'Daftar Blokir' dengan dukungan pembukaan idempoten, preservasi cooldown 24 jam penolakan, serta pemulihan visibilitas konten pasca-buka blokir. | `[x]` **VERIFIED (100% Passed)** |
| **US-15** | Sebagai mahasiswa, saya ingin mengunggah dokumen capaian SKPI, sertifikat, dan artikel ilmiah agar dapat diverifikasi oleh Kaprodi / Admin. | **Must** | Hacker / Hustler | Form upload mendukung kategori SKPI/Sertifikat/Artikel Ilmiah, no. dokumen, penerbit, tanggal, dan berkas PDF bukti pendukung. | `[x]` **VERIFIED (100% Passed)** |
| **US-16** | Sebagai Kaprodi (Moderator), saya ingin meninjau pengajuan upload portofolio SKPI mahasiswa di prodi saya agar dapat divalidasi keabsahannya. | **Must** | Hacker | Panel verifikasi menampilkan berkas bukti dan tombol persetujuan (Terverifikasi) atau penolakan dengan catatan revisi. | `[x]` **VERIFIED (100% Passed)** |
| **US-17** | Sebagai Moderator (Kaprodi) dan Admin, saya ingin dapat menghapus/takedown postingan yang melanggar larangan agar konten terlarang segera dibersihkan. | **Must** | Hacker | Moderator & Admin memiliki tombol aksi 'Hapus Postingan' yang mewajibkan pengisian alasan hapus dan melakukan soft-delete. | `[x]` **VERIFIED (100% Passed)** |
| **US-18** | Sebagai pengguna, saya ingin seluruh ringkasan aktivitas (feed, pertemanan, capaian, dan antrean review) terintegrasi di Dashboard/Home agar mudah dipantau. | **Must** | Hipster / Hacker | Halaman Dashboard Home memadukan feed utama, friend requests, rekomendasi AI, dan alert ringkasan moderasi bagi Kaprodi/Admin. | `[x]` **VERIFIED (100% Passed)** |

---

## Backlog Pengembangan Rilis v2.0.0 (Social Interaction, Collaboration DM, & Academic Utilities)

| ID | User Story | Prioritas | PIC Utama | Acceptance Criteria Singkat | Status (v2.0.0) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **US-19** | Sebagai mahasiswa atau staf, saya ingin memberikan apresiasi (*like*) secara persisten pada postingan yang relevan agar dukungan akademis tercatat akurat. | **Must** | Hacker / Hipster | Aksi like/unlike idempoten via `UNIQUE (post_id, user_id)`, *rate limit* 60/menit, hitungan & daftar liker disaring `exclude_hidden`, dan `404` bila diblokir. | `[ ]` **Planned (Fase 2 Contract Ready)** |
| **US-20** | Sebagai mahasiswa atau staf, saya ingin menulis komentar dan membalas diskusi pada postingan secara aman agar kolaborasi dan pembinaan prodi berjalan langsung di linimasa. | **Must** | Hacker / Hipster | Mendukung balasan 1 level (`(post_id, parent_comment_id)` + trigger kedalaman), sortir `terbaru`/`terlama` (tanpa like komentar), badge `"Kaprodi <prodi>"`/`"Admin"`, AI-2 prescreening (`menunggu_review` tersembunyi dari publik), tombstone anonim, serta isolasi blokir `exclude_hidden`. | `[ ]` **Planned (Fase 2 Contract Ready)** |
| **US-21** | Sebagai mahasiswa atau staf, saya ingin melaporkan komentar pelanggar dan mengelola antrean moderasi komentar agar diskusi kampus tetap sehat. | **Must** | Hacker | Pelaporan komentar memicu *Post-Report Shielding*; yurisdiksi moderasi mengikuti prodi penulis komentar ter-normalisasi (fallback Admin jika kosong; read-only bagi Kaprodi pemilik postingan beda prodi); *soft-delete takedown* tanpa melanggar constraint bila akun staf dihapus. | `[ ]` **Planned (Fase 2 Contract Ready)** |
| **US-22** | Sebagai mahasiswa, saya ingin mengirim pesan kolaborasi langsung (DM) dalam model hybrid agar ajakan kerja sama tim berjalan cepat tanpa membuka celah spam. | **Must** | Hacker / Hipster | Bebas chat 2 arah bagi teman (`diterima`); non-teman dibatasi maks. 1 pesan pembuka (`client_message_id` idempoten, `last_read_message_id`, keyset pagination); penolakan senyap tampak menunggu + cooldown 24 jam; lampiran terotorisasi & tanpa kebocoran `ai_match_percent`; room *read-only* `"unavailable"` netral bila terblokir; WebSocket + polling fallback. | `[ ]` **Planned (Fase 2 Contract Ready)** |
| **US-23** | Sebagai mahasiswa atau staf, saya ingin melaporkan pesan DM bermasalah dan meninjau bukti laporan tanpa mengintip privasi inbox lain agar keamanan komunikasi terjaga. | **Should** | Hacker | Aksi *long-press* pesan / menu *"Laporkan Percakapan"* (validasi peserta anti-IDOR `404`, pemberitahuan ikut terbaginya pesan tetangga); laporan menyimpan *content snapshot*; Kaprodi prodi pengirim terlapor / Admin hanya melihat cuplikan terlapor (+ maks. 2 pesan sekitar), korban lintas prodi melihat status `"diteruskan_ke_prodi_terlapor"`. | `[ ]` **Planned (Fase 2 Contract Ready)** |
| **US-24** | Sebagai mahasiswa, saya ingin menyimpan (*bookmark*) profil kandidat kolaborator beserta catatan pribadi secara privat agar mudah ditindaklanjuti saat membentuk tim. | **Should** | Hipster / Hacker | Tombol bookmark di kartu Jelajah & Profil Publik, tab khusus `Profil Tersimpan` di halaman Jelajah, bersifat 100% privat tanpa notifikasi ke target, catatan maks. 160 karakter, dan tersaring otomatis `exclude_hidden` saat terblokir. | `[ ]` **Planned (Fase 2 Contract Ready)** |
| **US-25** | Sebagai mahasiswa atau staf berwenang, saya ingin melihat pratinjau dan mengunduh Transkrip SKPI Resmi dalam format PDF agar rekap capaian terverifikasi siap digunakan secara administratif. | **Should** | Hacker / Hipster | Tersedia modal/sheet pratinjau PDF di Portofolio (`expo-file-system` + `expo-sharing` di Mobile) & akses Kaprodi di Staff Hub (`terverifikasi` saja sesuai bobot `skpi=1`, `sertifikat=1`, `artikel_ilmiah=2`, `proyek=0`), tombol nonaktif bila 0 dokumen, kode verifikasi tersimpan di `skpi_transcripts` (konsisten preview ↔ PDF ↔ lookup verifikasi), font TTF non-ASCII, `Cache-Control: no-store`, & RBAC `403` (`404` bila diblokir). | `[ ]` **Planned (Fase 2 Contract Ready)** |

---

## Matriks Pemetaan Role

| Fitur / Backlog | Mahasiswa | Moderator (Kaprodi) | Admin (Kemahasiswaan) |
| :--- | :---: | :---: | :---: |
| Buat Postingan Foto + Teks (US-04) | V | V | V |
| Pertemanan & Jaringan (US-13) | V | - | - |
| Blokir Profil (US-14) | V | - | - |
| Upload Portofolio SKPI & Artikel Ilmiah (US-15) | V | - | - |
| Tinjau Upload Portofolio / SKPI (US-16) | - | V (Khusus Prodi) | V (Seluruh Prodi) |
| Tinjau Konten & Terima Laporan (US-10, US-11) | - | V (Khusus Prodi) | V (Seluruh Prodi) |
| Hapus / Takedown Postingan (US-17) | - | V | V |
| Dashboard Home Sentral (US-18) | V (Versi Mhs) | V (Versi Moderator) | V (Versi Admin) |
| **Apresiasi / Likes Postingan (US-19)** | V | V *(Feed Terbuka)* | V *(Feed Terbuka)* |
| **Komentar & Reply 1 Level (US-20)** | V | V *(Pembinaan Prodi)* | V |
| **Moderasi & Takedown Komentar (US-21)** | - *(Hapus milik sendiri)* | V *(Khusus Prodi)* | V *(Lintas Prodi)* |
| **Direct Message Hybrid (US-22)** | V | - | - |
| **Audit Laporan Pesan DM (US-23)** | - *(Hanya Lapor)* | V *(Khusus Prodi — Snippet)* | V *(Lintas Prodi — Snippet)* |
| **Bookmark Profil Privat (US-24)** | V | V *(Opsional)* | V *(Opsional)* |
| **Export PDF Transkrip SKPI (US-25)** | V *(Milik Sendiri)* | V *(Mahasiswa Se-Prodi)* | V *(Seluruh Prodi)* |

---

## Fitur Tetap Out-of-Scope (Pasca-v2.0.0)

| Fitur / Modul | Deskripsi Kebutuhan | Prioritas | Alasan Penundaan & Justifikasi Teknis |
| :--- | :--- | :---: | :--- |
| **Video Hosting Berdurasi Panjang** | Unggah & streaming berkas video langsung ke server kampus. | **Won't (v2.0)** | Menghemat kapasitas penyimpanan/bandwidth serta menghindari kebutuhan pipeline moderasi video otomatis; tautan video eksternal tetap dapat disematkan di portofolio. |
| **Integrasi Payment Gateway** | Transaksi berbayar / monetisasi di dalam platform. | **Won't (v2.0)** | Ruang lingkup proyek murni berfokus pada portofolio akademik, validasi SKPI, dan kolaborasi mahasiswa. |
