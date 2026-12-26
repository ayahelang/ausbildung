/**
 * Ausbildung Deutsch Prep – Google Apps Script Backend
 *
 * DEPLOY:
 * 1. script.google.com → New project → paste this file
 * 2. Project Settings → Script properties → Add:
 *      ADMIN_PASSWORD = Bismillaah9999#
 * 3. Deploy → New deployment → Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy Web App URL → paste into js/config.js (GAS_URL)
 *
 * Sheet "Ausbildung_Deutsch_Prep_DB" dibuat otomatis jika belum ada.
 * Tabel: Users, Progress, Scores, Config
 */

const SS_NAME = "Ausbildung_Deutsch_Prep_DB";

/* ========== ENTRY ========== */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;
    let result;

    switch (action) {
      case "register":
        result = registerUser(data.name, data.pass, data.fullName);
        break;
      case "login":
        result = loginUser(data.name, data.pass);
        break;
      case "saveProgress":
        result = saveProgress(data);
        break;
      case "getProgress":
        result = getProgress(data.name);
        break;
      case "adminLogin":
        result = adminLogin(data.password);
        break;
      case "adminListUsers":
        result = adminListUsers(data.adminToken);
        break;
      case "adminCreateUser":
        result = adminCreateUser(data.adminToken, data.name, data.pass, data.fullName);
        break;
      case "adminUpdateUser":
        result = adminUpdateUser(data.adminToken, data.oldName, data.newName, data.newPass);
        break;
      case "adminDeleteUser":
        result = adminDeleteUser(data.adminToken, data.name);
        break;
      case "adminGetScores":
        result = adminGetScores(data.adminToken);
        break;
      case "getMyScores":
        result = getMyScores(data.name);
        break;
      case "hallOfFame":
        result = hallOfFame();
        break;
      case "updateProfile":
        result = updateProfile(data.name, data.fullName, data.newPass);
        break;
      case "adminListUnlockCodes":
        result = adminListUnlockCodes(data.adminToken);
        break;
      case "adminCreateUnlockCode":
        result = adminCreateUnlockCode(data.adminToken, data.code, data.note);
        break;
      case "adminDeleteUnlockCode":
        result = adminDeleteUnlockCode(data.adminToken, data.code);
        break;
      case "useUnlockCode":
        result = useUnlockCode(data.code, data.name);
        break;
      case "dbStatus":
        result = dbStatus(data.adminToken);
        break;
      case "trackVisit":
        result = trackVisit(data.date);
        break;
      case "trackDonateOpen":
        result = trackDonateOpen(data.date);
        break;
      case "adminGetStats":
        result = adminGetStats(data.adminToken);
        break;
      default:
        result = { ok: false, msg: "Unknown action: " + action };
    }

    return json_(result);
  } catch (err) {
    return json_({ ok: false, msg: String(err.message || err) });
  }
}

function doGet() {
  return json_({ ok: true, service: "Ausbildung Deutsch Prep API", version: "2.1" });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ========== SHEET BOOTSTRAP ========== */
function getSS() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty("SPREADSHEET_ID");
  if (savedId) {
    try {
      const ss = SpreadsheetApp.openById(savedId);
      ensureSheets_(ss);
      return ss;
    } catch (e) {
      // Invalid ID, continue to search
      props.deleteProperty("SPREADSHEET_ID");
    }
  }

  // Search all spreadsheets with this name; prefer the one with most users
  const files = DriveApp.getFilesByName(SS_NAME);
  var bestSS = null;
  var bestCount = -1;
  while (files.hasNext()) {
    try {
      const file = files.next();
      const ss = SpreadsheetApp.open(file);
      const sh = ss.getSheetByName("Users");
      var count = 0;
      if (sh && sh.getLastRow() > 1) count = sh.getLastRow() - 1;
      if (count > bestCount) {
        bestCount = count;
        bestSS = ss;
      }
    } catch (err) {
      // Skip files we cannot open
    }
  }

  if (bestSS) {
    ensureSheets_(bestSS);
    props.setProperty("SPREADSHEET_ID", bestSS.getId());
    return bestSS;
  }

  // Create brand new spreadsheet
  const ss = SpreadsheetApp.create(SS_NAME);
  const sh = ss.getActiveSheet();
  sh.setName("Users");
  sh.appendRow(["name", "passHash", "salt", "created", "lastLogin", "role", "fullName"]);
  ensureSheets_(ss);
  props.setProperty("SPREADSHEET_ID", ss.getId());
  return ss;
}

