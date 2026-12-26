/**
 * Toko Merona 10rb - Google Apps Script Backend
 * Deploy as Web App: Execute as Me, Who has access: Anyone
 * After deploy, copy the Web App URL into js/config.js (API_URL)
 * Secrets only live in Script Properties (never in frontend or GitHub)
 */

const PROPS = PropertiesService.getScriptProperties();
const SS_KEY = 'SPREADSHEET_ID';
const SECRET_KEY = 'AUTH_SECRET'; // set manually in Script Properties
const DRIVE_FOLDER_KEY = 'DRIVE_FOLDER_ID';

// ============== INIT & SHEET SETUP ==============
function getSpreadsheet() {
  let id = PROPS.getProperty(SS_KEY);
  if (!id) {
    const ss = SpreadsheetApp.create('TokoMerona_10rb_DB_' + new Date().toISOString().slice(0,10));
    id = ss.getId();
    PROPS.setProperty(SS_KEY, id);
    setupSheets(ss);
    // create Drive folder for photos
    const folder = DriveApp.createFolder('TokoMerona_10rb_Photos');
    PROPS.setProperty(DRIVE_FOLDER_KEY, folder.getId());
    // seed default admin (password must be changed via Properties or first login)
    seedDefaultAdmin(ss);
  }
  return SpreadsheetApp.openById(id);
}

function setupSheets(ss) {
  const sheets = {
    Users: [
      'id', 'username', 'name', 'phone', 'password_hash', 'role', 'active', 'created_at', 'updated_at'
    ],
    Products: [
      'id', 'supplier_id', 'name', 'description', 'qty_planned', 'qty_approved', 'qty_sold',
      'price', 'original_price', 'photo_url', 'sale_date', 'status', 'barcode',
      'created_at', 'updated_at', 'cost_price', 'photo_file_id'
    ],
    Sales: [
      'id', 'product_id', 'qty', 'sold_at', 'admin_id', 'note', 'created_at'
    ],
    PreOrders: [
      'id', 'product_id', 'buyer_name', 'buyer_phone', 'qty', 'payment_method',
      'payment_status', 'status', 'created_at', 'updated_at',
      'payment_amount', 'payment_proof_url', 'payment_proof_file_id', 'admin_note'
    ],
    Notifications: [
      'id', 'type', 'target_role', 'message', 'product_id', 'supplier_id', 'read', 'created_at'
    ],
    Config: ['key', 'value'],
    StoreProfile: [
      'id', 'title', 'address', 'maps_url', 'maps_embed', 'area_desc',
      'nearby', 'traffic_note', 'open_hours', 'photo_url', 'photo_file_id',
      'photos_json', 'active', 'updated_at'
    ],
    Settlements: [
      'id', 'supplier_id', 'sale_date', 'total_sold_qty', 'total_remain_qty',
      'amount_due', 'signature_url', 'signature_file_id', 'statement_text',
      'signed_at', 'product_summary_json', 'created_at'
    ]
  };

  Object.keys(sheets).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.appendRow(sheets[name]);
      sh.getRange(1, 1, 1, sheets[name].length).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      // migrate: add missing header columns at the end
      const headers = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
      sheets[name].forEach(col => {
        if (headers.indexOf(col) === -1) {
          const next = sh.getLastColumn() + 1;
          sh.getRange(1, next).setValue(col).setFontWeight('bold');
        }
      });
    }
  });

  const conf = ss.getSheetByName('Config');
  if (conf.getLastRow() < 2) {
    conf.appendRow(['default_price', '10000']);
    conf.appendRow(['supplier_share', '9000']);
    conf.appendRow(['toko_share', '1000']);
    conf.appendRow(['app_name', 'Toko Merona 10rb']);
    conf.appendRow(['qris_url', 'https://raw.githubusercontent.com/ayahelang/tes/main/qris.png']);
    conf.appendRow(['dana', '085156481013']);
    conf.appendRow(['gopay', '085158822803']);
    conf.appendRow(['admin_wa', '085159922358']);
  }
}

/** Role helpers */
function isFullAdmin(user) { return user && user.role === 'admin'; }
function canSell(user) { return user && (user.role === 'admin' || user.role === 'sales'); }

function colIndex(sheet, headerName) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  return headers.indexOf(headerName); // 0-based
}

function seedDefaultAdmin(ss) {
  const sh = ss.getSheetByName('Users');
  if (sh.getLastRow() > 1) return;
  const id = Utilities.getUuid();
  // default password: admin123  (hash with simple SHA-256)
  const hash = hashPassword('admin123');
  sh.appendRow([
    id, 'admin', 'Admin Toko', '', hash, 'admin', 'true',
    new Date().toISOString(), new Date().toISOString()
  ]);
}

function hashPassword(pw) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pw + (PROPS.getProperty(SECRET_KEY) || 'merona10rb'));
  return raw.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
}

// ============== AUTH ==============
function createToken(user) {
  const secret = PROPS.getProperty(SECRET_KEY) || 'merona10rb-default-change-me';
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    exp: Date.now() + 24 * 60 * 60 * 1000 // 24h
  };
  const data = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  const sig = Utilities.computeHmacSha256Signature(data, secret);
  const sigB64 = Utilities.base64EncodeWebSafe(sig);
  return data + '.' + sigB64;
}

function verifyToken(token) {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const secret = PROPS.getProperty(SECRET_KEY) || 'merona10rb-default-change-me';
    const expected = Utilities.computeHmacSha256Signature(parts[0], secret);
    const expectedB64 = Utilities.base64EncodeWebSafe(expected);
    if (expectedB64 !== parts[1]) return null;
    const payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

// ============== HELPERS ==============
/** Normalize any date-like value to YYYY-MM-DD string */
function toDateStr(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    try {
      return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    } catch (e) {
      const y = v.getFullYear();
      const m = ('0' + (v.getMonth() + 1)).slice(-2);
      const d = ('0' + v.getDate()).slice(-2);
      return y + '-' + m + '-' + d;
    }
  }
  const s = String(v).trim();
  // already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // ISO datetime
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  // try parse
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const mo = ('0' + (dt.getMonth() + 1)).slice(-2);
    const da = ('0' + dt.getDate()).slice(-2);
    return y + '-' + mo + '-' + da;
  }
  return s;
}

/** Force phone stored as text so leading zero is preserved in Sheets */
function asPhoneText(v) {
  if (v === null || v === undefined || v === '') return '';
  var s = String(v).replace(/^'/, '').replace(/[^0-9+]/g, '');
  if (!s) return '';
  return "'" + s;
}
function stripPhone(v) {
  return String(v || '').replace(/^'/, '');
}

function sheetToObjects(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0];
  const dateCols = { sale_date: 1, created_at: 0, updated_at: 0, sold_at: 0 };
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      let val = row[i];
      if (h === 'sale_date' || (val && Object.prototype.toString.call(val) === '[object Date]')) {
        // always normalize pure date fields; for timestamps keep ISO if datetime column
        if (h === 'sale_date') val = toDateStr(val);
        else if (Object.prototype.toString.call(val) === '[object Date]') val = val.toISOString();
      }
      obj[h] = val;
    });
    return obj;
  });
}

