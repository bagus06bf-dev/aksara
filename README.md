# Aksara — Perpustakaan pribadi

Aplikasi mandiri untuk menyimpan proyek novel, naskah, story bible, karakter, visual, outline, catatan, dan riwayat revisi. Tampilan terang dan gelap dipertahankan dari prototipe Aksara.

## Status

- Kode siap dibangun untuk Cloudflare Workers + D1 + R2.
- Login Google memakai OAuth/OpenID Connect, PKCE, verifikasi tanda tangan token, sesi HttpOnly, dan daftar email yang diizinkan.
- Semua akses naskah dan file memerlukan sesi yang valid. Header identitas ChatGPT tidak dipercaya.
- Login Google belum dapat digunakan sampai pemilik mengatur OAuth dan variabel runtime.
- Impor Google Drive/Docs dan API AI tersedia setelah pengaturan layanan pada bagian versi 0.3.
- Belum dideploy ke akun Cloudflare pemilik; kode tidak berisi naskah atau kredensial.

## Deploy melalui Cloudflare Dashboard

1. Workers & Pages → Create application → Import a repository → pilih repositori privat `aksara`.
2. Pilih branch `main` dan nama Worker **`aksara`**, sama dengan `wrangler.jsonc`.
3. **Build command:** `npm run build`
4. **Deploy command:** `npm run deploy`
5. **Root directory:** biarkan root repositori (kosong atau `/` sesuai formulir).
6. Gunakan Node.js 22.13+ atau 24; `NODE_VERSION=24` dapat ditambahkan pada pengaturan build jika diperlukan.
7. Mulai deployment. Wrangler akan mencoba membuat/menghubungkan `aksara-db` (D1) dan `aksara-files` (R2) melalui automatic resource provisioning.
8. Script deployment mencari ID database hasil provisioning, lalu menerapkan migrasi. Jangan mengganti deploy command dengan `npx wrangler deploy` saja karena migrasi juga diperlukan.
9. Jika R2 belum diaktifkan pada akun, aktifkan dahulu di dashboard. Cloudflare mungkin meminta metode pembayaran sesuai ketentuan R2. Jangan mengaktifkan paket berbayar tanpa memeriksa ketentuannya.
10. Jika izin token build tidak mencakup provisioning D1/R2, sesuaikan izin dari pengaturan build Cloudflare atau buat sumber daya tersebut melalui dashboard. Kirim pesan galat build untuk diagnosis; jangan masukkan token ke repositori.

App shell dapat dibuka setelah deployment, tetapi API tetap menolak akses tanpa login. Jika migrasi gagal, perbaiki sebelum memasukkan data asli. Script provisioning memakai database bernama `aksara-db`; gunakan nama berbeda untuk instalasi lain agar tidak berbagi database tanpa sengaja.

## Menyiapkan login Google

Setelah memperoleh alamat Worker produksi:

1. Buat proyek Google Cloud untuk Aksara. Atur Google Auth Platform / OAuth consent screen untuk aplikasi web pribadi, dengan scope dasar `openid`, `email`, `profile`. Jika aplikasi masih dalam mode Testing, daftarkan akunmu sebagai test user.
2. Buat OAuth Client ID bertipe **Web application**.
3. Authorized JavaScript origin: origin alamat Worker (tanpa path).
4. Authorized redirect URI: **`https://ALAMAT-WORKER/auth/google/callback`**, ganti dengan alamat sebenarnya.
5. Di Cloudflare → Worker `aksara` → Settings → Variables and Secrets, atur **runtime** berikut, lalu terapkan melalui deployment sesuai dashboard:

| Nama | Jenis | Isi |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Variable atau Secret | Client ID dari Google |
| `GOOGLE_CLIENT_SECRET` | Secret | Client secret dari Google |
| `SESSION_SECRET` | Secret | Nilai acak minimal 32 karakter; buat dengan password manager atau `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ALLOWED_EMAILS` | Secret | Alamat Google yang boleh masuk, dipisahkan koma jika lebih dari satu |
| `APP_URL` | Variable | Origin HTTPS Worker produksi, misalnya alamat `workers.dev` yang sebenarnya |

