# Spesifikasi Desain UI/UX (Google Stitch) — CampusFolio

Dokumen ini mencatat seluruh aset desain, tautan screen, design token, dan pemetaan User Story dari integrasi **Google Stitch Project** untuk CampusFolio (Team 3), yang telah dimutakhirkan berdasarkan revisi fitur klien.

---

## 1. Identitas Proyek Stitch

| Properti | Nilai |
| :--- | :--- |
| **Project Title** | Campus Portfolio Social App |
| **Project ID** | `10744711964413240245` |
| **Design Style** | *Academic Modernist* (Minimalis, modern, kolaboratif akademis) |
| **Viewport Utama** | Mobile Tab Frame (390 x 844 pt / 780 x 1688 px asset render) & Responsif Web Next.js |

---

## 2. Design Tokens & Color Palette

Sistem warna dan tipografi telah diintegrasikan langsung ke dalam `src/web/tailwind.config.ts`:

### A. Palet Warna (Color System)
- **Primary (Identity)**: `#2A14B4` (Main Brand Deep Indigo) & `#4338CA` (Container Indigo)
- **Secondary (Teal)**: `#006A61` & `#86F2E4` (Container Teal)
- **AI Match Accent (Emerald)**: `#10B981` (Menandai persentase kecocokan rekomendasi TF-IDF & badge terverifikasi)
- **Recruitment Alert (Coral)**: `#F43F5E` (Menandai status urgensi pencarian anggota tim)
- **Moderation Warning / Takedown**: `#DC2626` / `#FEE2E2` (Aksen laporan & hapus postingan)
- **Canvas / Background**: `#FAF8FF` (Surface Tinted Canvas), `#F8FAFC` (Card Background)
- **Card / Elevation**: `#FFFFFF` (Solid White Surface)
- **Border Subtle**: `#E2E8F0`

### B. Tipografi
- **Headings & Display**: `Plus Jakarta Sans` (Font weight: 600, 700, 800)
- **Body & Content**: `Plus Jakarta Sans` (Font weight: 400, 500)
- **Labels, Badges, & Metadata**: `Inter` (Font weight: 500, 600)

---

## 3. Katalog Screen & Pemetaan Fitur Baru (Revisi Klien)

Semua aset screenshot resolusi tinggi dan source code HTML/CSS tersimpan di `ui/stitch/`.

### Screen 1: Beranda & Home Dashboard Terpadu (US-04, US-10, US-11, US-13, US-17, US-18)
- **File Screenshot**: `ui/stitch/screenshots/01_feed_proyek.png`
- **File Code**: `ui/stitch/html/01_feed_proyek.html`
- **Pembaruan Fitur Terintegrasi**:
  1. **All-in-One Home Hub:** Menyatukan seluruh aktivitas kampus ke satu linimasa (feed postingan, filter teman, rekrutmen tim, dan notifikasi).
  2. **Fokus Postingan Foto + Teks:** Form postingan cepat mendukung pengunggahan foto/gambar hasil karya atau dokumentasi lomba + teks penjelasan terstruktur.
  3. **Widget Pertemanan (Friend Requests):** Menampilkan permohonan pertemanan baru dengan tombol instan *Terima* / *Tolak*.
  4. **Pelaporan & Hapus Postingan:**
     - Tombol *Laporkan Postingan* (icon flag) bagi mahasiswa untuk menandai konten pelanggar norma.
     - Tombol *Hapus / Takedown Postingan* khusus untuk role **Moderator (Kaprodi)** dan **Admin** dengan input alasan pelanggaran dan audit trail.
  5. **Alert Antrean Review Kaprodi/Admin:** Menampilkan banner pengingat jika ada postingan atau upload SKPI yang menunggu verifikasi di prodi terkait.

---