function ensureSheets_(ss) {
  const needed = {
    Users: ["name", "passHash", "salt", "created", "lastLogin", "role", "fullName"],
    Progress: ["name", "sessionId", "type", "score", "timestamp"],
    Scores: ["name", "sessionId", "score", "type", "date"],
    Config: ["key", "value"],
    UnlockCodes: ["code", "note", "created", "usedBy"],
    Stats: ["date", "visits", "donateOpens"]
  };
  const existing = ss.getSheets().map(s => s.getName());
  Object.keys(needed).forEach(name => {
    if (existing.indexOf(name) === -1) {
      const sh = ss.insertSheet(name);
      sh.appendRow(needed[name]);
    } else {
      // Ensure header exists
      const sh = ss.getSheetByName(name);
      if (sh.getLastRow() === 0) sh.appendRow(needed[name]);
    }
  });
}

/* ========== AUTH HELPERS ========== */
function hashPass_(pass, salt) {
  const raw = String(pass) + String(salt);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return digest.map(function (b) {
    return ("0" + (b & 0xff).toString(16)).slice(-2);
  }).join("");
}

function getAdminPassword_() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty("ADMIN_PASSWORD") || "";
}

function makeToken_() {
  return Utilities.getUuid() + "-" + Date.now();
}

// Simple in-memory token store (resets on cold start; good enough for admin sessions)
var _adminTokens = {};

function checkAdminToken_(token) {
  if (!token) return false;
  // Accept token that was issued (stored in Script Properties as fallback list)
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty("ADMIN_TOKENS") || "{}";
  let map = {};
  try { map = JSON.parse(raw); } catch (e) { map = {}; }
  if (map[token] && map[token] > Date.now()) return true;
  return false;
}

function issueAdminToken_() {
  const token = makeToken_();
  const props = PropertiesService.getScriptProperties();
  let map = {};
  try { map = JSON.parse(props.getProperty("ADMIN_TOKENS") || "{}"); } catch (e) { map = {}; }
  // expire in 8 hours
  map[token] = Date.now() + 8 * 60 * 60 * 1000;
  // cleanup old
  Object.keys(map).forEach(function (k) {
    if (map[k] < Date.now()) delete map[k];
  });
  props.setProperty("ADMIN_TOKENS", JSON.stringify(map));
  return token;
}

/* ========== USER AUTH ========== */
function registerUser(name, pass, fullName) {
  name = String(name || "").trim();
  pass = String(pass || "");
  fullName = String(fullName || "").trim() || name;
  if (name.length < 2) return { ok: false, msg: "Nama minimal 2 karakter" };
  if (pass.length < 4) return { ok: false, msg: "Password minimal 4 karakter" };

  const ss = getSS();
  const sheet = ss.getSheetByName("Users");
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === name.toLowerCase()) {
      return { ok: false, msg: "Nama sudah dipakai" };
    }
  }
  const salt = Utilities.getUuid().slice(0, 8);
  const hash = hashPass_(pass, salt);
  sheet.appendRow([name, hash, salt, new Date().toISOString(), "", "user", fullName]);
  return { ok: true, user: { name: name, fullName: fullName } };
}

function loginUser(name, pass) {
  name = String(name || "").trim();
  pass = String(pass || "");
  const ss = getSS();
  const sheet = ss.getSheetByName("Users");
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === name.toLowerCase()) {
      const hash = hashPass_(pass, data[i][2]);
      if (hash === data[i][1]) {
        sheet.getRange(i + 1, 5).setValue(new Date().toISOString());
        return { ok: true, user: { name: data[i][0], fullName: data[i][6] || data[i][0], role: data[i][5] || "user" } };
      }
      return { ok: false, msg: "Password salah" };
    }
  }
  return { ok: false, msg: "Nama tidak ditemukan. Silakan daftar dulu." };
}