Jangan memasukkan nilai asli ke GitHub, chat, README, atau screenshot. Tidak ada nilai email atau secret bawaan. Login gagal tertutup jika konfigurasinya belum lengkap.

Login Google tidak otomatis memberi izin Drive. Pengguna memberikan izin tambahan saat memilih berkas melalui tombol Impor Drive.

## Penggunaan

Masuk menggunakan akun Google yang diizinkan. Tambah proyek novel, kemudian pilih Naskah & bab, Story Bible, Karakter, Outline & timeline, Catatan, atau File & galeri.

- Editor teks biasa dengan impor TXT/MD; simpan perubahan menggunakan tombol Simpan.
- Setiap penyimpanan membuat versi; versi lama dapat dijadikan draf baru.
- Perubahan dari tab lama ditolak jika revisinya tidak cocok.
- Unggah PNG, JPG, WebP, PDF, EPUB, DOCX, TXT, dan MD; maks. 20 MiB per file.
- Visual dapat ditautkan ke profil karakter.
- PDF, EPUB, dan DOCX disimpan sebagai arsip asli untuk diunduh, belum memiliki pembaca tertanam atau konversi otomatis.
- Ekspor cadangan ZIP per proyek berisi teks, versi, metadata, dan semua file asli (payload file maksimal 100 MiB). Belum ada pemulihan ZIP otomatis atau backup terjadwal.
- Data dari prototipe Sites/ChatGPT tidak dipindahkan otomatis. Ekspor dahulu jika prototipe sudah berisi data.

## Pengembangan

Node.js 22.13+ diperlukan. Tidak ada kredensial produksi untuk pengembangan.

```bash
npm ci
npm run check
npm test
npm run build
```

Untuk pengembangan Cloudflare lokal, buat `.dev.vars` dari daftar `.env.example` (file contoh bukan loader otomatis), lalu:

```bash
npm run db:local
npm run dev
```

Cookie login menggunakan Secure dan origin produksi HTTPS. Login Google penuh tidak disimulasikan di localhost HTTP. Tes memakai identitas sintetis dan token RSA sintetis. Jangan melemahkan autentikasi produksi untuk preview.

Deployment CLI manual:

```bash
npx wrangler login
npm run build
npm run deploy
```

## Validasi

- TypeScript check.
- Vite production build.
- Wrangler dry-run bundle dengan binding DB/BUCKET/ASSETS.
- 19 pemeriksaan handler API menggunakan SQLite adapter dan R2 in-memory: isolasi pemilik, persistensi, versi, konflik, unggah/unduh, validasi input.
- 18 pemeriksaan autentikasi sintetis: header palsu ditolak, konfigurasi wajib, state, PKCE, tanda tangan JWT, audience, nonce, kedaluwarsa, allowlist, sesi, logout.
- ZIP export diperiksa dengan pembaca ZIP independen.

Tes ini belum membuktikan login Google langsung atau deployment pada akun Cloudflare pemilik.

## Struktur

- `src/library.tsx`, `src/style.css`: antarmuka.
- `src/worker.ts`: routing dan otorisasi sesi.
- `src/auth.ts`: login Google dan sesi.
- `src/api.ts`: data perpustakaan dan file.
- `migrations/`: perubahan schema D1; jangan mengubah migrasi setelah diterapkan.
- `scripts/deploy.mjs`: deployment dan penerapan migrasi.

Dokumentasi resmi:
- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/
- https://developers.google.com/identity/protocols/oauth2/web-server

## Versi 0.3: Profil, impor Google Drive, dan rekan menulis AI

Buka nama/profil di kanan atas untuk mengubah nama tampilan, nama pena, bio, dan pedoman menulis. Nama pena menjadi penulis default proyek baru. Email login tidak dapat diubah melalui profil. Profil disimpan di D1 per pemilik; konflik perubahan dari dua tab ditolak.

