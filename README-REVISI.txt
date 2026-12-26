REVISI Ausbildung Deutsch Prep
Tanggal: 26 Desember 2026

FILE YANG BERUBAH / DITAMBAHKAN
================================
1. data/pronunciation-challenges.json
   - Kalimat latihan pengucapan diperpanjang (target 16–25 kata).
   - A1 ≈ 16–22 kata (kosakata sederhana)
   - A2 ≈ 15–18 kata
   - B1 ≈ 16–20 kata
   - B2 ≈ 18–25 kata
   - Struktur JSON tetap sama (cid, de, id).

2. apps-script/Code.gs
   - TIDAK DIUBAH.
   - Disertakan salinan lengkap yang valid (652 baris) agar kamu bisa bandingkan
     dengan yang sudah terpasang di Google Apps Script.
   - Pastikan saat paste tidak ada yang terpotong.

TIDAK PERLU DIUBAH
==================
- js/app.js → logika simpan skor ≥90 sudah ada dan berfungsi.
  Skor terbaik otomatis tersimpan ke database + badge ✅ muncul di daftar challenge.
- js/config.js
- index.html

CARA DEPLOY
===========
1. Upload / replace file:
   data/pronunciation-challenges.json

2. Code.gs:
   - Buka Google Apps Script
   - Bandingkan dengan file yang disertakan
   - Jika sama, tidak perlu deploy ulang
   - Jika ada perbedaan, paste full file lalu Deploy → New deployment

3. Hard refresh halaman (Ctrl+F5) setelah upload JSON.

MOTIVASI USER
=============
Saat skor ≥90%, badge hijau ✅ muncul di daftar latihan.
Besok saat buka lagi, skor terbaik tetap terlihat → user lebih semangat
menyelesaikan bagian lain.