/* ========== PROGRESS ========== */
function saveProgress(data) {
  const ss = getSS();
  const progress = ss.getSheetByName("Progress");
  progress.appendRow([
    data.name || "",
    data.sessionId || "",
    data.type || "",
    Number(data.score) || 0,
    new Date().toISOString()
  ]);
  const scores = ss.getSheetByName("Scores");
  scores.appendRow([
    data.name || "",
    data.sessionId || "",
    Number(data.score) || 0,
    data.type || "",
    new Date().toISOString()
  ]);
  return { ok: true };
}

function getProgress(name) {
  const ss = getSS();
  const sheet = ss.getSheetByName("Progress");
  const data = sheet.getDataRange().getValues();
  const progress = {};
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === String(name).toLowerCase()) {
      const sid = data[i][1];
      const type = data[i][2];
      const score = Number(data[i][3]) || 0;
      if (!progress[sid]) progress[sid] = {};
      // untuk skor berulang (pronounce/mock/sprechen), simpan nilai terbaik
      if (type === "pronounce" || type === "mock" || type === "sprechen") {
        if (progress[sid][type] == null || score > progress[sid][type]) {
          progress[sid][type] = score;
        }
        if (type === "pronounce" && score >= 90) progress[sid].pronouncePassed = true;
        if (type === "mock" && score >= 90) progress[sid].mockPassed = true;
        if (type === "sprechen" && score >= 90) progress[sid].sprechenPassed = true;
      } else {
        progress[sid][type] = score;
      }
      // completed HANYA dari post-test ≥90 (bukan unlock code)
      if (type === "posttest" && score >= 90) progress[sid].completed = true;
      if (type === "unlock") progress[sid].unlockedByCode = true;
    }
  }
  return { ok: true, progress: progress };
}

function hallOfFame() {
  const ss = getSS();
  const sheet = ss.getSheetByName("Scores");
  const data = sheet.getDataRange().getValues();
  const map = {};
  for (var i = 1; i < data.length; i++) {
    const n = data[i][0];
    const sc = Number(data[i][2]) || 0;
    if (!map[n] || sc > map[n].score) {
      map[n] = { name: n, score: sc, date: data[i][4] };
    }
  }
  const list = Object.keys(map).map(function (k) { return map[k]; })
    .sort(function (a, b) { return b.score - a.score; })
    .slice(0, 30);
  return { ok: true, hall: list };
}

/* ========== ADMIN ========== */
function adminLogin(password) {
  const adminPass = getAdminPassword_();
  if (!adminPass) {
    return { ok: false, msg: "ADMIN_PASSWORD belum di-set di Script Properties" };
  }
  if (String(password) !== String(adminPass)) {
    return { ok: false, msg: "Password admin salah" };
  }
  const token = issueAdminToken_();
  return { ok: true, adminToken: token };
}

function adminListUsers(token) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  const ss = getSS();
  const sheet = ss.getSheetByName("Users");
  const data = sheet.getDataRange().getValues();
  const users = [];
  for (var i = 1; i < data.length; i++) {
    users.push({
      name: data[i][0],
      created: data[i][3],
      lastLogin: data[i][4],
      role: data[i][5] || "user"
    });
  }
  return { ok: true, users: users };
}

function adminCreateUser(token, name, pass, fullName) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  return registerUser(name, pass, fullName);
}

function adminUpdateUser(token, oldName, newName, newPass) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  oldName = String(oldName || "").trim();
  newName = String(newName || "").trim();
  newPass = newPass ? String(newPass) : "";

  const ss = getSS();
  const sheet = ss.getSheetByName("Users");
  const data = sheet.getDataRange().getValues();
  var row = -1;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === oldName.toLowerCase()) {
      row = i + 1;
      break;
    }
  }
  if (row < 0) return { ok: false, msg: "User tidak ditemukan" };

  // Check new name collision
  if (newName && newName.toLowerCase() !== oldName.toLowerCase()) {
    for (var j = 1; j < data.length; j++) {
      if (String(data[j][0]).toLowerCase() === newName.toLowerCase()) {
        return { ok: false, msg: "Nama baru sudah dipakai" };
      }
    }
    sheet.getRange(row, 1).setValue(newName);
  }

  if (newPass && newPass.length >= 4) {
    const salt = Utilities.getUuid().slice(0, 8);
    const hash = hashPass_(newPass, salt);
    sheet.getRange(row, 2).setValue(hash);
    sheet.getRange(row, 3).setValue(salt);
  }

  return { ok: true, msg: "User diperbarui" };
}