function findRow(sheet, idCol, idVal) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]) === String(idVal)) return i + 1;
  }
  return -1;
}

function jsonResponse(obj, code) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function cors() {
  // Apps Script web apps handle CORS via doOptions if needed
}

// ============== MAIN ENTRY ==============
function doGet(e) {
  return handleRequest(e, 'GET');
}

function doPost(e) {
  return handleRequest(e, 'POST');
}

function doOptions(e) {
  return ContentService.createTextOutput('')
    .setMimeType(ContentService.MimeType.TEXT);
}

function handleRequest(e, method) {
  try {
    getSpreadsheet(); // ensure DB exists
    const action = (e.parameter && e.parameter.action) || (e.postData && JSON.parse(e.postData.contents || '{}').action) || '';
    let body = {};
    if (e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch (_) {}
    }
    // merge parameter
    Object.keys(e.parameter || {}).forEach(k => body[k] = e.parameter[k]);

    const token = body.token || (e.parameter && e.parameter.token) || '';
    const user = verifyToken(token);

    switch (action) {
      case 'ping':
        return jsonResponse({ ok: true, time: new Date().toISOString() });
      case 'login':
        return handleLogin(body);
      case 'register':
        return handleRegister(body);
      case 'me':
        return handleMe(user);
      case 'products':
        return handleProducts(body, user);
      case 'myproducts':
        return handleMyProducts(user);
      case 'submitproduct':
        return handleSubmitProduct(body, user);
      case 'approveproduct':
        return handleApproveProduct(body, user);
      case 'sale':
        return handleSale(body, user);
      case 'pricedrop':
        return handlePriceDrop(body, user);
      case 'preorder':
        return handlePreOrder(body, user);
      case 'users':
        return handleUsers(body, user);
      case 'cruduser':
        return handleCrudUser(body, user);
      case 'stats':
        return handleStats(body, user);
      case 'upload':
        return handleUpload(body, user);
      case 'notifications':
        return handleNotifications(user);
      case 'listphotos':
        return handleListPhotos(user);
      case 'deletephotos':
        return handleDeletePhotos(body, user);
      case 'updateproduct':
        return handleUpdateProduct(body, user);
      case 'deleteproduct':
        return handleDeleteProduct(body, user);
      case 'mysales':
        return handleMySales(body, user);
      case 'storeprofile':
        return handleStoreProfile(body, user);
      case 'crudstoreprofile':
        return handleCrudStoreProfile(body, user);
      case 'paymentsettings':
        return handlePaymentSettings(body, user);
      case 'setpaymentsettings':
        return handleSetPaymentSettings(body, user);
      case 'preorders':
        return handlePreOrders(body, user);
      case 'approvepreorder':
        return handleApprovePreOrder(body, user);
      case 'requestpasswordreset':
        return handleRequestPasswordReset(body);
      case 'confirmpasswordreset':
        return handleConfirmPasswordReset(body);
      case 'settlementpreview':
        return handleSettlementPreview(body, user);
      case 'submitsettlement':
        return handleSubmitSettlement(body, user);
      case 'listsettlements':
        return handleListSettlements(body, user);
      case 'deletesettlements':
        return handleDeleteSettlements(body, user);
      case 'backupsettlements':
        return handleBackupSettlements(body, user);
      case 'init':
        getSpreadsheet(); // ensure migration
        return jsonResponse({ ok: true, message: 'DB ready', spreadsheetId: PROPS.getProperty(SS_KEY) });
      default:
        return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || String(err) });
  }
}