### Mengaktifkan impor Google Drive / Docs

1. Gunakan proyek Google Cloud yang sama dengan OAuth client Aksara. Aktifkan **Google Drive API** dan **Google Picker API** melalui APIs & Services → Library.
2. Di OAuth client Web yang sudah ada, tambahkan **Authorized JavaScript origin**: `https://aksara.bagus06-bf.workers.dev` (atau origin APP_URL milikmu). Callback login yang sudah ada tetap dipakai.
3. Pada Google Auth Platform → Data Access, tambahkan scope `https://www.googleapis.com/auth/drive.file` di samping `openid`, `email`, `profile`. Pertahankan akun pemilik sebagai test user selama status Testing.
4. Buat API key untuk pemilih berkas. Batasi **Websites / HTTP referrers** ke `https://aksara.bagus06-bf.workers.dev/*` dan `https://docs.google.com/*`; batasi API ke **Google Picker API** dan **Google Drive API**. Browser key ini bersifat publik, berbeda dari OAuth client secret dan API key AI.
5. Pada **Worker → Settings → Runtime Variables / Variables and Secrets** tambahkan `GOOGLE_PICKER_API_KEY` (key terbatas tadi) dan `GOOGLE_PROJECT_NUMBER` (nomor proyek Google Cloud, bukan project ID). Klik deploy perubahan. Jangan masukkan nilai ke bagian Build atau GitHub.
6. Buka proyek novel → **Impor Drive** → **Pilih berkas di Google Drive**. Izinkan popup dan gunakan akun yang sama dengan login Aksara. Pilih satu berkas, tinjau isinya dan tujuan, lalu simpan salinannya.

Google Docs diekspor menjadi teks biasa; melalui Impor Drive, TXT/MD juga dapat diimpor menjadi bab, bible, karakter, outline, atau catatan (maksimal 10 MB). Dokumen di atas sekitar 500 KB otomatis disimpan sebagai beberapa bagian bernomor agar memenuhi batas baris D1, tanpa memotong isi. Format, gambar dalam dokumen, tabel, dan komentar tidak dipertahankan sebagai struktur/visual. PDF, EPUB, DOCX, PNG, JPG, dan WebP disimpan sebagai arsip asli di File & galeri (maksimal 20 MB). Pemilik file harus mengizinkan pengunduhan. Google Sheets/Slides belum didukung. Impor adalah salinan satu kali, bukan sinkronisasi otomatis atau akses seluruh folder. Satu berkas per proses impor.

Izin `drive.file` membatasi akses ke berkas yang dipilih untuk aplikasi. Token akses Drive hanya ada dalam memori halaman selama dialog impor, tidak disimpan di localStorage/D1/R2. Server memverifikasi akun Google, OAuth audience, dan scope sebelum mengambil file; token kedaluwarsa membutuhkan pemilihan/otorisasi ulang. Kode impor tidak mengubah atau menghapus dokumen Google asli.

Referensi: https://developers.google.com/workspace/drive/picker/guides/web-picker-sample dan https://developers.google.com/workspace/drive/api/reference/rest/v3/files/export

### Mengaktifkan penulisan dengan AI

Tambahkan salah satu atau kedua pasangan berikut di **Worker runtime**, lalu deploy:

| Variabel | Jenis | Isi |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Secret | API key akun Anthropic |
| `CLAUDE_MODEL` | Text | ID model Claude yang tersedia pada akun API |
| `GEMINI_API_KEY` | Secret | API key Gemini untuk server |
| `GEMINI_MODEL` | Text | ID model Gemini yang tersedia pada akun API |
| `OPENAI_API_KEY` | Secret | API key platform OpenAI (platform.openai.com) |
| `OPENAI_MODEL` | Text | ID model OpenAI/ChatGPT yang tersedia pada akun API |

