# SGJ-RAPOR — PKBM Sunan Gunung Jati Kota Cirebon

Aplikasi web E-Rapor Pendidikan Kesetaraan Kurikulum Nasional (Paket A Fase A/B/C, Paket B Fase D, Paket C Fase E/F) dengan Backend Penyimpanan Permanen **Netlify Functions ↔ GitHub Repository**.

## Struktur File
- `index.html` — Aplikasi Frontend SGJ-RAPOR (Cetak 1 laman A4/F4/Legal Times New Roman, bebas watermark Netlify).
- `netlify.toml` — Konfigurasi publish & routing `/api/db` ke Netlify Function.
- `netlify/functions/db.js` — Backend serverless Node.js untuk membaca & menulis database JSON langsung ke GitHub Repository.
- `data/sgj-rapor-db.json` — Database permanen biodata siswa, nilai, dan identitas PKBM.

## Cara Deploy ke Netlify Terhubung GitHub (100% Permanen)
1. Upload seluruh struktur file di atas ke repository GitHub Anda.
2. Buka **Netlify** → **Add new site** → **Import an existing project** → pilih **GitHub** → pilih repository Anda.
3. Biarkan **Build command** kosong dan isi **Publish directory** dengan `.`, lalu klik **Deploy site**.
4. Masuk ke **Site configuration → Environment variables** di Netlify, tambahkan:
   - `GITHUB_TOKEN` : Personal Access Token GitHub Anda (akses `repo` / `Contents: Read and write`).
   - `GITHUB_OWNER` : Username GitHub Anda.
   - `GITHUB_REPO` : Nama repository GitHub Anda.
   - `GITHUB_BRANCH` : `main`
   - `GITHUB_DB_PATH` : `data/sgj-rapor-db.json`
5. Klik **Deploys → Trigger deploy → Deploy site**. Selesai! Semua data impor Excel, biodata, dan nilai kini tersimpan permanen di GitHub dan tersinkron di semua HP/Laptop.