# Ausbildung Deutsch Prep

Kursus bahasa Jerman **bilingual (Jerman + Indonesia)** untuk lulusan SMK Indonesia menuju program **Ausbildung**.

**Domain:** [https://ausbildung.silverhawk.web.id](https://ausbildung.silverhawk.web.id)  
**Target:** Goethe-Zertifikat / telc / ÖSD **B1 & B2**

## Fitur (v3 Full Package)

* **16 sesi** terstruktur A1 → A2 → B1 → B2
* Materi bilingual + dialog + tips
* **TTS pengucapan Jerman**  
  - Klik kata = TTS per kata  
  - Ctrl+klik / double-click / double-tap = TTS seluruh kalimat
* **Pre-test** & **Post-test** per sesi
* Unlock sesi berikutnya hanya jika post-test **≥ 90%**
* **Password unlock** khusus (admin bisa CRUD) jika skor kurang dari 90
* Login multi-user + tracking progress
* **Halaman Profil**: nama lengkap, ganti password, histori skor & pelajaran yang sudah dibaca
* **Panel Admin** — CRUD peserta + CRUD password unlock
* Password admin **hanya** di Google Apps Script Script Properties
* Apps Script auto-buat Spreadsheet + tabel
* Fallback localStorage jika GAS belum di-set
* **Silverhawk Lock (ultimate)** anti-pembajakan
* SEO: robots.txt, sitemap.xml, favicon, OG image
* Responsif, modern, ringan

## Struktur Folder

```
ausbildung/
├── index.html
├── CNAME
├── robots.txt
├── sitemap.xml
├── README.md
├── css/style.css
├── js/config.js          ← isi GAS_URL di sini
├── js/app.js
├── data/
│   ├── curriculum.json
│   ├── lessons-*.json    (16 file materi)
│   └── questions-*.json  (post-test + pre-test)
├── assets/
│   ├── favicon.svg
│   └── og-image.svg
└── apps-script/Code.gs
```

## Deploy Frontend (GitHub Pages)

1. Upload semua file ke repo ayahelang/ausbildung
2. CNAME = ausbildung.silverhawk.web.id
3. Settings → Pages → branch main / root
4. Atur DNS custom domain

## Deploy Backend (Google Apps Script)

1. script.google.com → New project
2. Paste seluruh isi apps-script/Code.gs
3. **Project Settings → Script properties → Add property:**
   - Key: `ADMIN_PASSWORD`
   - Value: (password rahasia kamu)
4. Deploy → New deployment → Web app
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy URL Web App → tempel di js/config.js (`GAS_URL`)
6. Commit & push

Sheet `Ausbildung_Deutsch_Prep_DB` dibuat otomatis.

## Level Bahasa untuk Ausbildung

* **B1** = syarat umum visa Ausbildung (§16a AufenthG)
* **B2** sering diminta / lebih kompetitif (terutama perawatan, banyak perusahaan & Berufsschule)

Kurikulum mengacu pada CEFR + deskripsi Goethe-Institut.

## TTS

Menggunakan Web Speech API (voice de-DE). Bekerja di Chrome, Edge, Safari modern. Pastikan perangkat tidak dalam mode silent.

## Silverhawk Lock

Mode **ultimate** aktif (lihat https://silverhawk.web.id/lock/).

---

Powered by [Silverhawk Network](https://silverhawk.web.id)