Model sengaja diatur pemilik, tidak dikunci ke nama model yang bisa berubah/deprecated. Jangan gunakan endpoint atau URL model kustom; server menghubungi domain resmi penyedia saja. Tidak ada API key dalam kode browser atau hasil GET profil. Langganan aplikasi chat tidak otomatis menyediakan saldo API; pemakaian mengikuti akun/ketentuan penyedia. Belum ada pemakaian API berbayar yang dijalankan dalam pengujian pengembangan.

Di **Naskah & bab → Tambah bab / Edit**, buka **Rekan menulis AI**. Pilih penyedia, batas token keluaran (1.024–8.192), dan maksimal 8 dokumen referensi dari proyek yang sama. Masukkan arahan, lalu klik **Buat draf dengan AI**. Yang dikirim: nama/premis proyek, pedoman profil, draf saat ini (maks. 40.000 karakter), arahan, dan referensi terpilih. Batas gabungan 90.000 karakter; tidak ada pemotongan konteks diam-diam. Galeri dan dokumen lain tidak otomatis dikirim.

Hasil AI muncul terpisah dan dapat disunting, disalin, ditambahkan, atau mengganti isi draf dengan konfirmasi. Klik **Simpan** editor untuk menyimpan versi baru. Hasil AI bukan canon otomatis. Tutup tab/pindah halaman sebelum menyimpan dapat menghilangkan hasil; aplikasi menampilkan peringatan untuk perubahan yang belum disimpan. Tombol berhenti hanya membatalkan penantian browser; proses pada penyedia mungkin masih berjalan dan dikenakan biaya.

Pembatasan awal: 10 permintaan per jam dan 50 per 24 jam per akun; permintaan yang sudah diteruskan ke penyedia tetap dihitung meski gagal. Batas ini jumlah permintaan, **bukan plafon biaya**. Atur batas penggunaan/anggaran tambahan di akun penyedia. Kuota dicatat atomik di D1. Profil dan input AI tetap di akun pemilik; naskah terpilih diteruskan ke penyedia ketika pengguna menekan tombol AI.

### Deployment pembaruan

Commit ke `main` memicu Cloudflare Builds jika integrasi GitHub otomatis aktif. Tetap gunakan build `npm run build` dan deploy `npm run deploy`. Skrip menerapkan `0003_profile_ai.sql` setelah deployment; tidak menghapus proyek/bab/file lama. `keep_vars: true` mempertahankan variabel runtime yang diatur lewat dashboard. Jangan mengubah SESSION_SECRET untuk pembaruan ini.

Validasi lokal mencakup TypeScript, build Vite, bundling Worker, tes perpustakaan/login lama, serta tes profil, impor Drive, dan dua format API AI dengan respons provider sintetis. Koneksi nyata Google Picker/Drive dan Claude/Gemini perlu diuji setelah kredensial runtime diisi; hasil tes lokal tidak menyatakan integrasi produksi sudah terverifikasi.

### Perbaikan koneksi 0.3.1

Cloudflare workerd tidak mendukung `redirect: "error"` dan menolak permintaan sebelum menghubungi penyedia. Fungsi koneksi sekarang menggunakan `manual`, menolak pengalihan pada API login/AI, dan mengikuti maksimal tiga pengalihan HTTPS untuk unduhan Google hanya ke host Google API/Docs/content yang diizinkan. Header Authorization/Cookie dibuang saat origin berubah. Tidak ada retry otomatis pada permintaan AI agar tidak menggandakan biaya.

`npm test` juga menjalankan regresi dengan Miniflare/workerd, mencakup reproduksi opsi yang ditolak, keberhasilan permintaan keluar, pengalihan unduhan, pembatasan host, penghapusan kredensial lintas origin, dan batas pengalihan. Runtime lokal memakai tanggal kompatibilitas 2026-05-15 yang didukung binary terpasang; tanggal produksi tetap sesuai konfigurasi Worker.


### Impor besar 0.3.2