// ============== HANDLERS ==============
function handleLogin(body) {
  const ss = getSpreadsheet();
  const users = sheetToObjects(ss.getSheetByName('Users'));
  const u = users.find(x => x.username === body.username && x.active !== 'false' && x.active !== false);
  if (!u) return jsonResponse({ ok: false, error: 'Username atau password salah' });
  const hash = hashPassword(body.password || '');
  if (hash !== u.password_hash) return jsonResponse({ ok: false, error: 'Username atau password salah' });
  const token = createToken(u);
  return jsonResponse({
    ok: true,
    token,
    user: { id: u.id, username: u.username, name: u.name, role: u.role, phone: String(u.phone||'').replace(/^'/,'') }
  });
}

function handleRegister(body) {
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Users');
  const users = sheetToObjects(sh);
  if (users.find(x => x.username === body.username)) {
    return jsonResponse({ ok: false, error: 'Username sudah dipakai' });
  }
  if (!body.username || !body.password || !body.name) {
    return jsonResponse({ ok: false, error: 'Lengkapi data' });
  }
  const id = Utilities.getUuid();
  const hash = hashPassword(body.password);
  sh.appendRow([
    id, body.username, body.name, asPhoneText(body.phone), hash, 'supplier', 'true',
    new Date().toISOString(), new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, message: 'Registrasi berhasil. Silakan login.' });
}

function handleMe(user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const users = sheetToObjects(ss.getSheetByName('Users'));
  const u = users.find(x => x.id === user.id);
  if (!u) return jsonResponse({ ok: false, error: 'User not found' });
  return jsonResponse({
    ok: true,
    user: { id: u.id, username: u.username, name: u.name, role: u.role, phone: String(u.phone||'').replace(/^'/,'') }
  });
}

function handleProducts(body, user) {
  const ss = getSpreadsheet();
  let products = sheetToObjects(ss.getSheetByName('Products'));
  const isAdmin = isFullAdmin(user);
  const wantAll = body.all === 'true' || body.all === true;

  const filterDate = body.date ? toDateStr(body.date) : '';

  products = products.filter(p => {
    if (body.supplier_id && p.supplier_id !== body.supplier_id) return false;
    const pDate = toDateStr(p.sale_date);
    if (filterDate && pDate !== filterDate) return false;

    // Full admin requesting all: include pending etc.
    if (isAdmin && wantAll) return true;
    // Sales can see approved for input
    if (canSell(user) && wantAll && (p.status === 'approved' || p.status === 'partial')) return true;

    // Public / catalog: approved or partial (include sold-out so user sees "habis")
    if (p.status !== 'approved' && p.status !== 'partial') return false;
    return true;
  });

  // attach supplier name; NEVER expose cost_price to non-owner
  const users = sheetToObjects(ss.getSheetByName('Users'));
  products = products.map(p => {
    const sup = users.find(u => u.id === p.supplier_id);
    const out = Object.assign({}, p, {
      supplier_name: sup ? sup.name : '',
      remaining: (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0)
    });
    delete out.cost_price; // private to supplier only
    return out;
  });
  return jsonResponse({ ok: true, products });
}

function handleMyProducts(user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let products = sheetToObjects(ss.getSheetByName('Products'));
  products = products.filter(p => p.supplier_id === user.id);
  products = products.map(p => {
    const sold = Number(p.qty_sold) || 0;
    const price = Number(p.price) || 10000;
    // cost may be string from sheet
    const rawCost = p.cost_price;
    const hasCost = rawCost !== '' && rawCost !== null && rawCost !== undefined && !isNaN(Number(rawCost));
    const cost = hasCost ? Number(rawCost) : 0;
    const gross = sold * (price - 1000);
    const net = hasCost ? sold * (price - 1000 - cost) : null;
    return Object.assign({}, p, {
      remaining: (Number(p.qty_approved) || 0) - sold,
      profit: gross,
      net_profit: net,
      cost_price: hasCost ? cost : '',
      has_cost: hasCost
    });
  });
  return jsonResponse({ ok: true, products });
}

function handleSubmitProduct(body, user) {
  if (!user || user.role !== 'supplier') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const id = Utilities.getUuid();
  const barcode = 'TM' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  const price = Number(body.price) || 10000;
  const cost = body.cost_price !== undefined && body.cost_price !== '' ? Number(body.cost_price) : '';
  appendProductRow(sh, {
    id: id,
    supplier_id: user.id,
    name: body.name || '',
    description: body.description || '',
    qty_planned: Number(body.qty_planned) || 0,
    qty_approved: 0,
    qty_sold: 0,
    price: price,
    original_price: price,
    photo_url: body.photo_url || '',
    sale_date: body.sale_date || new Date().toISOString().slice(0, 10),
    status: 'pending',
    barcode: barcode,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    cost_price: cost,
    photo_file_id: body.photo_file_id || ''
  });
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'new_product', 'admin',
    'Produk baru dari ' + (user.name || user.username) + ': ' + body.name,
    id, user.id, 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, id, barcode, message: 'Produk diajukan, menunggu approval admin.' });
}

function handleUpdateProduct(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const data = sh.getRange(row, 1, 1, headers.length).getValues()[0];
  const idx = (name) => headers.indexOf(name);
  const supplierId = String(data[idx('supplier_id')]);
  const isOwner = user.role === 'supplier' && supplierId === String(user.id);
  const isAdmin = isFullAdmin(user);
  if (!isOwner && !isAdmin) return jsonResponse({ ok: false, error: 'Unauthorized' });

  // cost_price: only supplier owner
  if (isOwner && body.cost_price !== undefined) {
    const ci = idx('cost_price');
    if (ci >= 0) sh.getRange(row, ci + 1).setValue(body.cost_price === '' ? '' : Number(body.cost_price));
  }

  // content fields that may need re-approval when supplier edits
  let needsReapprove = false;
  const setCol = (name, val) => {
    const i = idx(name);
    if (i >= 0) sh.getRange(row, i + 1).setValue(val);
  };

  if (body.name !== undefined && body.name !== '') {
    setCol('name', body.name);
    if (isOwner) needsReapprove = true;
  }
  if (body.description !== undefined) {
    setCol('description', body.description);
    if (isOwner) needsReapprove = true;
  }
  if (body.qty_planned !== undefined && isOwner) {
    setCol('qty_planned', Number(body.qty_planned) || 0);
    needsReapprove = true;
  }
  if (body.sale_date !== undefined && body.sale_date !== '') {
    setCol('sale_date', body.sale_date);
    if (isOwner) needsReapprove = true;
  }
  // retail price (harga jual ke pembeli), default 10000; toko always gets 1000
  if (body.price !== undefined && Number(body.price) >= 1000) {
    setCol('price', Number(body.price));
  }

  // photo replace: delete old drive file
  if (body.photo_url !== undefined) {
    const oldFid = data[idx('photo_file_id')] || '';
    let oldFromUrl = '';
    const oldUrl = data[idx('photo_url')] || '';
    const m = String(oldUrl).match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m) oldFromUrl = m[1];
    const toTrash = body.photo_file_id !== oldFid ? (oldFid || oldFromUrl) : '';
    if (toTrash && body.photo_url) {
      try { DriveApp.getFileById(toTrash).setTrashed(true); } catch (e) {}
    }
    setCol('photo_url', body.photo_url || '');
    setCol('photo_file_id', body.photo_file_id || '');
    if (isOwner) needsReapprove = true;
  }

  if (needsReapprove && isOwner) {
    setCol('status', 'pending');
    // reset approved qty when content changes — admin must re-count
    // keep qty_sold as historical; qty_approved stays until re-approve overwrites
    const nsh = ss.getSheetByName('Notifications');
    nsh.appendRow([
      Utilities.getUuid(), 'product_edited', 'admin',
      'Produk diubah oleh penitip, perlu approve ulang: ' + (body.name || data[idx('name')]),
      body.id, supplierId, 'false', new Date().toISOString()
    ]);
  }

  if (isAdmin && (body.name || body.description || body.photo_url !== undefined)) {
    const nsh = ss.getSheetByName('Notifications');
    nsh.appendRow([
      Utilities.getUuid(), 'product_edited_admin', 'supplier',
      'Admin memperbarui produk: ' + (body.name || data[idx('name')]),
      body.id, supplierId, 'false', new Date().toISOString()
    ]);
  }

  setCol('updated_at', new Date().toISOString());
  const msg = needsReapprove
    ? 'Perubahan disimpan. Status kembali menunggu approval admin.'
    : 'Produk diperbarui';
  return jsonResponse({ ok: true, message: msg, reapprove: needsReapprove });
}

function handleDeleteProduct(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Tidak ditemukan' });
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const data = sh.getRange(row, 1, 1, headers.length).getValues()[0];
  const idx = (name) => headers.indexOf(name);
  const supplierId = String(data[idx('supplier_id')]);
  const isOwner = user.role === 'supplier' && supplierId === String(user.id);
  if (!isOwner && !isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  // trash photo
  const fid = data[idx('photo_file_id')] || '';
  const url = data[idx('photo_url')] || '';
  let delId = fid;
  if (!delId) {
    const m = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m) delId = m[1];
  }
  if (delId) { try { DriveApp.getFileById(delId).setTrashed(true); } catch (e) {} }
  sh.deleteRow(row);
  return jsonResponse({ ok: true, message: 'Produk dihapus' });
}

function handleMySales(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const products = sheetToObjects(ss.getSheetByName('Products'));
  const sales = sheetToObjects(ss.getSheetByName('Sales'));
  const users = sheetToObjects(ss.getSheetByName('Users'));
  let mineIds = {};
  if (user.role === 'supplier') {
    products.filter(p => p.supplier_id === user.id).forEach(p => { mineIds[p.id] = p; });
  } else if (isFullAdmin(user) || user.role === 'sales') {
    products.forEach(p => { mineIds[p.id] = p; });
  } else {
    return jsonResponse({ ok: false, error: 'Unauthorized' });
  }
  let list = sales.filter(s => mineIds[s.product_id]);
  if (body.date) {
    list = list.filter(s => String(s.sold_at || '').slice(0, 10) === body.date);
  }
  if (body.date_from) {
    list = list.filter(s => String(s.sold_at || '').slice(0, 10) >= body.date_from);
  }
  if (body.date_to) {
    list = list.filter(s => String(s.sold_at || '').slice(0, 10) <= body.date_to);
  }
  list = list.map(s => {
    const p = mineIds[s.product_id] || {};
    const admin = users.find(u => u.id === s.admin_id);
    const price = Number(p.price) || 10000;
    const qty = Number(s.qty) || 0;
    return {
      id: s.id,
      product_id: s.product_id,
      product_name: p.name || '',
      qty: qty,
      sold_at: s.sold_at,
      note: s.note || '',
      admin_name: admin ? admin.name : '',
      price: price,
      supplier_receive: qty * (price - 1000),
      toko_share: qty * 1000
    };
  });
  list.sort((a, b) => String(b.sold_at || '').localeCompare(String(a.sold_at || '')));
  // limit history to last 500 rows for performance
  return jsonResponse({ ok: true, sales: list.slice(0, 500) });
}

function handleApproveProduct(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const qty = Number(body.qty_approved);
  const qa = colIndex(sh, 'qty_approved');
  const st = colIndex(sh, 'status');
  const up = colIndex(sh, 'updated_at');
  if (qa >= 0) sh.getRange(row, qa + 1).setValue(qty);
  if (st >= 0) sh.getRange(row, st + 1).setValue(body.status || 'approved');
  if (up >= 0) sh.getRange(row, up + 1).setValue(new Date().toISOString());
  const data = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0];
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'approved', 'supplier',
    'Produk ' + data[2] + ' telah di-approve sebanyak ' + qty,
    body.id, data[1], 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, message: 'Disetujui' });
}