### Screen 2: Koleksi Portofolio, SKPI, & Artikel Ilmiah (US-03, US-15, US-16)
- **File Screenshot**: `ui/stitch/screenshots/02_koleksi_portofolio.png`
- **File Code**: `ui/stitch/html/02_koleksi_portofolio.html`
- **Pembaruan Fitur Terintegrasi**:
  1. **Kategori Capaian Formal:** Tab filter membedakan antara:
     - *Proyek Aplikasi / Desain*
     - *Capaian SKPI (Surat Keterangan Pendamping Ijazah)*
     - *Sertifikat Pelatihan & Sertifikasi Kompetensi*
     - *Artikel Ilmiah (Publikasi Jurnal / Konferensi)*
  2. **Kelengkapan Dokumen Bukti:** Menampilkan nomor sertifikat/DOI artikel, institusi penerbit, dan tautan berkas dokumen bukti PDF.
  3. **Status Verifikasi Kaprodi:**
     - Badge hijau `Terverifikasi`: Sudah divalidasi oleh Kaprodi dan siap diakui sebagai poin SKPI resmi.
     - Badge kuning `Menunggu Review`: Berkas sedang dalam antrean tinjauan Kaprodi.
     - Badge merah `Perlu Revisi`: Memerlukan perbaikan berkas sesuai catatan validator.
  4. **Tombol Tinjauan Portofolio:** Tampilan khusus bagi Kaprodi untuk memeriksa berkas dan melakukan persetujuan (Approve) atau penolakan dengan catatan perbaikan.

---

### Screen 3: Profil Mahasiswa, Pertemanan, & Blokir Pengguna (US-02, US-06, US-13, US-14)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/c8ff4cb8186844c3beb115e66152b611`
- **File Screenshot**: `ui/stitch/screenshots/03_profil_mahasiswa_skills.png`
- **File Code**: `ui/stitch/html/03_profil_mahasiswa_skills.html`
- **Pembaruan Fitur Terintegrasi**:
  1. **Tombol Tambah Pertemanan (Friendship Action):**
     - Status: `Tambah Teman`, `Permintaan Terkirim`, atau `Berteman`.
  2. **Fitur Blokir Profil (Block User):**
     - Opsi menu titik tiga / tombol blokir di profil untuk memblokir akun yang mengganggu demi kenyamanan privasi.
     - Pengguna yang diblokir otomatis disembunyikan dari linimasa dan profil mengembalikan respon 404 (anti-leak).
     - Jika viewer memblokir target, profil menampilkan banner informatif dengan opsi buka blokir.
  3. **Proteksi Privasi NIM & Email:**
     - Data sensitif hanya tampak bagi pemilik profil, Kaprodi satu jurusan, atau Admin kampus.
  4. **Tab Rekapitulasi SKPI & Portofolio:** Menampilkan placeholder empty-state modular yang terhubung ke M07.

---

### Screen 4: Jelajah & Rekomendasi Kolaborator AI (US-05, US-07, US-08)
- **File Screenshot**: `ui/stitch/screenshots/04_jelajah_rekomendasi_ai.png`
- **File Code**: `ui/stitch/html/04_jelajah_rekomendasi_ai.html`
- **Pembaruan Fitur Terintegrasi**:
  1. **Kecocokan Berbasis TF-IDF:** Mencocokkan kebutuhan proyek pada postingan dengan keahlian mahasiswa di basis data profil.
  2. **Persentase Match & Alasan Transparan:** e.g. `92% Match - Skill Flutter & Figma sesuai dengan kebutuhan proyek Lomba Gemastik`.
  3. **Aksi Kolaborasi:** Tombol cepat kirim permintaan pertemanan dan ajakan kolaborasi tim.

---

### Screen 5: Edit Profil Mahasiswa & Kelola Tag Keahlian (US-02)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/6302c3ac7054472a9eaf78a90c47e87a`
- **Pembaruan Fitur Terintegrasi**:
  1. **Pengaturan Identitas Mandiri:** Form pengubahan nama, angkatan, bio (maks 1000 karakter), dan tautan kontak portofolio eksternal.
  2. **Proteksi RBAC Jurusan:** Input jurusan dinonaktifkan bagi role `moderator` dan `admin` untuk menjamin kepatuhan batas moderasi prodi.
  3. **Manajemen Tag Keahlian & Minat Aksesibel:** Combobox pencarian real-time dengan debouncing, chip level kemahiran (*pemula*, *menengah*, *mahir*), dan kuota maksimal 20 tag kompetensi.

---

