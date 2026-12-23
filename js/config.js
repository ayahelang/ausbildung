/* Ausbildung Deutsch Prep – Config
 * Revisi DB 22 Des 2026: getSS lebih pintar + dbStatus. Setelah update Code.gs, WAJIB New Deployment lalu update GAS_URL di sini.
   GAS_URL diganti setelah deploy Apps Script.
   Password admin TIDAK disimpan di sini – hanya di Script Properties.
*/
const CONFIG = {
  GAS_URL: "https://script.google.com/macros/s/AKfycbweP9SdQxw_2NezmSJn_sCTKeg1DLd7VFbytqOvltk900px7XMOPhl4t33K4S_QJEdVUw/exec",
  USE_LOCAL_FALLBACK: true,
  SITE_NAME: "Ausbildung Deutsch Prep",
  SITE_URL: "https://ausbildung.silverhawk.web.id",
  SHARE_TEXT: "Halo! Aku lagi latihan bahasa Jerman buat Ausbildung di *Ausbildung Deutsch Prep*\nYuk ikut belajar juga!\n👉 https://ausbildung.silverhawk.web.id",
  PASS_SCORE: 90,          // minimal 90% untuk unlock sesi berikutnya
  TTS_LANG: "de-DE",
  TTS_RATE: 0.92,
  TTS_PITCH: 1.0,
  TTS_VOLUME: 1.0   // 0–1, Web Speech API max = 1 (tidak bisa di atas 100% OS)
};