function handleSale(body, user) {
  if (!canSell(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const psh = ss.getSheetByName('Products');
  const row = findRow(psh, 0, body.product_id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const headers = psh.getRange(1, 1, 1, psh.getLastColumn()).getValues()[0];
  const data = psh.getRange(row, 1, 1, headers.length).getValues()[0];
  const idx = (name) => headers.indexOf(name);
  const approved = Number(data[idx('qty_approved')]) || 0;
  const sold = Number(data[idx('qty_sold')]) || 0;
  const qty = Number(body.qty) || 1;
  if (sold + qty > approved) return jsonResponse({ ok: false, error: 'Stok tidak cukup. Sisa: ' + (approved - sold) });
  psh.getRange(row, idx('qty_sold') + 1).setValue(sold + qty);
  psh.getRange(row, idx('updated_at') + 1).setValue(new Date().toISOString());
  const ssh = ss.getSheetByName('Sales');
  ssh.appendRow([
    Utilities.getUuid(), body.product_id, qty, new Date().toISOString(),
    user.id, body.note || '', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, remaining: approved - sold - qty, message: 'Penjualan tercatat' });
}

function handlePriceDrop(body, user) {
  if (!user || user.role !== 'supplier') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const data = sh.getRange(row, 1, 1, 15).getValues()[0];
  if (data[1] !== user.id) return jsonResponse({ ok: false, error: 'Bukan produk Anda' });
  const newPrice = Number(body.price);
  if (newPrice < 1000) return jsonResponse({ ok: false, error: 'Harga minimal agar toko tetap dapat 1000' });
  sh.getRange(row, 8).setValue(newPrice); // price
  sh.getRange(row, 15).setValue(new Date().toISOString());
  // notify
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'price_drop', 'admin',
    'Turun harga: ' + data[2] + ' → Rp' + newPrice,
    body.id, user.id, 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, message: 'Harga diturunkan. Admin akan memberi label di toko.' });
}



function handleUsers(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const users = sheetToObjects(ss.getSheetByName('Users')).map(u => ({
    id: u.id, username: u.username, name: u.name, phone: u.phone, role: u.role, active: u.active, created_at: u.created_at
  }));
  return jsonResponse({ ok: true, users });
}

function handleCrudUser(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Users');
  const op = body.op || '';

  // Self profile update (any role: name, phone, password)
  if (op === 'self') {
    const row = findRow(sh, 0, user.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    if (body.name) sh.getRange(row, 3).setValue(body.name);
    if (body.phone !== undefined) sh.getRange(row, 4).setValue(asPhoneText(body.phone));
    if (body.password) {
      if (String(body.password).length < 6) return jsonResponse({ ok: false, error: 'Password min 6 karakter' });
      sh.getRange(row, 5).setValue(hashPassword(body.password));
    }
    sh.getRange(row, 9).setValue(new Date().toISOString());
    return jsonResponse({ ok: true, message: 'Profil diperbarui' });
  }

  // Full admin only below
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });

  if (op === 'create') {
    if (!body.username || !body.password || !body.name) {
      return jsonResponse({ ok: false, error: 'Username, nama, dan password wajib' });
    }
    const existing = sheetToObjects(sh);
    if (existing.find(x => x.username === body.username)) {
      return jsonResponse({ ok: false, error: 'Username sudah dipakai' });
    }
    const role = body.role || 'sales';
    if (['admin', 'sales', 'supplier'].indexOf(role) === -1) {
      return jsonResponse({ ok: false, error: 'Role tidak valid' });
    }
    const id = Utilities.getUuid();
    const phone = asPhoneText(body.phone);
    sh.appendRow([
      id, body.username, body.name, phone, hashPassword(body.password),
      role, 'true', new Date().toISOString(), new Date().toISOString()
    ]);
    return jsonResponse({ ok: true, id, message: 'Akun dibuat' });
  }

  if (op === 'delete' || op === 'deactivate') {
    if (body.id === user.id) return jsonResponse({ ok: false, error: 'Tidak bisa nonaktifkan akun sendiri' });
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    sh.getRange(row, 7).setValue('false');
    sh.getRange(row, 9).setValue(new Date().toISOString());
    return jsonResponse({ ok: true, message: 'Akun dinonaktifkan' });
  }

  if (op === 'activate') {
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    sh.getRange(row, 7).setValue('true');
    sh.getRange(row, 9).setValue(new Date().toISOString());
    return jsonResponse({ ok: true, message: 'Akun diaktifkan' });
  }

  if (op === 'update') {
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    if (body.username) {
      const existing = sheetToObjects(sh);
      if (existing.find(x => x.username === body.username && x.id !== body.id)) {
        return jsonResponse({ ok: false, error: 'Username sudah dipakai' });
      }
      sh.getRange(row, 2).setValue(body.username);
    }
    if (body.name) sh.getRange(row, 3).setValue(body.name);
    if (body.phone !== undefined) sh.getRange(row, 4).setValue(asPhoneText(body.phone));
    if (body.role) {
      if (['admin', 'sales', 'supplier'].indexOf(body.role) === -1) {
        return jsonResponse({ ok: false, error: 'Role tidak valid' });
      }
      sh.getRange(row, 6).setValue(body.role);
    }
    if (body.active !== undefined) sh.getRange(row, 7).setValue(String(body.active));
    if (body.password) {
      if (String(body.password).length < 6) return jsonResponse({ ok: false, error: 'Password min 6 karakter' });
      sh.getRange(row, 5).setValue(hashPassword(body.password));
    }
    sh.getRange(row, 9).setValue(new Date().toISOString());
    return jsonResponse({ ok: true, message: 'Akun diperbarui' });
  }

  return jsonResponse({ ok: false, error: 'Unknown op' });
}