### Screen 6: Laporkan Postingan & Feedback Pelaporan (US-11)
- **Project Stitch**: `Campus Portfolio Social App` (`10744711964413240245`)
- **Pembaruan Fitur & Desain Terintegrasi**:
  1. **Callout Privasi Faktual:** Menjelaskan secara akurat bahwa identitas pelapor tidak ditampilkan kepada pemilik postingan, namun dapat dilihat oleh Moderator (Kaprodi) dan Admin kampus untuk verifikasi dan audit akademik.
  2. **6 Kartu Kategori Radio Interaktif:** *Konten Tidak Pantas*, *Spam*, *Pelecehan / Ujaran Kebencian*, *Misinformasi*, *Plagiarisme*, dan *Pelanggaran Etika Lainnya* dengan panduan konteks pedoman kampus.
  3. **Kolom Alasan Bebas Friksi (*Low-Friction*):** Opsional untuk 5 kategori utama (default label kategori), dan wajib hanya jika memilih *Pelanggaran Etika Lainnya*.
  4. **Post-Report Shielding (Opsi A Reversibel):** Kartu postingan yang telah dilaporkan pengguna disembunyikan secara persisten berbasis server (`reported_by_me: true`) dengan placeholder kartu tertutup dan tombol tindakan *"Buka tampilan"*.

---

### Screen 7: Unified Staff Governance Hub — Panel Moderasi & Verifikasi SKPI Staf (US-11, US-16, US-17, US-18)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/ed199fa2ee2f4ed49d537fc8c0f43568`
- **File Screenshot**: `ui/stitch/screenshots/07_staff_governance_hub.png`
- **File Code**: `ui/stitch/html/07_staff_governance_hub.html`
- **Pembaruan Fitur & Desain Terintegrasi**:
  1. **Header Metrik Interaktif (Clickable Metric Cards):** 3 kartu metrik ringkasan (*Antrean AI & Triage*, *Laporan Sivitas*, *Verifikasi SKPI Mahasiswa*) yang langsung mengarahkan dan memfilter antrean tab secara reaktif.
  2. **Deep-Link Tab Routing (`?tab=`):** Dukungan penuh untuk parameter URL query `?tab=queue|reports|portfolio`, menjaga state tab saat halaman di-refresh atau dibagikan antar staf.
  3. **Tab Laporan Sivitas Berkonteks Penuh:** Menampilkan preview utuh postingan yang dilaporkan (identitas penulis, teks isi, foto lampiran, alasan kategori laporan, catatan pelapor) dengan modal aksi *Tinjau & Takedown* langsung terhubung ke service takedown terpusat.
  4. **Tab Verifikasi SKPI Staf (Split-Screen & In-App Viewer):**
     - Sub-tab *Antrean Verifikasi* vs *Riwayat Putusan*.
     - In-App Document Viewer aman (PDF iframe & gambar) tanpa pop-up blocker browser.
     - Privacy-Preserving Duplicate Check: banner peringatan orisinalitas dokumen yang menyamarkan data sensitif mahasiswa prodi lain bagi Kaprodi dan terbuka penuh bagi Admin.
     - Aksi keputusan terpadu: *Verifikasi* (Emerald-700), *Tolak dengan Catatan* (Red-700), dan *Koreksi Putusan / Revoke* dengan pencatatan audit log otomatis ke tabel `portfolio_review_logs`.

---

## 3B. Katalog Screen Rilis v2.0.0 (Generated Terpisah via StitchMCP — `assets/7ebc8416af6f48ebba845b5838b441a6`)

Seluruh screen v2.0.0 dibuat sebagai aset baru terpisah pada proyek Stitch `10744711964413240245` menggunakan *Design System* aktif **Academic Modernist** (`assets/7ebc8416af6f48ebba845b5838b441a6`) agar screen v1.0.0 Capstone tetap utuh.