function adminDeleteUser(token, name) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  name = String(name || "").trim();
  const ss = getSS();
  const sheet = ss.getSheetByName("Users");
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === name.toLowerCase()) {
      sheet.deleteRow(i + 1);
      return { ok: true, msg: "User dihapus" };
    }
  }
  return { ok: false, msg: "User tidak ditemukan" };
}

function adminGetScores(token) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  const ss = getSS();
  const sheet = ss.getSheetByName("Scores");
  const data = sheet.getDataRange().getValues();
  const rows = [];
  for (var i = 1; i < data.length; i++) {
    rows.push({
      name: data[i][0],
      sessionId: data[i][1],
      score: data[i][2],
      type: data[i][3],
      date: data[i][4]
    });
  }
  return { ok: true, scores: rows.slice(-200) };
}

/** Histori skor milik siswa sendiri (untuk halaman Profil) */
function getMyScores(name) {
  name = String(name || "").trim();
  if (!name) return { ok: false, msg: "Nama kosong" };
  const ss = getSS();
  const sheet = ss.getSheetByName("Scores");
  if (!sheet) return { ok: true, scores: [] };
  const data = sheet.getDataRange().getValues();
  const rows = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === name.toLowerCase()) {
      rows.push({
        name: data[i][0],
        sessionId: data[i][1],
        score: data[i][2],
        type: data[i][3],
        date: data[i][4]
      });
    }
  }
  return { ok: true, scores: rows.slice(-100) };
}


/* ========== PROFILE ========== */
function updateProfile(name, fullName, newPass) {
  name = String(name || "").trim();
  const ss = getSS();
  const sheet = ss.getSheetByName("Users");
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === name.toLowerCase()) {
      if (fullName) {
        // fullName column may be index 6
        if (data[0].length < 7) {
          // add header if missing
          sheet.getRange(1, 7).setValue("fullName");
        }
        sheet.getRange(i + 1, 7).setValue(String(fullName));
      }
      if (newPass && String(newPass).length >= 4) {
        const salt = data[i][2];
        const hash = hashPass_(newPass, salt);
        sheet.getRange(i + 1, 2).setValue(hash);
      }
      return { ok: true, user: { name: name, fullName: fullName || data[i][6] || name } };
    }
  }
  return { ok: false, msg: "User tidak ditemukan" };
}

function dbStatus(token) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  const ss = getSS();
  const usersSheet = ss.getSheetByName("Users");
  const progressSheet = ss.getSheetByName("Progress");
  const scoresSheet = ss.getSheetByName("Scores");
  return {
    ok: true,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    userCount: usersSheet ? Math.max(0, usersSheet.getLastRow() - 1) : 0,
    progressRows: progressSheet ? Math.max(0, progressSheet.getLastRow() - 1) : 0,
    scoreRows: scoresSheet ? Math.max(0, scoresSheet.getLastRow() - 1) : 0,
    version: "2.1",
    note: "Jika userCount 0 tapi kamu yakin ada data lama, cek Google Drive untuk file 'Ausbildung_Deutsch_Prep_DB' lainnya."
  };
}

/* ========== UNLOCK CODES ========== */
function adminListUnlockCodes(token) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  const ss = getSS();
  const sheet = ss.getSheetByName("UnlockCodes");
  if (!sheet) return { ok: true, codes: [] };
  const data = sheet.getDataRange().getValues();
  const codes = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    codes.push({
      code: String(data[i][0]),
      note: String(data[i][1] || ""),
      created: data[i][2],
      usedBy: String(data[i][3] || "").split(",").filter(Boolean)
    });
  }
  return { ok: true, codes: codes };
}