function handleStats(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const products = sheetToObjects(ss.getSheetByName('Products'));
  if (user.role === 'supplier') {
    const mine = products.filter(p => p.supplier_id === user.id);
    let totalSold = 0, totalProfit = 0, totalNet = 0, totalApproved = 0, hasCost = false;
    mine.forEach(p => {
      const sold = Number(p.qty_sold) || 0;
      const price = Number(p.price) || 10000;
      const rawCost = p.cost_price;
      const has = rawCost !== '' && rawCost !== null && rawCost !== undefined && !isNaN(Number(rawCost));
      const cost = has ? Number(rawCost) : 0;
      totalSold += sold;
      totalProfit += sold * (price - 1000);
      totalApproved += Number(p.qty_approved) || 0;
      if (has) {
        hasCost = true;
        totalNet += sold * (price - 1000 - cost);
      }
    });
    return jsonResponse({
      ok: true,
      stats: {
        totalSold, totalProfit, totalNet: hasCost ? totalNet : null,
        totalApproved, remaining: totalApproved - totalSold, products: mine.length
      }
    });
  }
  // admin / sales
  let tokoProfit = 0, totalSold = 0;
  products.forEach(p => {
    const sold = Number(p.qty_sold) || 0;
    tokoProfit += sold * 1000;
    totalSold += sold;
  });
  return jsonResponse({ ok: true, stats: { tokoProfit, totalSold, products: products.length } });
}

function handleUpload(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  if (!body.image) return jsonResponse({ ok: false, error: 'No image' });
  const folderId = PROPS.getProperty(DRIVE_FOLDER_KEY);
  if (!folderId) return jsonResponse({ ok: false, error: 'Folder not ready' });
  const folder = DriveApp.getFolderById(folderId);
  const matches = body.image.match(/^data:image\/(\w+);base64,(.+)$/);
  if (!matches) return jsonResponse({ ok: false, error: 'Invalid image' });
  // size guard ~2MB base64 decoded
  const rawLen = matches[2].length * 0.75;
  if (rawLen > 150 * 1024) {
    return jsonResponse({ ok: false, error: 'Gambar masih terlalu besar setelah kompresi (target <100KB)' });
  }
  const contentType = 'image/' + matches[1];
  const blob = Utilities.newBlob(Utilities.base64Decode(matches[2]), contentType, 'photo_' + Date.now() + '.' + matches[1]);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const fid = file.getId();
  // thumbnail URL more reliable for <img> embedding
  const url = 'https://drive.google.com/thumbnail?id=' + fid + '&sz=w800';
  return jsonResponse({ ok: true, url, fileId: fid, size: blob.getBytes().length });
}

function handleListPhotos(user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const folderId = PROPS.getProperty(DRIVE_FOLDER_KEY);
  if (!folderId) return jsonResponse({ ok: true, photos: [] });
  const folder = DriveApp.getFolderById(folderId);
  const ss = getSpreadsheet();
  const products = sheetToObjects(ss.getSheetByName('Products'));
  // map fileId -> product usage
  const usage = {};
  products.forEach(p => {
    const fid = p.photo_file_id || '';
    let idFromUrl = '';
    if (p.photo_url) {
      const m = String(p.photo_url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (m) idFromUrl = m[1];
    }
    const key = fid || idFromUrl;
    if (key) {
      usage[key] = {
        product_id: p.id,
        product_name: p.name,
        sale_date: p.sale_date,
        status: p.status,
        updated_at: p.updated_at
      };
    }
  });
  const photos = [];
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    const id = f.getId();
    const u = usage[id] || null;
    photos.push({
      fileId: id,
      name: f.getName(),
      size: f.getSize(),
      created: f.getDateCreated().toISOString(),
      url: 'https://drive.google.com/uc?export=view&id=' + id,
      thumb: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w200',
      used: !!u,
      product_name: u ? u.product_name : null,
      sale_date: u ? u.sale_date : null,
      last_used: u ? (u.updated_at || u.sale_date) : null
    });
  }
  photos.sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  return jsonResponse({ ok: true, photos });
}

function handleDeletePhotos(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ids = body.fileIds || [];
  if (!ids.length) return jsonResponse({ ok: false, error: 'Tidak ada file dipilih' });
  const ss = getSpreadsheet();
  const psh = ss.getSheetByName('Products');
  const products = sheetToObjects(psh);
  let deleted = 0, skipped = 0;
  ids.forEach(fid => {
    // clear product references
    products.forEach((p, i) => {
      let match = p.photo_file_id === fid;
      if (!match && p.photo_url && String(p.photo_url).indexOf(fid) !== -1) match = true;
      if (match) {
        const row = findRow(psh, 0, p.id);
        if (row > 0) {
          const pu = colIndex(psh, 'photo_url');
          const pf = colIndex(psh, 'photo_file_id');
          if (pu >= 0) psh.getRange(row, pu + 1).setValue('');
          if (pf >= 0) psh.getRange(row, pf + 1).setValue('');
        }
      }
    });
    try {
      DriveApp.getFileById(fid).setTrashed(true);
      deleted++;
    } catch (e) {
      skipped++;
    }
  });
  return jsonResponse({ ok: true, deleted, skipped, message: deleted + ' file dihapus' });
}

function handleNotifications(user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let notes = sheetToObjects(ss.getSheetByName('Notifications'));
  // sales sees admin notifications for preorder/price etc.
  const roleFilter = user.role === 'sales' ? 'admin' : user.role;
  notes = notes.filter(n => n.target_role === roleFilter || n.target_role === 'all' || n.target_role === user.role);
  notes.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return jsonResponse({ ok: true, notifications: notes.slice(0, 50) });
}


// ============== STORE PROFILE ==============
function handleStoreProfile(body, user) {
  const ss = getSpreadsheet();
  let sh = ss.getSheetByName('StoreProfile');
  if (!sh) { setupSheets(ss); sh = ss.getSheetByName('StoreProfile'); }
  let rows = sheetToObjects(sh).filter(r => r.active !== 'false' && r.active !== false);
  // public: only active profiles
  return jsonResponse({ ok: true, profiles: rows });
}

