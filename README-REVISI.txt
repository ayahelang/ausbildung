# Revisi Redemittel + Latihan Pengucapan – 26 Des 2026

## File yang berubah / baru
- index.html          (nav + halaman Ucap + modal)
- js/app.js           (fix redemittel + engine pengucapan)
- css/style.css       (style redemittel + pronounce UI)
- data/pronunciation-challenges.json  (BARU – challenge A1–B2)

## Cara deploy
1. Extract zip
2. Copy SEMUA isi ke root repo ausbildung (timpa index.html, js/app.js, css/style.css)
3. Pastikan folder data/pronunciation-challenges.json ikut ter-copy
4. Commit & push main → tunggu GitHub Pages

Struktur setelah extract:
revisi-pron/
├── README-REVISI.txt
├── index.html
├── js/app.js
├── css/style.css
└── data/pronunciation-challenges.json

## 1) Bug "objek, objek, objek" di Redemittel Sprechen
Penyebab: di data (sprechen-a1 … b2.json) redemittel = array objek {de, id},
tapi kode lama melakukan `${r}` → jadi "[object Object]".
Perbaikan: render `r.de` + tip `r.id` jika ada. Berlaku A1–B2.
Mock exam tidak terdampak (struktur soal berbeda, tidak pakai redemittel list).

## 2) Fitur Latihan Pengucapan
- Recognition: Web Speech API (de-DE) — Chrome/Edge terbaik
- Bandingkan kata demi kata (normalize umlaut ß, dll)
- Laporan % benar + daftar kata yang masih salah
- Progress bar + hitung mundur + waveform sinyal suara
- Bisa coba lagi
- Penyimpanan: HANYA lokal (memory + localStorage skor). TIDAK perlu Google Drive.
- Audio tidak diupload ke server

### Di mana fiturnya muncul
- Menu bawah **🎤 Ucap** → challenge per level A1–B2
- Di setiap Redemittel Sprechen → tombol **🎤 Latih** per frasa

### Batasan realistis
- Akurasi recognition untuk aksen non-native Jerman tidak 100% sempurna
- Butuh koneksi internet (model recognition browser)
- Safari/Firefox dukungan de-DE lebih terbatas