### Screen 8 (`DESKTOP`): Detail Postingan, Likes, & Diskusi Komentar (US-19, US-20, US-21)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/18351705bd4847f7a3e1cd6a537aa856`
- **File Screenshot**: `ui/stitch/screenshots/10_detail_post_komentar_desktop.png`
- **File Code**: `ui/stitch/html/10_detail_post_komentar_desktop.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Footer postingan dengan counter **Likes** idempoten (`24 Suka`), daftar ringkas liker (*exclude_hidden*), jumlah komentar, dan CTA langsung **"Ajak Kolaborasi via Pesan"**.
  2. Thread komentar maksimal **1 tingkat balasan**, badge peran resmi Staf (**`Kaprodi Teknik Informatika`** / **`Admin`**) untuk komentar pembinaan, dan peringatan prescreening AI-2 di composer. *(Catatan sinkronisasi kontrak v2: komponen like pada komentar dan opsi sortir "Terpopuler" di mockup Stitch **tidak diimplementasikan** — sortir komentar menggunakan `Terbaru` / `Terlama`).*
  3. Visualisasi lengkap 4 state produk: komentar normal + reply, komentar penulis berstatus **`Menunggu Tinjauan AI / Moderator`**, komentar terlipat pasca-laporan (**`Buka tampilan`**), dan *tombstone* netral komentar di-takedown (`user_id` & `status` disembunyikan) dengan reply yang tetap terjaga.

### Screen 9 (`MOBILE`): Detail Postingan & Thread Komentar Mobile (US-19, US-20, US-21)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/d5182f18c29943daa7e109070b758189`
- **File Screenshot**: `ui/stitch/screenshots/11_detail_post_komentar_mobile.png`
- **File Code**: `ui/stitch/html/11_detail_post_komentar_mobile.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Viewport mobile 390px dengan kartu ringkas postingan, aksi Suka/Komentar/Pesan/Laporkan, serta konektor vertikal 1-level untuk balasan.
  2. *Sticky bottom composer* dengan banner indikator **"Membalas [Nama] ×"** dan tombol kirim.

### Screen 10 (`DESKTOP`): Pusat Pesan & Ruang Kolaborasi Hybrid (US-22, US-23)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/963f5015de964f20bf071be913526f53`
- **File Screenshot**: `ui/stitch/screenshots/12_pesan_kolaborasi_desktop.png`
- **File Code**: `ui/stitch/html/12_pesan_kolaborasi_desktop.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Split-view 2 kolom (`/messages`) dengan tab filter **`Semua`**, **`Belum Dibaca`**, dan **`Permintaan`**.
  2. Header room chat memuat badge konteks kolaborasi proyek/postingan *(tanpa menampilkan `ai_match_percent` ke penerima agar skor ranking pencarian pengirim tidak bocor)*, tombol **`Lihat Profil`**, **`Laporkan Percakapan`**, dan **`Blokir Pengguna`**.
  3. Aturan **Hybrid**: catatan pembatasan 1 pesan pembuka untuk non-teman hingga diterima penerima. *(Catatan slicing Fase 4: ubah salinan statis di mockup agar tidak menyiratkan admin/AI mengintip DM secara bebas — staf hanya mengaudit cuplikan pesan yang dilaporkan; ganti afordansi hover bendera di desktop dengan tombol aksi/menu pesan yang ramah sentuh di mobile).*

### Screen 11 (`MOBILE`): Daftar Pesan & Permintaan Kolaborasi Mobile (US-22)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/8fa298d89f0247488f7a78da3e7e0313`
- **File Screenshot**: `ui/stitch/screenshots/13_inbox_pesan_mobile.png`
- **File Code**: `ui/stitch/html/13_inbox_pesan_mobile.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Callout khusus **`Permintaan Pesan Kolaborasi`** terpisah dari daftar chat aktif teman.
  2. Baris status netral **`Percakapan tidak tersedia`** (`"unavailable"`) untuk relasi yang diblokir (*Anti-Leak*). *(Catatan slicing Fase 4: DM dibatasi khusus `mahasiswa` sesuai Matriks Role v2.0.0; lencana unread di tab `Pesan` hanya real-time saat app aktif dan diperbarui saat foreground + fallback polling 30 detik).*

### Screen 12 (`MOBILE`): Ruang Percakapan Kolaborasi Mobile (US-22, US-23)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/828379755c1b4ec6abef3495c07ecd97` *(disempurnakan dari `94a7131aadc24e389a96619f6c8c9d87`)*
- **File Screenshot**: `ui/stitch/screenshots/14_room_chat_mobile.png`
- **File Code**: `ui/stitch/html/14_room_chat_mobile.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Banner keputusan **`Permintaan Kolaborasi Terbuka`** (**`Tolak`** / **`Terima & Balas`**) untuk non-teman, serta banner netral *read-only* yang **hanya tampil saat `is_read_only == true`**.
  2. *(Catatan audit UI mobile Fase 4: **hapus** caption permanen *"Percakapan otomatis menjadi read-only bila salah satu pihak memblokir"* pada obrolan aktif; gunakan **tekan-lama (*long-press*) pada bubble pesan** untuk `"Laporkan Pesan"` dan ganti opsi header menjadi **`"Laporkan Percakapan"`** bersama `Lihat Profil` & `Blokir Pengguna` di dalam ActionSheet titik tiga).*

### Screen 13 (`DESKTOP`): Staff Governance Hub v2 — Antrean Komentar & Audit DM (US-21, US-23)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/6124e0fbe1a444129992e1e78f4356e2`
- **File Screenshot**: `ui/stitch/screenshots/15_staff_governance_v2_desktop.png`
- **File Code**: `ui/stitch/html/15_staff_governance_v2_desktop.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. 4 kartu metrik KPI interaktif: *Antrean Postingan AI*, *Antrean Komentar AI*, *Laporan Interaksi & DM*, dan *Verifikasi SKPI Mahasiswa*.
  2. Kartu moderasi komentar menyertakan kutipan postingan induk, skor & alasan AI-2 (*leetspeak/verbal abuse*), serta aksi **`Setujui Komentar`**, **`Minta Revisi`**, dan **`Takedown Komentar`**.
  3. Kartu **Audit Laporan DM** menampilkan banner privasi (*hanya cuplikan pesan terlapor + konteks maksimal 2 pesan, bukan inbox penuh*) beserta tombol tindakan.

### Screen 14 (`DESKTOP`): Pratinjau Export PDF Transkrip SKPI Resmi & Profil Tersimpan (US-24, US-25)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/1d40a08b7e504f1986936f717700d7cf` *(disempurnakan dari `38c4f60a320047aab83d032a1590a80d`)*
- **File Screenshot**: `ui/stitch/screenshots/16_skpi_pdf_bookmark_desktop.png`
- **File Code**: `ui/stitch/html/16_skpi_pdf_bookmark_desktop.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Modal **Pratinjau Transkrip SKPI Resmi (PDF)** yang hanya menampilkan capaian `terverifikasi` (SKPI 1 pt, Sertifikat 1 pt, Artikel Ilmiah 2 pt), kode verifikasi `CF-SKPI-...`, identitas resmi (`NIM`, `Jurusan`), dan tombol **`Unduh Dokumen PDF Resmi`**.
  2. Latar halaman memperlihatkan katalog **Profil Tersimpan (`Bookmark Privat`)** beserta catatan kandidat kolaborasi. *(Catatan teknis: seluruh isi tabel, tanda tangan elektronik, dan tombol unduh modal tersedia lengkap pada file `.html`; terpotong di `.png` semata karena kontainer preview modal menggunakan `fixed inset-0`).*

### Screen 15 (`MOBILE`): Konsep Gabungan Awal Bookmark & SKPI *(Digantikan oleh Screen 16 & Screen 18)*
- **Stitch Screen ID**: `projects/10744711964413240245/screens/04d976469f6842308b329aea419d805b`
- **File Screenshot**: `ui/stitch/screenshots/17_skpi_pdf_bookmark_mobile.png`
- **File Code**: `ui/stitch/html/17_skpi_pdf_bookmark_mobile.html`
- **Catatan Pemisahan Navigasi:** Menggabungkan Bookmark & SKPI di satu layar bersifat referensi awal. Pada implementasi Fase 4, **Profil Tersimpan (Bookmark)** dipisah ke tab di **Jelajah**, sedangkan **Export PDF SKPI** disajikan sebagai *bottom sheet* di tab **Portofolio** (`Screen 18`).

### Screen 16 (`DESKTOP`): Jelajah Rekomendasi, Bookmark Profil Privat, & Modal Ajak Kolaborasi DM (US-22, US-24)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/68c6fd4c1b924a5bb2737c07ceb33522`
- **File Screenshot**: `ui/stitch/screenshots/18_jelajah_bookmark_collab_modal_desktop.png`
- **File Code**: `ui/stitch/html/18_jelajah_bookmark_collab_modal_desktop.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Memisahkan menu **Profil Tersimpan (Bookmark)** ke tab ke-4 halaman **`Jelajah`** (`Mahasiswa | Postingan | Portofolio | Profil Tersimpan`) dengan tombol toggle `Bookmark` & chip catatan pribadi pada kartu kandidat.
  2. Modal **Ajak Kolaborasi via Pesan** menggantikan `CollaborationModal` salin teks v1: pilihan konteks proyek opsional, *textarea* pesan pembuka dapat diedit (maks. 500 karakter) dengan *quick pills*, info aturan **Hybrid Anti-Spam**, serta opsi langsung simpan bookmark + catatan pribadi.
  3. *(Catatan audit privasi Fase 4: jangan menampilkan chip `NIM` pada kartu kandidat lain di modal — NIM tetap dibatasi hanya untuk pemilik profil, Kaprodi se-prodi, & Admin. Seluruh modal dan tombol footer lengkap pada `.html`; terpotong di `.png` semata akibat kontainer `fixed inset-0`).*

### Screen 17 (`MOBILE`): Mobile Home Feed v2 (`PostItemCard` v2) & Navigasi 5 Tab (US-19, US-20, US-22)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/00ee6d6599194fa6abd6e0919fa1f191`
- **File Screenshot**: `ui/stitch/screenshots/19_mobile_feed_v2_card.png`
- **File Code**: `ui/stitch/html/19_mobile_feed_v2_card.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Memutakhirkan `PostItemCard` Mobile dengan footer interaksi lengkap: **Suka (`Heart` + count)**, **Komentar (`MessageSquare` + count)**, shortcut **`Pesan`**, dan tombol **`Laporkan`** (`Flag`), disertai banner atas *"4 Poin SKPI Terverifikasi • Transkrip PDF →"* serta state kartu terlapor terlipat (*shielded*).
  2. Menetapkan **Bottom Navigation Bar 5 Tab** (`Beranda`, `Jelajah`, `Pesan` dengan badge unread, `Portofolio`, `Profil`) untuk `AppTabs.tsx`.

### Screen 18 (`MOBILE`): Mobile Pratinjau Transkrip SKPI Resmi (PDF) & State 0 Dokumen (US-25)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/e709c29ba2ad4d14b173cbb006c2e9d7`
- **File Screenshot**: `ui/stitch/screenshots/20_skpi_pdf_preview_mobile.png`
- **File Code**: `ui/stitch/html/20_skpi_pdf_preview_mobile.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Lembar pratinjau dokumen PDF SKPI resmi mobile: banner privasi RBAC, identitas mahasiswa (`Nama`, `NIM`, `Jurusan`), total poin `terverifikasi`, daftar dokumen sah + nama verifikator, kode referensi + QR validasi, serta tombol penuh **`Unduh & Bagikan PDF Resmi`**.
  2. Menyertakan kotak aturan kondisi kosong (*0 capaian terverifikasi*): tombol unduh dinonaktifkan dengan panduan mengajukan portofolio ke Kaprodi.

### Screen 19 (`DESKTOP`): Desktop Chat Edge States — Permintaan, Terblokir (*Read-Only*), & Reconnect/Empty (US-22, US-23)
- **Stitch Screen ID**: `projects/10744711964413240245/screens/396745dd4f544ac4bcfcf0441a8bee93`
- **File Screenshot**: `ui/stitch/screenshots/21_chat_states_desktop.png`
- **File Code**: `ui/stitch/html/21_chat_states_desktop.html`
- **Spesifikasi Interaksi & Edge Case**:
  1. Banner sinkronisasi jaringan di atas daftar pesan saat WebSocket terputus dan fallback REST aktif, tab **`Permintaan`** aktif, baris chat terblokir netral (*`Tidak Aktif`*), dan informasi filter kosong.
  2. Pane kanan menampilkan banner keputusan **`Permintaan Kolaborasi`** (**`Tolak & Arsipkan`** / **`Terima & Balas`**) serta panel **`Mode Baca-Saja (Read-Only)`** dengan composer dinonaktifkan tanpa membocorkan status blokir.

---

## 3C. Peta Navigasi Resmi v2.0.0 & Komponen Standar Reuse Pola v1

1. **Peta Navigasi Lintas Platform:**
   - **Web Desktop Sidebar (`AppShell` ≥ 1024px):** `Beranda`, `Jejaring Teman`, `Jelajah Rekomendasi` *(berisi tab ke-4 `Profil Tersimpan / Bookmark`)*, `Portofolio` *(berisi fitur `Export PDF Transkrip SKPI`)*, `Pesan` *(badge unread)*, menu Staf (`Tinjauan SKPI` — termasuk akses unduh PDF mahasiswa se-prodi — & `Moderasi`), dan `Profil`.
   - **Web Responsive Mobile (`AppShell` < 1024px):** Bottom bar menjadi **4 slot utama + `Lainnya`** (`Beranda`, `Jelajah`, `Pesan`, `Portofolio`, `Lainnya`).
   - **Mobile Native (`AppTabs.tsx`):** **5 bottom tab** (`Beranda`, `Jelajah` + sub-tab `Profil Tersimpan`, `Pesan`, `Portofolio` + tombol `Export PDF SKPI`, `Profil`). Moderasi Staf Mobile (`ModerationQueueScreen.tsx`) memakai tab list v1 dengan kartu mengikuti aturan Screen 13 Desktop.
2. **Dialog & Komponen Standar Mengacu ke Pola v1.0.0 (Tanpa Mockup Stitch Terpisah):**
   - **Edit & Hapus Komentar Mandiri:** Menu titik tiga pada komentar milik sendiri membuka *inline textarea edit* (memicu AI-2 ulang) dan `ConfirmDialog` v1 untuk hapus.
   - **Laporkan Komentar & Laporkan Pesan DM:** Mengadaptasi `ReportPostModal` v1 (Screen 6: `efacf42c` & `dcbee448`) dengan label target dinamis dan cuplikan teks terlapor.
   - **Konfirmasi Peringatan / Takedown Komentar & DM Staf:** Mengadaptasi `TakedownPostModal` v1 dengan input alasan wajib dan pencatatan audit trail.
   - **Modal Daftar Pengguna yang Menyukai (*Likers*):** Daftar ringkas user pola kartu pertemanan v1 dengan penyaringan `exclude_hidden`.

---

## 4. Panduan Eksekusi Implementasi (Frontend Web & Mobile)

1. **Web App (Next.js 14 App Router)**:
   - Slicing komponen modular di `src/web/src/components/` (Home Dashboard, Post Card, Comment Thread & Replies, Messages Split View `/messages`, Collaboration DM Modal v2, Explore Bookmark Tab & Note Popover, Portfolio & SKPI PDF Preview Modal, Staff Governance Hub v2, SkillSelector).
   - Akses kontrol dinamis dan *capability flags* dari backend untuk aksi sosial Staf, mode *read-only* chat terblokir, dan pembatasan RBAC unduhan PDF SKPI.
2. **Mobile App (Expo React Native)**:
   - *Design Reference Mapping:* File `.html` hasil Stitch berfungsi murni sebagai referensi visual; komponen native di `src/mobile` wajib menggunakan komponen React Native & token warna dari `src/mobile/src/theme/colors.ts`.
   - *Kontras WCAG AA:* Jangan gunakan teks putih di atas pill `#F43F5E` (~3,7:1); untuk badge unread atau status rekrutmen, gunakan background gelap **`#BE123C`** (`recruitingCoralText`) dengan teks putih atau tint **`#FFF1F2`** (`recruitingCoralBg`) dengan teks **`#BE123C`** (`>= 4,5:1`).
   - *Ergonomi Layar Kecil & Keyboard:* Seluruh composer komentar dan chat wajib memakai `KeyboardAvoidingView` + `useSafeAreaInsets` dan diuji hingga lebar **`360px`** (label bottom tab 5 slot dibuat ringkas agar tidak terpotong).
   - *PDF & Real-Time Latar Belakang:* Unduhan PDF SKPI menggunakan `expo-file-system` (menyertakan header `Authorization: Bearer`) + `expo-sharing`, sementara pratinjau memakai ringkasan native `Screen 18`. Koneksi WebSocket chat berjalan saat app aktif dengan sinkronisasi cursor saat *reconnect* dan fallback polling **30 detik** (tanpa push notification latar belakang pada v2.0.0).