function handleCrudStoreProfile(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let sh = ss.getSheetByName('StoreProfile');
  if (!sh) { setupSheets(ss); sh = ss.getSheetByName('StoreProfile'); }
  const op = body.op || '';

  if (op === 'create' || op === 'update') {
    const fields = ['title','address','maps_url','maps_embed','area_desc','nearby','traffic_note','open_hours','photo_url','photo_file_id','photos_json'];
    if (op === 'create') {
      const id = Utilities.getUuid();
      sh.appendRow([
        id, body.title || 'Toko Merona', body.address || '', body.maps_url || '', body.maps_embed || '',
        body.area_desc || '', body.nearby || '', body.traffic_note || '',
        body.open_hours || '06.00–12.00 WIB', body.photo_url || '', body.photo_file_id || '',
        'true', new Date().toISOString()
      ]);
      return jsonResponse({ ok: true, id, message: 'Profil toko dibuat' });
    }
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    fields.forEach(f => {
      if (body[f] !== undefined) {
        const i = headers.indexOf(f);
        if (i >= 0) sh.getRange(row, i + 1).setValue(body[f]);
      }
    });
    const ui = headers.indexOf('updated_at');
    if (ui >= 0) sh.getRange(row, ui + 1).setValue(new Date().toISOString());
    return jsonResponse({ ok: true, message: 'Profil toko diperbarui' });
  }
  if (op === 'delete') {
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const ai = headers.indexOf('active');
    if (ai >= 0) sh.getRange(row, ai + 1).setValue('false');
    return jsonResponse({ ok: true, message: 'Profil dinonaktifkan' });
  }
  return jsonResponse({ ok: false, error: 'Unknown op' });
}

// ============== PREORDERS ADMIN ==============
function handlePreOrder(body, user) {
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('PreOrders');
  const id = Utilities.getUuid();
  const qty = Number(body.qty) || 1;
  // get product price
  const psh = ss.getSheetByName('Products');
  const prow = findRow(psh, 0, body.product_id);
  let price = 10000;
  if (prow > 0) {
    const hi = colIndex(psh, 'price');
    if (hi >= 0) price = Number(psh.getRange(prow, hi + 1).getValue()) || 10000;
  }
  const amount = qty * price;
  // phone as text to preserve leading zero
  const phone = "'" + String(body.buyer_phone || '').replace(/^'/, '');
  sh.appendRow([
    id, body.product_id, body.buyer_name || '', phone,
    qty, body.payment_method || 'QRIS',
    body.payment_proof_url ? 'paid_pending' : 'pending',
    'pending', new Date().toISOString(), new Date().toISOString(),
    amount, body.payment_proof_url || '', body.payment_proof_file_id || '', ''
  ]);
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'preorder', 'admin',
    'Pre-order: ' + (body.buyer_name || '') + ' qty ' + qty + ' · Rp' + amount + (body.payment_proof_url ? ' (ada bukti bayar)' : ''),
    body.product_id, '', 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, id, amount, message: 'Pre-order tercatat. Menunggu verifikasi admin.' });
}