function adminCreateUnlockCode(token, code, note) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  code = String(code || "").trim();
  if (code.length < 4) return { ok: false, msg: "Kode minimal 4 karakter" };
  const ss = getSS();
  const sheet = ss.getSheetByName("UnlockCodes");
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === code) return { ok: false, msg: "Kode sudah ada" };
  }
  sheet.appendRow([code, note || "", new Date().toISOString(), ""]);
  return { ok: true, msg: "Kode dibuat" };
}

function adminDeleteUnlockCode(token, code) {
  if (!checkAdminToken_(token)) return { ok: false, msg: "Unauthorized" };
  code = String(code || "").trim();
  const ss = getSS();
  const sheet = ss.getSheetByName("UnlockCodes");
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === code) {
      sheet.deleteRow(i + 1);
      return { ok: true, msg: "Kode dihapus" };
    }
  }
  return { ok: false, msg: "Kode tidak ditemukan" };
}

function useUnlockCode(code, name) {
  code = String(code || "").trim();
  name = String(name || "").trim();
  if (!code) return { ok: false, msg: "Kode kosong" };
  const ss = getSS();
  const sheet = ss.getSheetByName("UnlockCodes");
  if (!sheet) return { ok: false, msg: "Kode tidak valid" };
  const data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === code) {
      var used = String(data[i][3] || "");
      if (used.indexOf(name) === -1) {
        used = used ? used + "," + name : name;
        sheet.getRange(i + 1, 4).setValue(used);
      }
      return { ok: true, msg: "Kode diterima" };
    }
  }
  return { ok: false, msg: "Kode tidak valid" };
}


/* ========== VISIT / DONATION STATS ========== */
function trackVisit(dateStr) {
  const ss = getSS();
  const sh = ss.getSheetByName("Stats");
  if (!sh) return { ok: false, msg: "Stats sheet missing" };
  const d = dateStr || Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  const data = sh.getDataRange().getValues();
  // header: date | visits | donateOpens
  if (data.length < 1) {
    sh.appendRow(["date", "visits", "donateOpens"]);
  }
  let found = -1;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === d) { found = i + 1; break; }
  }
  if (found > 0) {
    const cur = Number(sh.getRange(found, 2).getValue()) || 0;
    sh.getRange(found, 2).setValue(cur + 1);
  } else {
    sh.appendRow([d, 1, 0]);
  }
  return { ok: true };
}

function trackDonateOpen(dateStr) {
  const ss = getSS();
  const sh = ss.getSheetByName("Stats");
  if (!sh) return { ok: false, msg: "Stats sheet missing" };
  const d = dateStr || Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  const data = sh.getDataRange().getValues();
  if (data.length < 1) {
    sh.appendRow(["date", "visits", "donateOpens"]);
  }
  let found = -1;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === d) { found = i + 1; break; }
  }
  if (found > 0) {
    const cur = Number(sh.getRange(found, 3).getValue()) || 0;
    sh.getRange(found, 3).setValue(cur + 1);
  } else {
    sh.appendRow([d, 0, 1]);
  }
  return { ok: true };
}

function adminGetStats(adminToken) {
  if (!checkAdminToken_(adminToken)) return { ok: false, msg: "Unauthorized" };
  const ss = getSS();
  const sh = ss.getSheetByName("Stats");
  if (!sh) return { ok: true, today: 0, yesterday: 0, total: 0, donateOpens: 0 };
  const data = sh.getDataRange().getValues();
  const today = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd");
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yesterday = Utilities.formatDate(y, "Asia/Jakarta", "yyyy-MM-dd");
  let t = 0, ys = 0, total = 0, donate = 0;
  for (let i = 1; i < data.length; i++) {
    const d = String(data[i][0]);
    const v = Number(data[i][1]) || 0;
    const don = Number(data[i][2]) || 0;
    total += v;
    donate += don;
    if (d === today) t = v;
    if (d === yesterday) ys = v;
  }
  return { ok: true, today: t, yesterday: ys, total: total, donateOpens: donate };
}
