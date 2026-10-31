# Aksara — Perpustakaan pribadi

Aplikasi mandiri untuk menyimpan proyek novel, naskah, story bible, karakter, visual, outline, catatan, dan riwayat revisi. Tampilan terang dan gelap dipertahankan dari prototipe Aksara.

## Status

- Kode siap dibangun untuk Cloudflare Workers + D1 + R2.
- Login Google memakai OAuth/OpenID Connect, PKCE, verifikasi tanda tangan token, sesi HttpOnly, dan daftar email yang diizinkan.
- Semua akses naskah dan file memerlukan sesi yang valid. Header identitas ChatGPT tidak dipercaya.
- Login Google belum dapat digunakan sampai pemilik mengatur OAuth dan variabel runtime.
- Integrasi Google Drive/Docs dan API AI belum diimplementasikan.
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

Login Google tidak otomatis memberi izin Drive. Dukungan Drive akan ditambahkan terpisah, dengan pemilihan file dan persetujuan akses.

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
