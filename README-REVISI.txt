# Revisi Progress Bar Akurat – 26 Des 2026

## File yang diubah
- js/app.js
- css/style.css

## Cara deploy
1. Extract zip ini
2. Copy folder `js/` dan `css/` ke root repo ausbildung (timpa file yang sama)
3. Commit & push ke GitHub (branch main)
4. Tunggu GitHub Pages refresh (biasanya 1–2 menit)

## Perubahan
1. Unlock kode TIDAK lagi membuat completed=true → centang hijau & progress 100% hanya jika skor post-test ≥90%
2. openLevel: locked/unlocked mempertimbangkan unlockedByCode, tapi done/✓ hanya dari completed (skor)
3. Card Mock A1–B2 & Sprechen A1–B2 sekarang punya progress bar:
   - 0% jika belum dikerjakan
   - skor aktual (warna oranye) jika sudah coba tapi <90%
   - 100% + border hijau + badge Lulus hanya jika ≥90%

Struktur setelah extract:
revisi-progress/
├── README-REVISI.txt  (file ini)
├── js/
│   └── app.js
└── css/
    └── style.css
