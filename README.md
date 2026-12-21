# Ausbildung Deutsch Prep

Kursus bahasa Jerman **bilingual (Jerman + Indonesia)** untuk lulusan SMK Indonesia menuju program **Ausbildung**.

**Domain:** https://ausbildung.silverhawk.web.id  
**Target:** Goethe-Zertifikat B1 / telc Deutsch B1 / ÖSD B1

## Fitur

- 10 sesi terstruktur A1 → A2 → B1
- Materi bilingual + dialog + tips
- **Pre-test** (review) & **Post-test 25 soal** per sesi
- Unlock sesi berikutnya jika post-test ≥ 70%
- Login multi-user + tracking progress
- **Panel Admin** — CRUD peserta (tambah, edit nama/password, hapus)
- Password admin **hanya** di Google Apps Script Script Properties (bukan di frontend)
- Apps Script auto-buat Spreadsheet + tabel (Users, Progress, Scores, Config)
- Fallback localStorage jika GAS belum di-set
- SEO: robots.txt, sitemap.xml, favicon, OG image
- Responsif, modern, ringan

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
│   ├── lessons-*.json    (10 file materi)
│   └── questions-*.json  (post-test 25 soal + pre-test)
├── assets/
│   ├── favicon.svg
│   └── og-image.svg
└── apps-script/Code.gs
```

## Deploy Frontend (GitHub Pages)

1. Upload semua file ke repo `ayahelang/ausbildung`
2. `CNAME` = `ausbildung.silverhawk.web.id`
3. Settings → Pages → branch `main` / root
4. Atur DNS custom domain

## Deploy Backend (Google Apps Script)

1. [script.google.com](https://script.google.com) → New project
2. Paste seluruh isi `apps-script/Code.gs`
3. **Project Settings → Script properties → Add property:**
   - Key: `ADMIN_PASSWORD`
   - Value: `Bismillaah9999#`
4. Deploy → New deployment → Web app
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy URL Web App → tempel di `js/config.js` (`GAS_URL`)
6. Commit & push

Sheet `Ausbildung_Deutsch_Prep_DB` dibuat otomatis dengan tabel:
- **Users** (name, passHash, salt, created, lastLogin, role)
- **Progress** (name, sessionId, type, score, timestamp)
- **Scores** (name, sessionId, score, type, date)
- **Config** (key, value)

## Panel Admin

1. Di halaman login klik **Login Admin**
2. Masukkan password dari Script Properties
3. Kelola peserta: lihat, tambah, edit nama/password, hapus
4. Lihat skor (jika GAS aktif)

Tanpa GAS, admin tetap jalan di mode localStorage (password lokal sama untuk demo).

## Level Bahasa untuk Ausbildung

- **B1** = syarat umum visa Ausbildung
- **B2** sering diminta untuk keperawatan/perawatan

---

Powered by [Silverhawk Network](https://silverhawk.web.id)
