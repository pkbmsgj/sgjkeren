# SGJ-RAPOR — Sistem E-Rapor PKBM Sunan Gunung Jati

Aplikasi E-Rapor Pendidikan Kesetaraan (Paket A, Paket B, Paket C) Kurikulum Nasional dengan cetak 1 laman penuh (A4, F4/Folio, Legal), garis kolom tabel rapor hitam tegas, dan sinkronisasi database GitHub otomatis lintas perangkat.

## Struktur File
- `index.html` — Aplikasi utama SGJ-RAPOR
- `netlify.toml` — Konfigurasi routing & serverless functions Netlify
- `netlify/functions/db.js` — Backend API `/api/db` untuk simpan & baca permanen ke GitHub
- `data/sgj-rapor-db.json` — Database peserta didik, nilai, dan identitas PKBM

## Cara Deploy ke Netlify dari GitHub
1. Pastikan seluruh file berada di repository `pkbmsgj/sgjkeren` branch `main`.
2. Di Netlify: **Add new site -> Import an existing project -> GitHub**.
3. Biarkan **Build command** kosong, dan isi **Publish directory** dengan `.`.
4. Tambahkan Environment Variables di Netlify (**Site configuration -> Environment variables**):
   - `GITHUB_TOKEN`
   - `GITHUB_OWNER` = `pkbmsgj`
   - `GITHUB_REPO` = `sgjkeren`
   - `GITHUB_BRANCH` = `main`
   - `GITHUB_DB_PATH` = `data/sgj-rapor-db.json`
5. Klik **Deploys -> Trigger deploy -> Clear cache and deploy site**.