function handlePreOrders(body, user) {
  if (!canSell(user) && !isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let list = sheetToObjects(ss.getSheetByName('PreOrders'));
  const products = sheetToObjects(ss.getSheetByName('Products'));
  list = list.map(o => {
    const p = products.find(x => x.id === o.product_id) || {};
    // strip leading quote from phone
    const phone = String(o.buyer_phone || '').replace(/^'/, '');
    return Object.assign({}, o, {
      buyer_phone: phone,
      product_name: p.name || '',
      product_price: Number(p.price) || 10000
    });
  });
  list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return jsonResponse({ ok: true, orders: list.slice(0, 200) });
}

function handleApprovePreOrder(body, user) {
  if (!isFullAdmin(user) && !canSell(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('PreOrders');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const data = sh.getRange(row, 1, 1, headers.length).getValues()[0];
  const idx = (n) => headers.indexOf(n);
  const set = (n, v) => { const i = idx(n); if (i >= 0) sh.getRange(row, i + 1).setValue(v); };

  if (body.op === 'reject' || body.op === 'unpaid') {
    set('payment_status', 'unpaid');
    set('status', 'rejected');
    set('admin_note', body.note || 'Dana belum masuk / tidak cocok');
    set('updated_at', new Date().toISOString());
    const phone = String(data[idx('buyer_phone')] || '').replace(/^'/, '');
    return jsonResponse({
      ok: true,
      message: 'Ditandai belum bayar',
      wa_url: phone ? ('https://wa.me/62' + phone.replace(/^0/, '').replace(/\D/g, '') + '?text=' + encodeURIComponent('Halo, pre-order Toko Merona 10rb Anda belum kami terima pembayarannya. Mohon konfirmasi. Terima kasih.')) : ''
    });
  }

  // approve: mark paid, reduce stock
  const productId = data[idx('product_id')];
  const qty = Number(data[idx('qty')]) || 1;
  const psh = ss.getSheetByName('Products');
  const prow = findRow(psh, 0, productId);
  if (prow < 0) return jsonResponse({ ok: false, error: 'Produk tidak ada' });
  const ph = psh.getRange(1, 1, 1, psh.getLastColumn()).getValues()[0];
  const pi = (n) => ph.indexOf(n);
  const pdata = psh.getRange(prow, 1, 1, ph.length).getValues()[0];
  const approved = Number(pdata[pi('qty_approved')]) || 0;
  const sold = Number(pdata[pi('qty_sold')]) || 0;
  if (sold + qty > approved) {
    return jsonResponse({ ok: false, error: 'Stok tidak cukup untuk pre-order ini. Sisa: ' + (approved - sold) });
  }
  psh.getRange(prow, pi('qty_sold') + 1).setValue(sold + qty);
  psh.getRange(prow, pi('updated_at') + 1).setValue(new Date().toISOString());
  // log sale
  const ssh = ss.getSheetByName('Sales');
  ssh.appendRow([
    Utilities.getUuid(), productId, qty, new Date().toISOString(),
    user.id, 'Pre-order ' + body.id, new Date().toISOString()
  ]);
  set('payment_status', 'verified');
  set('status', 'approved');
  set('updated_at', new Date().toISOString());
  return jsonResponse({ ok: true, message: 'Pre-order disetujui, stok dikurangi' });
}

/** Write product row using headers to avoid column shift */
function appendProductRow(sh, valuesObj) {
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const row = headers.map(h => (valuesObj[h] !== undefined ? valuesObj[h] : ''));
  sh.appendRow(row);
}


function getConfigMap() {
  const ss = getSpreadsheet();
  const conf = ss.getSheetByName('Config');
  const rows = sheetToObjects(conf);
  const map = {};
  rows.forEach(r => { if (r.key) map[String(r.key)] = r.value; });
  return map;
}

function setConfigValue(key, value) {
  const ss = getSpreadsheet();
  const conf = ss.getSheetByName('Config');
  const data = conf.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === key) {
      conf.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  conf.appendRow([key, value]);
}

function handlePaymentSettings(body, user) {
  // public read for catalog pre-order
  const map = getConfigMap();
  return jsonResponse({
    ok: true,
    payment: {
      qris_url: map.qris_url || '',
      dana: map.dana || '',
      gopay: map.gopay || '',
      admin_wa: map.admin_wa || ''
    }
  });
}

function handleSetPaymentSettings(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  if (body.qris_url !== undefined) setConfigValue('qris_url', body.qris_url);
  if (body.dana !== undefined) setConfigValue('dana', String(body.dana));
  if (body.gopay !== undefined) setConfigValue('gopay', String(body.gopay));
  if (body.admin_wa !== undefined) setConfigValue('admin_wa', String(body.admin_wa));
  return jsonResponse({ ok: true, message: 'Pengaturan pembayaran disimpan' });
}

// ============== PASSWORD RESET (admin only via email) ==============
function handleRequestPasswordReset(body) {
  const username = String(body.username || '').trim().toLowerCase();
  if (username !== 'admin') {
    return jsonResponse({ ok: false, error: 'Reset otomatis hanya untuk username admin' });
  }
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Users');
  const users = sheetToObjects(sh);
  const u = users.find(x => String(x.username).toLowerCase() === 'admin' && x.role === 'admin');
  if (!u) return jsonResponse({ ok: false, error: 'Akun admin tidak ditemukan' });

  // --- Alternatif utama: reset ke DEFAULT_ADMIN_PASSWORD di Script Properties ---
  // Set di: Project Settings → Script properties → DEFAULT_ADMIN_PASSWORD
  const defaultPw = String(PROPS.getProperty('DEFAULT_ADMIN_PASSWORD') || '').trim();
  if (!defaultPw || defaultPw.length < 6) {
    return jsonResponse({
      ok: false,
      error: 'DEFAULT_ADMIN_PASSWORD belum diset di Script Properties (min 6 karakter). Buka Apps Script → Project Settings → Script properties.'
    });
  }

  const row = findRow(sh, 0, u.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Baris admin tidak ditemukan' });
  sh.getRange(row, 5).setValue(hashPassword(defaultPw));
  sh.getRange(row, 9).setValue(new Date().toISOString());

  // Opsional: coba kirim email notifikasi + link (abaikan jika izin MailApp belum ada)
  let emailNote = '';
  try {
    const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    const exp = Date.now() + 60 * 60 * 1000;
    setConfigValue('admin_reset_token', token);
    setConfigValue('admin_reset_exp', String(exp));
    const site = 'https://10rb.silverhawk.web.id';
    const link = site + '/reset.html?token=' + encodeURIComponent(token);
    MailApp.sendEmail({
      to: 'admin@silverhawk.web.id',
      subject: '[Toko Merona 10rb] Password admin di-reset',
      htmlBody: '<p>Password admin telah di-reset ke nilai DEFAULT_ADMIN_PASSWORD (Script Properties).</p>'
        + '<p>Silakan login, lalu segera ganti password di Profil.</p>'
        + '<p>Atau set password baru lewat tautan (1 jam): <a href="' + link + '">' + link + '</a></p>',
      name: 'Toko Merona 10rb'
    });
    emailNote = ' Notifikasi juga dikirim ke admin@silverhawk.web.id.';
  } catch (e) {
    emailNote = ' (Email tidak terkirim — izin MailApp belum aktif; abaikan jika sudah login dengan password default.)';
  }

  return jsonResponse({
    ok: true,
    mode: 'default_password',
    message: 'Password admin sudah di-reset ke DEFAULT_ADMIN_PASSWORD dari Script Properties. Login dengan password tersebut, lalu segera ganti di Profil.' + emailNote
  });
}

function handleConfirmPasswordReset(body) {
  const token = String(body.token || '').trim();
  const password = String(body.password || '');
  if (!token || password.length < 6) {
    return jsonResponse({ ok: false, error: 'Token atau password tidak valid (min 6 karakter)' });
  }
  const map = getConfigMap();
  const saved = String(map.admin_reset_token || '');
  const exp = Number(map.admin_reset_exp || 0);
  if (!saved || saved !== token) {
    return jsonResponse({ ok: false, error: 'Token tidak valid atau sudah dipakai' });
  }
  if (!exp || Date.now() > exp) {
    return jsonResponse({ ok: false, error: 'Token kadaluarsa. Minta link baru.' });
  }
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Users');
  const users = sheetToObjects(sh);
  const u = users.find(x => String(x.username).toLowerCase() === 'admin' && x.role === 'admin');
  if (!u) return jsonResponse({ ok: false, error: 'Admin tidak ditemukan' });
  const row = findRow(sh, 0, u.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Baris admin tidak ditemukan' });
  sh.getRange(row, 5).setValue(hashPassword(password));
  sh.getRange(row, 9).setValue(new Date().toISOString());
  setConfigValue('admin_reset_token', '');
  setConfigValue('admin_reset_exp', '0');
  return jsonResponse({ ok: true, message: 'Password admin berhasil diubah' });
}

// ============== SETTLEMENT / REKAP KONSINYASI ==============
function computeSettlementForSupplier(ss, supplierId, saleDate) {
  const products = sheetToObjects(ss.getSheetByName('Products')).filter(p => {
    if (p.supplier_id !== supplierId) return false;
    if (p.status !== 'approved' && p.status !== 'partial') return false;
    if (saleDate && toDateStr(p.sale_date) !== toDateStr(saleDate)) return false;
    return true;
  });
  let totalSold = 0, totalRemain = 0, amountDue = 0;
  const items = products.map(p => {
    const approved = Number(p.qty_approved) || 0;
    const sold = Number(p.qty_sold) || 0;
    const remain = Math.max(0, approved - sold);
    const price = Number(p.price) || 10000;
    const supplierShare = Math.max(0, price - 1000);
    const due = sold * supplierShare;
    totalSold += sold;
    totalRemain += remain;
    amountDue += due;
    return {
      id: p.id,
      name: p.name,
      qty_approved: approved,
      qty_sold: sold,
      remaining: remain,
      price: price,
      amount_due: due
    };
  });
  return { items: items, total_sold_qty: totalSold, total_remain_qty: totalRemain, amount_due: amountDue };
}

function handleSettlementPreview(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const saleDate = body.date ? toDateStr(body.date) : toDateStr(new Date());
  let supplierId = user.id;
  if (isFullAdmin(user) && body.supplier_id) supplierId = body.supplier_id;
  else if (user.role === 'supplier') supplierId = user.id;
  else if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });

  const calc = computeSettlementForSupplier(ss, supplierId, saleDate);
  const users = sheetToObjects(ss.getSheetByName('Users'));
  const sup = users.find(u => u.id === supplierId);
  let settlementsSheet = ss.getSheetByName('Settlements');
  if (!settlementsSheet) { setupSheets(ss); settlementsSheet = ss.getSheetByName('Settlements'); }
  const existing = sheetToObjects(settlementsSheet).find(s =>
    s.supplier_id === supplierId && toDateStr(s.sale_date) === saleDate
  );
  return jsonResponse({
    ok: true,
    sale_date: saleDate,
    supplier_id: supplierId,
    supplier_name: sup ? sup.name : '',
    items: calc.items,
    total_sold_qty: calc.total_sold_qty,
    total_remain_qty: calc.total_remain_qty,
    amount_due: calc.amount_due,
    already_signed: !!existing,
    existing: existing || null
  });
}

function handleSubmitSettlement(body, user) {
  if (!user || user.role !== 'supplier') {
    return jsonResponse({ ok: false, error: 'Hanya penitip yang bisa menandatangani rekap sendiri' });
  }
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('Settlements');
  if (!sheet) { setupSheets(ss); sheet = ss.getSheetByName('Settlements'); }
  const saleDate = body.date ? toDateStr(body.date) : toDateStr(new Date());
  const supplierId = user.id;
  const existing = sheetToObjects(sheet).find(s =>
    s.supplier_id === supplierId && toDateStr(s.sale_date) === saleDate
  );
  if (existing) {
    return jsonResponse({ ok: false, error: 'Rekap tanggal ini sudah ditandatangani' });
  }
  const calc = computeSettlementForSupplier(ss, supplierId, saleDate);
  if (!calc.items.length) {
    return jsonResponse({ ok: false, error: 'Tidak ada produk untuk tanggal ini' });
  }
  const now = new Date();
  const when = Utilities.formatDate(now, Session.getScriptTimeZone() || 'Asia/Jakarta', 'dd MMM yyyy HH:mm') + ' WIB';
  const amountFmt = 'Rp' + Number(calc.amount_due).toLocaleString('id-ID');
  const statement = body.statement_text || (
    'Dengan ini saya menyatakan telah menerima pembayaran konsinyasi sebesar ' + amountFmt
    + ' dan menerima pengembalian produk sejumlah ' + calc.total_remain_qty
    + ' kemasan. Tanggal/jam: ' + when + '.'
  );

  let signature_url = body.signature_url || '';
  let signature_file_id = body.signature_file_id || '';
  if (!signature_url && !signature_file_id) {
    return jsonResponse({ ok: false, error: 'Tanda tangan wajib' });
  }

  const id = Utilities.getUuid();
  sheet.appendRow([
    id, supplierId, saleDate, calc.total_sold_qty, calc.total_remain_qty,
    calc.amount_due, signature_url, signature_file_id, statement,
    now.toISOString(), JSON.stringify(calc.items), now.toISOString()
  ]);
  return jsonResponse({
    ok: true,
    message: 'Rekap ditandatangani & disimpan',
    settlement: {
      id: id,
      sale_date: saleDate,
      total_sold_qty: calc.total_sold_qty,
      total_remain_qty: calc.total_remain_qty,
      amount_due: calc.amount_due,
      statement_text: statement,
      signature_url: signature_url,
      signed_at: now.toISOString()
    }
  });
}

function handleListSettlements(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('Settlements');
  if (!sheet) { setupSheets(ss); sheet = ss.getSheetByName('Settlements'); }
  let list = sheetToObjects(sheet);
  if (user.role === 'supplier') {
    list = list.filter(s => s.supplier_id === user.id);
  } else if (!isFullAdmin(user)) {
    return jsonResponse({ ok: false, error: 'Unauthorized' });
  }
  if (body.date) {
    const d = toDateStr(body.date);
    list = list.filter(s => toDateStr(s.sale_date) === d);
  }
  if (body.supplier_id && isFullAdmin(user)) {
    list = list.filter(s => s.supplier_id === body.supplier_id);
  }
  const users = sheetToObjects(ss.getSheetByName('Users'));
  list = list.map(s => {
    const sup = users.find(u => u.id === s.supplier_id);
    let items = [];
    try { items = JSON.parse(s.product_summary_json || '[]'); } catch (_) {}
    return Object.assign({}, s, {
      supplier_name: sup ? sup.name : '',
      items: items,
      signature_url: s.signature_url || s.signature_file_id
    });
  }).sort((a, b) => String(b.signed_at || '').localeCompare(String(a.signed_at || '')));
  return jsonResponse({ ok: true, settlements: list });
}

function handleDeleteSettlements(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ids = body.ids || [];
  if (!ids.length) return jsonResponse({ ok: false, error: 'Tidak ada id dipilih' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Settlements');
  if (!sh) return jsonResponse({ ok: false, error: 'Sheet kosong' });
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  const idIdx = headers.indexOf('id');
  const sigIdx = headers.indexOf('signature_file_id');
  let deleted = 0;
  for (let i = data.length - 1; i >= 1; i--) {
    const rid = String(data[i][idIdx] || '');
    if (ids.indexOf(rid) === -1) continue;
    const fileId = sigIdx >= 0 ? String(data[i][sigIdx] || '') : '';
    if (fileId) {
      try { DriveApp.getFileById(fileId).setTrashed(true); } catch (_) {}
    }
    sh.deleteRow(i + 1);
    deleted++;
  }
  return jsonResponse({ ok: true, message: 'Dihapus: ' + deleted, deleted: deleted });
}

function handleBackupSettlements(body, user) {
  if (!isFullAdmin(user)) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName('Settlements');
  if (!sheet) return jsonResponse({ ok: true, count: 0, settlements: [] });
  let list = sheetToObjects(sheet);
  if (body.before_date) {
    const bd = toDateStr(body.before_date);
    list = list.filter(s => toDateStr(s.sale_date) < bd);
  }
  const users = sheetToObjects(ss.getSheetByName('Users'));
  const exportRows = list.map(s => {
    const sup = users.find(u => u.id === s.supplier_id);
    return {
      id: s.id,
      supplier: sup ? sup.name : s.supplier_id,
      sale_date: toDateStr(s.sale_date),
      total_sold_qty: s.total_sold_qty,
      total_remain_qty: s.total_remain_qty,
      amount_due: s.amount_due,
      statement_text: s.statement_text,
      signed_at: s.signed_at,
      signature_url: s.signature_url,
      product_summary_json: s.product_summary_json
    };
  });
  const folderId = PROPS.getProperty(DRIVE_FOLDER_KEY);
  const folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
  const name = 'settlements-backup-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss') + '.json';
  const file = folder.createFile(name, JSON.stringify(exportRows, null, 2), MimeType.PLAIN_TEXT);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
  return jsonResponse({
    ok: true,
    message: 'Backup ' + exportRows.length + ' rekap',
    count: exportRows.length,
    fileId: file.getId(),
    url: file.getUrl(),
    settlements: exportRows
  });
}

function authorizeMailOnce() {
  MailApp.sendEmail({
    to: Session.getActiveUser().getEmail(), // kirim ke diri sendiri dulu
    subject: 'Tes izin MailApp Toko Merona',
    body: 'Jika email ini masuk, izin script.send_mail sudah aktif.'
  });
  Logger.log('OK — cek inbox');
}