Batas impor teks Google Drive/Docs dinaikkan menjadi 10 MiB (10 × 1.024 × 1.024 byte), termasuk pratinjau dan penyimpanan. Google juga menerapkan batas pada ekspor dokumen; berkas asli DOCX/PDF tetap diarsipkan maksimal 20 MiB. Editor impor lokal TXT/MD masih memiliki batas 1 MB; gunakan Impor Drive untuk teks besar pada versi ini.

Teks besar dipecah secara lossless pada batas UTF-8 yang valid, mengutamakan akhir baris, dengan maksimal 500.000 byte per bagian. Setiap bagian muncul sebagai dokumen berurutan di kategori terpilih, mempunyai riwayat versi sendiri, dan ikut ekspor cadangan proyek. Batas ini menghindari batas baris D1 2.000.000 byte. Isi tidak dipotong dan tidak otomatis diringkas. Dokumen asli Google tidak diubah.

Satu ID permintaan digunakan selama dialog impor yang sama. Jika jaringan/penyimpanan gagal setelah sebagian bagian tersimpan, tekan Simpan salinan lagi pada dialog tersebut; ID deterministik mencegah duplikasi dan tidak menimpa suntingan pada bagian yang sudah tersimpan. Menutup dialog dan memulai impor baru membuat salinan baru. Pilih hanya bagian referensi yang diperlukan untuk AI; batas konteks AI tetap terpisah dari batas impor.

### ChatGPT (OpenAI) 0.4.0

Penyedia ketiga **ChatGPT (OpenAI)** ditambahkan pada Rekan menulis AI, di samping Claude dan Gemini.

1. Buat API key di https://platform.openai.com/api-keys (langganan ChatGPT Plus tidak otomatis memberi saldo API; isi kredit/billing di platform OpenAI).
2. Di **Worker → Settings → Variables and Secrets** tambahkan `OPENAI_API_KEY` (Secret) dan `OPENAI_MODEL` (Text, ID model yang tersedia pada akun), lalu deploy.
3. Buka profil: status **ChatGPT** berubah menjadi *Siap digunakan*. Pilih **ChatGPT (OpenAI)** pada dropdown Penyedia.

Server memanggil `https://api.openai.com/v1/chat/completions` dengan pesan *system* (pedoman Aksara + profil) dan *user* (konteks proyek), memakai `max_completion_tokens` sesuai batas token keluaran. `finish_reason: length` ditandai sebagai hasil terpotong. Batas konteks 90.000 karakter, kuota 10 permintaan/jam dan 50/hari, tanpa retry otomatis, dan API key tidak pernah dikirim ke browser — sama seperti penyedia lain. Model penalaran (reasoning) memakai sebagian token keluaran untuk berpikir; naikkan batas token bila hasil sering terpotong.

### Google Drive dua arah 0.5.0

Dialog **Google Drive** kini mendukung dua arah: **Impor dari Drive** dan **Kirim & backup ke Drive** (melalui tombol **Kirim ke Drive** di header proyek atau tombol **Drive** saat membaca dokumen).

- **Ekspor dokumen & proyek:** kirim satu dokumen, gabungan satu kategori (misalnya seluruh bab), atau seluruh proyek sebagai **Google Docs** (dikonversi otomatis oleh Google Drive), **Markdown (.md)**, atau **Teks (.txt)** (maks. 10 MB).
- **Unggah file galeri:** kirim file asli dari **File & galeri** (PDF, EPUB, DOCX, gambar) langsung dari penyimpanan server ke Google Drive (maks. 20 MB).
- **Backup ZIP ke Drive:** buat cadangan ZIP proyek lengkap (`project.json`, riwayat versi, dan seluruh file asli galeri maks. 100 MB) lalu unggah langsung ke Google Drive setelah verifikasi akun di server.

Tetap menggunakan scope minimal `https://www.googleapis.com/auth/drive.file` dan akun Google yang sama dengan sesi login Aksara. Token akses Drive hanya disimpan sementara di memori halaman selama dialog terbuka.


