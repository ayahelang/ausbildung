# Revisi: Skor Pengucapan ke Database + Bersihkan teks teknis – 26 Des 2026

## File
- index.html
- js/app.js
- css/style.css
- apps-script/Code.gs          ← WAJIB redeploy Web App setelah update
- data/pronunciation-challenges.json
- data/mocks-index.json
- data/sprechen-a1.json … sprechen-b2.json

## Deploy frontend
Copy ke root repo → commit push main.

## Deploy backend (penting agar skor pronounce terbaca lagi besok)
1. script.google.com → buka project
2. Ganti isi Code.gs dengan apps-script/Code.gs dari zip
3. Deploy → New deployment (atau Manage → New version)
4. Pastikan GAS_URL di js/config.js masih mengarah ke deployment aktif

## Perilaku skor pengucapan
- Setiap latihan: skor terbaik disimpan lokal + ke database (type=pronounce)
- ≥90%: ditandai lulus (badge hijau ✅)
- Saat buka lagi challenge / redemittel: badge skor rekor tampil
- Di menu Progress: section "Latihan Pengucapan"
- Di modal: baris "Rekor kamu: xx%"

## Teks teknis
- "GitHub Pages" / "Google Sheet" / "upload ke Sheet" diganti istilah user-facing (database / aplikasi)
