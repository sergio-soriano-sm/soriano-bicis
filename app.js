'use strict';

const C = window.APP_CONFIG;
const DEMO = !C.clientId;
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets openid email';

/* ---------- utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const fmt = (n) => (n === null || n === undefined || n === '' || isNaN(n)) ? '—' : clp.format(n);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EPOCH = Date.UTC(1899, 11, 30);
const DAY = 864e5;
const todaySerial = () => { const d = new Date(); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / DAY; };
const serialToISO = (s) => new Date(EPOCH + Math.round(s) * DAY).toISOString().slice(0, 10);
const isoToSerial = (iso) => { const [y, m, d] = iso.split('-').map(Number); return (Date.UTC(y, m - 1, d) - EPOCH) / DAY; };
const showDate = (s) => { if (typeof s !== 'number') return '—'; const [y, m, d] = serialToISO(s).split('-'); return `${d}-${m}-${y}`; };
function parseDate(v) {
  if (typeof v === 'number') return v;
  if (!v) return null;
  const m = String(v).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (!m) return null;
  let y = +m[3]; if (y < 100) y += 2000;
  return (Date.UTC(y, +m[2] - 1, +m[1]) - EPOCH) / DAY;
}
function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/[$\s.]/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}
const avgOf = (a, b) => (a == null && b == null) ? null : ((a ?? b) + (b ?? a)) / 2;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function parseList(values) {
  const products = []; let totalRow = null;
  values.forEach((r, i) => {
    const row = C.firstDataRow + i;
    if (totalRow != null) return;
    if (String(r[1] || '').trim().toUpperCase() === 'TOTAL GENERAL') { totalRow = row; return; }
    if (!String(r[2] ?? '').trim()) return;
    const min = num(r[3]), max = num(r[4]);
    products.push({
      row, n: num(r[0]), cat: String(r[1] || '').trim(), name: String(r[2]).trim(), min, max,
      avg: num(r[5]) ?? avgOf(min, max), qty: num(r[6]) ?? 0,
      sold: num(r[8]), soldPrice: num(r[9]), soldDate: parseDate(r[10]),
    });
  });
  if (totalRow == null) totalRow = C.firstDataRow + values.length;
  return { products, totalRow };
}
function parseSales(values) {
  return values.map((r, i) => ({
    row: 2 + i, date: parseDate(r[0]), n: num(r[1]), name: String(r[2] ?? '').trim(), cat: String(r[3] ?? '').trim(),
    qty: num(r[4]) ?? 0, price: num(r[5]) ?? 0, total: num(r[6]) ?? ((num(r[4]) ?? 0) * (num(r[5]) ?? 0)), by: String(r[7] ?? ''),
  })).filter((s) => s.name);
}
const saleFormula = '=INDEX(E:E,ROW())*INDEX(F:F,ROW())';

/* ---------- autenticación (Google Identity Services) ---------- */
class Auth {
  constructor() {
    this.token = null; this.exp = 0; this.email = null;
    try {
      this.hint = localStorage.getItem('hint');
      const s = JSON.parse(localStorage.getItem('auth') || 'null');
      if (s && s.email) { this.email = s.email; if (s.exp > Date.now()) { this.token = s.token; this.exp = s.exp; } }
    } catch { this.hint = null; }
  }
  valid() { return !!this.token && Date.now() < this.exp; }
  save() { try { localStorage.setItem('auth', JSON.stringify({ token: this.token, exp: this.exp, email: this.email })); } catch {} }
  forget() { this.token = null; this.exp = 0; this.save(); }
  init() {
    return new Promise((res, rej) => {
      const t0 = Date.now();
      const tick = () => {
        if (window.google?.accounts?.oauth2) {
          this.client = google.accounts.oauth2.initTokenClient({
            client_id: C.clientId, scope: SCOPES, callback: () => {},
            error_callback: (e) => this._onError && this._onError(e),
          });
          return res();
        }
        if (Date.now() - t0 > 15000) return rej(new Error('No se pudo cargar el inicio de sesión de Google. Revisa la conexión.'));
        setTimeout(tick, 100);
      };
      tick();
    });
  }
  request(prompt) {
    return new Promise((res, rej) => {
      this.client.callback = (r) => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        this.token = r.access_token; this.exp = Date.now() + (Number(r.expires_in) - 60) * 1000;
        if (this.email) this.save();
        res(this.token);
      };
      this._onError = (e) => rej(new Error(e.type === 'popup_closed' ? 'Se cerró la ventana de Google.' : (e.message || e.type)));
      this.client.requestAccessToken({ prompt, login_hint: this.hint || undefined });
    });
  }
  async getToken() {
    if (this.valid()) return this.token;
    if (!this.client) await this.init();
    return this.request('');
  }
  async signIn() {
    await this.request(this.hint ? '' : 'select_account');
    const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + this.token } });
    const j = await r.json();
    this.email = j.email || 'cuenta Google'; this.hint = j.email;
    try { localStorage.setItem('hint', j.email); } catch {}
    this.save();
  }
  signOut() {
    if (this.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(this.token, () => {});
    this.token = null; this.exp = 0; this.email = null; this.hint = null;
    try { ['hint', 'auth', 'data'].forEach((k) => localStorage.removeItem(k)); } catch {}
  }
}

/* ---------- acceso a la hoja ---------- */
class SheetsStore {
  constructor(auth) { this.auth = auth; this.base = `https://sheets.googleapis.com/v4/spreadsheets/${C.spreadsheetId}`; this.ids = {}; }
  async api(path, opts = {}) {
    const token = await this.auth.getToken();
    const res = await fetch(this.base + path, { ...opts, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } });
    if (!res.ok) {
      let msg = ''; try { msg = (await res.json()).error.message; } catch {}
      if (res.status === 401) { this.auth.forget(); msg = 'La sesión expiró. Toca Actualizar para continuar.'; }
      if (res.status === 403) msg = opts.method === 'POST' || opts.method === 'PUT'
        ? 'Tu cuenta solo tiene permiso de lectura en la hoja.'
        : 'Tu cuenta no tiene acceso a la hoja. Pide al titular que la comparta contigo.';
      if (res.status === 404) msg = 'No se encontró la hoja.';
      const e = new Error(msg || res.statusText); e.status = res.status; throw e;
    }
    return res.json();
  }
  q(sheet, a1) { return `'${sheet.replace(/'/g, "''")}'!${a1}`; }
  batch(requests) { return this.api(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }) }); }
  cell(v) {
    if (v === null || v === undefined || v === '') return {};
    if (typeof v === 'number') return { userEnteredValue: { numberValue: v } };
    if (typeof v === 'string' && v.startsWith('=')) return { userEnteredValue: { formulaValue: v } };
    return { userEnteredValue: { stringValue: String(v) } };
  }
  rowCells(sheetId, rowIndex, columnIndex, vals) {
    return { updateCells: { start: { sheetId, rowIndex, columnIndex }, rows: [{ values: vals.map((v) => this.cell(v)) }], fields: 'userEnteredValue' } };
  }

  async load() {
    const meta = await this.api('?fields=sheets.properties(sheetId,title)');
    this.ids = {}; meta.sheets.forEach((s) => { this.ids[s.properties.title] = s.properties.sheetId; });
    if (this.ids[C.listSheet] == null) throw new Error(`No existe la pestaña "${C.listSheet}" en la hoja.`);
    const hasSales = this.ids[C.salesSheet] != null;
    const ranges = [this.q(C.listSheet, `A${C.firstDataRow}:K`)];
    if (hasSales) ranges.push(this.q(C.salesSheet, 'A2:H'));
    const qs = ranges.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
    const data = await this.api(`/values:batchGet?${qs}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`);
    const list = parseList(data.valueRanges[0].values || []);
    const sales = hasSales ? parseSales(data.valueRanges[1].values || []) : [];
    return { ...list, sales };
  }

  async freshProduct(p) {
    const d = await this.api(`/values/${encodeURIComponent(this.q(C.listSheet, `A${p.row}:K${p.row}`))}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`);
    const r = (d.values || [[]])[0] || [];
    if (String(r[2] ?? '').trim() !== p.name) throw new Error('La hoja cambió (alguien más la editó). Recarga e intenta de nuevo.');
    return { qty: num(r[6]) ?? 0, sold: num(r[8]), soldPrice: num(r[9]), soldDate: parseDate(r[10]) };
  }

  async ensureSalesSheet() {
    if (this.ids[C.salesSheet] != null) return;
    const sheetId = Math.floor(Math.random() * 1e9) + 1000;
    const listId = this.ids[C.listSheet];
    await this.batch([
      { addSheet: { properties: { sheetId, title: C.salesSheet, gridProperties: { frozenRowCount: 1, columnCount: 8, rowCount: 1000 } } } },
      this.rowCells(sheetId, 0, 0, ['Fecha', 'N°', 'Producto', 'Categoría', 'Cantidad', 'Precio Unit. (CLP)', 'Total (CLP)', 'Registrado por']),
      { copyPaste: { source: { sheetId: listId, startRowIndex: C.firstDataRow - 2, endRowIndex: C.firstDataRow - 1, startColumnIndex: 0, endColumnIndex: 8 },
        destination: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 8 }, pasteType: 'PASTE_FORMAT' } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
        cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd-mm-yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: 5, endColumnIndex: 7 },
        cell: { userEnteredFormat: { numberFormat: { type: 'CURRENCY', pattern: '"$"#,##0' } } }, fields: 'userEnteredFormat.numberFormat' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 2, endIndex: 3 }, properties: { pixelSize: 300 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 3, endIndex: 4 }, properties: { pixelSize: 170 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 7, endIndex: 8 }, properties: { pixelSize: 220 }, fields: 'pixelSize' } },
    ]);
    this.ids[C.salesSheet] = sheetId;
  }

  async sell(p, qty, price, date, by) {
    await this.ensureSalesSheet();
    const f = await this.freshProduct(p);
    if (qty > f.qty) throw new Error(`Stock insuficiente: quedan ${f.qty}.`);
    await this.batch([
      { appendCells: { sheetId: this.ids[C.salesSheet], rows: [{ values: [date, p.n, p.name, p.cat, qty, price, saleFormula, by].map((v) => this.cell(v)) }], fields: 'userEnteredValue' } },
      this.rowCells(this.ids[C.listSheet], p.row - 1, 6, [f.qty - qty]),
    ]);
  }

  async voidSale(s, p) {
    const d = await this.api(`/values/${encodeURIComponent(this.q(C.salesSheet, `A${s.row}:H${s.row}`))}?valueRenderOption=UNFORMATTED_VALUE`);
    const r = (d.values || [[]])[0] || [];
    if (String(r[2] ?? '').trim() !== s.name || (num(r[4]) ?? 0) !== s.qty) throw new Error('La hoja cambió (alguien más la editó). Recarga e intenta de nuevo.');
    const f = await this.freshProduct(p);
    await this.batch([
      { deleteDimension: { range: { sheetId: this.ids[C.salesSheet], dimension: 'ROWS', startIndex: s.row - 1, endIndex: s.row } } },
      this.rowCells(this.ids[C.listSheet], p.row - 1, 6, [f.qty + s.qty]),
    ]);
  }

  async saveProduct(p, d) {
    await this.freshProduct(p);
    const r = p.row;
    await this.batch([
      this.rowCells(this.ids[C.listSheet], r - 1, 1, [d.cat, d.name, d.min, d.max, `=AVERAGE(D${r}:E${r})`, d.qty, `=F${r}*G${r}`]),
    ]);
  }

  async addProduct(d) {
    const { products, totalRow } = await this.load();
    const n = Math.max(0, ...products.map((p) => p.n || 0)) + 1;
    const r = totalRow; // la fila nueva ocupa el lugar del total, que baja una fila
    await this.batch([
      { insertDimension: { range: { sheetId: this.ids[C.listSheet], dimension: 'ROWS', startIndex: totalRow - 1, endIndex: totalRow }, inheritFromBefore: true } },
      this.rowCells(this.ids[C.listSheet], r - 1, 0, [n, d.cat, d.name, d.min, d.max, `=AVERAGE(D${r}:E${r})`, d.qty, `=F${r}*G${r}`, null, null, null]),
    ]);
  }

  async migrate(by) {
    await this.ensureSalesSheet();
    const { products } = await this.load();
    const pending = products.filter((p) => p.sold > 0);
    if (!pending.length) return { moved: 0, negative: 0 };
    const listId = this.ids[C.listSheet];
    const reqs = [{ appendCells: { sheetId: this.ids[C.salesSheet], fields: 'userEnteredValue',
      rows: pending.map((p) => ({ values: [p.soldDate ?? todaySerial(), p.n, p.name, p.cat, p.sold, p.soldPrice ?? p.avg, saleFormula, by].map((v) => this.cell(v)) })) } }];
    let negative = 0;
    for (const p of pending) {
      const left = p.qty - p.sold; if (left < 0) negative++;
      reqs.push(this.rowCells(listId, p.row - 1, 6, [left]));
      reqs.push(this.rowCells(listId, p.row - 1, 8, [null, null, null]));
    }
    await this.batch(reqs);
    return { moved: pending.length, negative };
  }
}

/* ---------- modo demo (sin Google) ---------- */
class DemoStore {
  constructor() {
    const raw = [
      ['Transmisión', 'piñon 6v 14-28', 6990, 16300, 5],
      ['Mazas, Ejes y Cubetas', 'maza triciclo delantera', 12000, 18000, 2],
      ['Frenos y Control', 'patin freno varilla', 2000, 3500, 12],
      ['Cámaras', 'camara 27,5x2,125 48av plm-yog', 3900, 4900, 13, 2, 5000, todaySerial() - 2],
      ['Cámaras', 'camara 29x2.125 48av kz', 3900, 4900, 3],
      ['Neumáticos', 'neumatico 29x2,10 x-pro', 12900, 16900, 6],
      ['Neumáticos', 'neumatico 26x1,95 hongyang', 9500, 12500, 15],
      ['Pedales y Accesorios', 'pedal aluminio unio sp1090', 11900, 15900, 2],
      ['Transmisión', 'cambio microshift rd-m21', 14900, 19900, 0],
      ['Frenos y Control', 'puño jaque ja-n9099e', 3500, 5500, 1],
    ];
    this.products = raw.map((r, i) => ({ row: C.firstDataRow + i, n: i + 1, cat: r[0], name: r[1], min: r[2], max: r[3], avg: avgOf(r[2], r[3]), qty: r[4], sold: r[5] ?? null, soldPrice: r[6] ?? null, soldDate: r[7] ?? null }));
    this.sales = [{ row: 2, date: todaySerial() - 1, n: 6, name: 'neumatico 29x2,10 x-pro', cat: 'Neumáticos', qty: 1, price: 15000, total: 15000, by: 'demo' }];
  }
  wait() { return new Promise((r) => setTimeout(r, 250)); }
  async load() {
    await this.wait();
    return { products: structuredClone(this.products), totalRow: C.firstDataRow + this.products.length, sales: structuredClone(this.sales) };
  }
  find(p) { const x = this.products.find((q) => q.row === p.row && q.name === p.name); if (!x) throw new Error('Producto no encontrado.'); return x; }
  renumberSales() { this.sales.forEach((s, i) => { s.row = 2 + i; }); }
  async sell(p, qty, price, date, by) {
    await this.wait(); const x = this.find(p);
    if (qty > x.qty) throw new Error(`Stock insuficiente: quedan ${x.qty}.`);
    x.qty -= qty; this.sales.push({ row: 0, date, n: x.n, name: x.name, cat: x.cat, qty, price, total: qty * price, by }); this.renumberSales();
  }
  async voidSale(s, p) {
    await this.wait(); const x = this.find(p);
    this.sales = this.sales.filter((q) => q.row !== s.row); this.renumberSales(); x.qty += s.qty;
  }
  async saveProduct(p, d) { await this.wait(); Object.assign(this.find(p), d, { avg: avgOf(d.min, d.max) }); }
  async addProduct(d) {
    await this.wait();
    const n = Math.max(0, ...this.products.map((p) => p.n || 0)) + 1;
    this.products.push({ row: C.firstDataRow + this.products.length, n, ...d, avg: avgOf(d.min, d.max), sold: null, soldPrice: null, soldDate: null });
  }
  async migrate(by) {
    await this.wait(); let moved = 0, negative = 0;
    for (const p of this.products.filter((q) => q.sold > 0)) {
      this.sales.push({ row: 0, date: p.soldDate ?? todaySerial(), n: p.n, name: p.name, cat: p.cat, qty: p.sold, price: p.soldPrice ?? p.avg, total: p.sold * (p.soldPrice ?? p.avg), by });
      p.qty -= p.sold; if (p.qty < 0) negative++; p.sold = p.soldPrice = p.soldDate = null; moved++;    }
    this.renumberSales(); return { moved, negative };
  }
}

/* ---------- estado y UI ---------- */
const auth = DEMO ? null : new Auth();
const store = DEMO ? new DemoStore() : new SheetsStore(auth);
const state = { products: [], sales: [], tab: 'inv', q: '', cat: '', loaded: false };
const userLabel = () => (DEMO ? 'demo' : auth.email || '');

function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = 'toast'; }, err ? 5000 : 2500);
}
function categories() {
  return [...new Set(state.products.map((p) => p.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}
const pendingSales = () => state.products.filter((p) => p.sold > 0);

async function reload(quiet = false) {
  const btn = $('#btnReload'); btn.classList.add('spin');
  try {
    const d = await store.load();
    state.products = d.products; state.sales = d.sales; state.loaded = true;
    if (!DEMO) {
      try { localStorage.setItem('data', JSON.stringify({ products: d.products, sales: d.sales, at: Date.now(), email: auth.email })); } catch {}
      $('#staleBar').hidden = true;
    }
    render();
    if (!quiet) toast('Datos actualizados');
  } catch (e) {
    toast(e.message, true);
    if (!state.loaded) showLogin(e.message);
    else if (!DEMO) { $('#staleMsg').textContent = 'No se pudieron actualizar los datos.'; $('#staleBar').hidden = false; }
  } finally { btn.classList.remove('spin'); }
}

async function run(btn, fn, okMsg) {
  if (btn) btn.disabled = true;
  try { await fn(); closeModal(); if (okMsg) toast(okMsg); await reload(true); }
  catch (e) { toast(e.message, true); }
  finally { if (btn) btn.disabled = false; }
}

function showLogin(msg = '') {
  $('#tabs').hidden = true; $('#btnReload').hidden = true; $('#btnUser').hidden = true;
  $('#view').innerHTML = `
    <section class="login">
      <img src="icons/icon-512.png" alt="" width="96" height="96">
      <h1>Inventario de repuestos</h1>
      <p class="muted">Entra con tu cuenta de Google. Solo las cuentas con acceso a la hoja pueden ver o editar.</p>
      <button id="btnLogin" class="btn primary big">${auth?.hint ? 'Continuar como ' + esc(auth.hint) : 'Entrar con Google'}</button>
      ${auth?.hint ? '<p><button id="btnOther" class="link-danger" style="color:var(--muted)">Usar otra cuenta</button></p>' : ''}
      <p class="error">${esc(msg)}</p>
    </section>`;
  $('#btnLogin').onclick = login;
  const other = $('#btnOther'); if (other) other.onclick = () => { auth.hint = null; login(); };
}

async function login() {
  const btn = $('#btnLogin'); if (btn) btn.disabled = true;
  try {
    if (!auth.client) await auth.init();
    await auth.signIn();
    afterLogin();
    await reload(true);
  } catch (e) { showLogin(e.message); }
}

function afterLogin() {
  $('#tabs').hidden = false; $('#btnReload').hidden = false;
  const u = $('#btnUser'); u.hidden = false; u.textContent = userLabel();
  $('#view').innerHTML = '<p class="empty">Cargando…</p>';
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  render(); window.scrollTo(0, 0);
}

function render() {
  if (!state.loaded) return;
  if (state.tab === 'inv') renderInventory();
  else if (state.tab === 'sales') renderSales();
  else renderSummary();
}

/* inventario */
function renderInventory() {
  const pend = pendingSales();
  const totalUnits = state.products.reduce((a, p) => a + (p.qty || 0), 0);
  const totalVal = state.products.reduce((a, p) => a + (p.qty || 0) * (p.avg || 0), 0);
  $('#view').innerHTML = `
    ${pend.length ? `<div class="banner"><span>Hay <b>${pend.length}</b> venta(s) anotadas en la hoja (columnas I–K) que aún no pasan a "Ventas".</span>
      <button id="btnMigrate" class="btn primary">Pasar a Ventas</button></div>` : ''}
    <div class="stats">
      <div class="stat"><div class="label">Productos</div><div class="value">${state.products.length}</div></div>
      <div class="stat"><div class="label">Unidades</div><div class="value">${totalUnits}</div></div>
      <div class="stat"><div class="label">Valorización</div><div class="value">${fmt(totalVal)}</div></div>
    </div>
    <div class="controls">
      <input id="q" type="search" placeholder="Buscar producto…" value="${esc(state.q)}" autocomplete="off">
      <select id="cat"><option value="">Todas</option><option value="__low"${state.cat === '__low' ? ' selected' : ''}>Stock bajo (≤1)</option>
        ${categories().map((c) => `<option${c === state.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
    </div>
    <div id="list" class="list"></div>
    <button id="fab" class="fab" aria-label="Agregar producto">+</button>`;
  $('#q').oninput = (e) => { state.q = e.target.value; renderList(); };
  $('#cat').onchange = (e) => { state.cat = e.target.value; renderList(); };
  $('#fab').onclick = () => openProductForm(null);
  const m = $('#btnMigrate'); if (m) m.onclick = () => confirmMigrate();
  renderList();
}

function renderList() {
  const q = norm(state.q).split(/\s+/).filter(Boolean);
  const items = state.products.filter((p) => {
    if (state.cat === '__low' ? p.qty > 1 : (state.cat && p.cat !== state.cat)) return false;
    const hay = norm(`${p.name} ${p.cat} ${p.n}`);
    return q.every((w) => hay.includes(w));
  });
  const list = $('#list');
  if (!items.length) { list.innerHTML = '<p class="empty">No hay productos que coincidan.</p>'; return; }
  list.innerHTML = items.map((p) => `
    <button class="item" data-row="${p.row}">
      <div class="main">
        <div class="name">${esc(p.name)}</div>
        <div class="meta"><span class="chip">${esc(p.cat || 'Sin categoría')}</span>${fmt(p.min)} – ${fmt(p.max)}</div>
      </div>
      <div class="stock${p.qty <= 0 ? ' zero' : p.qty <= 1 ? ' low' : ''}">${p.qty}<small>uds</small></div>
    </button>`).join('');
  list.onclick = (e) => { const b = e.target.closest('.item'); if (b) openProduct(state.products.find((p) => p.row === +b.dataset.row)); };
}

/* modal */
function openModal(html) { $('#modalBody').innerHTML = html; const d = $('#modal'); if (!d.open) d.showModal(); }
function closeModal() { const d = $('#modal'); if (d.open) d.close(); }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

function openProduct(p) {
  openModal(`
    <p class="modal-title">${esc(p.name)}</p>
    <span class="chip">${esc(p.cat || 'Sin categoría')}</span> <span class="muted small">N° ${p.n ?? '—'}</span>
    <dl class="kv">
      <dt>Stock</dt><dd>${p.qty} uds</dd>
      <dt>Precio mínimo</dt><dd>${fmt(p.min)}</dd>
      <dt>Precio máximo</dt><dd>${fmt(p.max)}</dd>
      <dt>Precio promedio</dt><dd>${fmt(p.avg)}</dd>
      <dt>Subtotal</dt><dd>${fmt((p.avg || 0) * p.qty)}</dd>
    </dl>
    <div class="actions">
      <button class="btn" id="mEdit">Editar</button>
      <button class="btn primary" id="mSell" ${p.qty <= 0 ? 'disabled' : ''}>Vender</button>
    </div>
    <button class="btn block" style="margin-top:8px" id="mClose">Cerrar</button>`);
  $('#mEdit').onclick = () => openProductForm(p);
  $('#mSell').onclick = () => openSell(p);
  $('#mClose').onclick = closeModal;
}

function openProductForm(p) {
  const isNew = !p;
  const d = p || { cat: state.cat && state.cat !== '__low' ? state.cat : '', name: '', min: '', max: '', qty: 1 };
  openModal(`
    <p class="modal-title">${isNew ? 'Nuevo producto' : 'Editar producto'}</p>
    <form id="pf">
      <div class="field"><label for="fCat">Categoría</label>
        <input id="fCat" list="cats" required value="${esc(d.cat)}" autocomplete="off">
        <datalist id="cats">${categories().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div class="field"><label for="fName">Producto</label><input id="fName" required value="${esc(d.name)}" autocomplete="off"></div>
      <div class="row2">
        <div class="field"><label for="fMin">Precio mín. (CLP)</label><input id="fMin" type="number" inputmode="numeric" min="0" step="1" required value="${d.min ?? ''}"></div>
        <div class="field"><label for="fMax">Precio máx. (CLP)</label><input id="fMax" type="number" inputmode="numeric" min="0" step="1" required value="${d.max ?? ''}"></div>
      </div>
      <div class="field"><label for="fQty">Cantidad en stock</label><input id="fQty" type="number" inputmode="numeric" min="0" step="1" required value="${d.qty ?? 0}"></div>
      <p id="fErr" class="error small"></p>
      <div class="actions">
        <button type="button" class="btn" id="fCancel">Cancelar</button>
        <button type="submit" class="btn primary" id="fSave">${isNew ? 'Agregar' : 'Guardar'}</button>
      </div>
    </form>`);
  $('#fCancel').onclick = () => (isNew ? closeModal() : openProduct(p));
  $('#pf').onsubmit = (e) => {
    e.preventDefault();
    const v = { cat: $('#fCat').value.trim(), name: $('#fName').value.trim(), min: Number($('#fMin').value), max: Number($('#fMax').value), qty: Number($('#fQty').value) };
    if (v.max < v.min) { $('#fErr').textContent = 'El precio máximo no puede ser menor que el mínimo.'; return; }
    if (isNew && state.products.some((x) => norm(x.name) === norm(v.name))) { $('#fErr').textContent = 'Ya existe un producto con ese nombre.'; return; }
    run($('#fSave'), () => (isNew ? store.addProduct(v) : store.saveProduct(p, v)), isNew ? 'Producto agregado' : 'Cambios guardados');
  };
}

function openSell(p) {
  const price = Math.round(p.avg || p.max || 0);
  openModal(`
    <p class="modal-title">Vender</p>
    <p class="muted" style="margin:0">${esc(p.name)} · stock ${p.qty}</p>
    <form id="sf">
      <div class="row2">
        <div class="field"><label for="sQty">Cantidad</label><input id="sQty" type="number" inputmode="numeric" min="1" max="${p.qty}" step="1" required value="1"></div>
        <div class="field"><label for="sPrice">Precio unitario (CLP)</label><input id="sPrice" type="number" inputmode="numeric" min="0" step="1" required value="${price}"></div>
      </div>
      <p class="muted small" style="margin:6px 0 0">Rango referencial: ${fmt(p.min)} – ${fmt(p.max)}</p>
      <div class="field"><label for="sDate">Fecha</label><input id="sDate" type="date" required value="${serialToISO(todaySerial())}"></div>
      <div class="total-line"><span>Total</span><span id="sTotal">${fmt(price)}</span></div>
      <div class="actions">
        <button type="button" class="btn" id="sCancel">Cancelar</button>
        <button type="submit" class="btn primary" id="sOk">Registrar venta</button>
      </div>
    </form>`);
  const upd = () => { $('#sTotal').textContent = fmt(Number($('#sQty').value) * Number($('#sPrice').value)); };
  $('#sQty').oninput = upd; $('#sPrice').oninput = upd;
  $('#sCancel').onclick = () => openProduct(p);
  $('#sf').onsubmit = (e) => {
    e.preventDefault();
    const qty = Number($('#sQty').value), pr = Number($('#sPrice').value), date = isoToSerial($('#sDate').value);
    run($('#sOk'), () => store.sell(p, qty, pr, date, userLabel()), `Venta registrada: ${qty} × ${p.name}`);
  };
}

function confirmMigrate() {
  const pend = pendingSales();
  openModal(`
    <p class="modal-title">Pasar ventas a la pestaña "Ventas"</p>
    <p class="muted small">Cada venta se copia a "Ventas", se descuenta del stock y se borra de las columnas I–K.</p>
    <div class="list">${pend.map((p) => `<div class="sale"><div class="main"><div class="name">${esc(p.name)}</div>
      <div class="meta small muted">${showDate(p.soldDate)} · ${p.sold} × ${fmt(p.soldPrice ?? p.avg)} · stock ${p.qty} → ${p.qty - p.sold}</div></div></div>`).join('')}</div>
    <div class="actions"><button class="btn" id="gCancel">Cancelar</button><button class="btn primary" id="gOk">Pasar ${pend.length}</button></div>`);
  $('#gCancel').onclick = closeModal;
  $('#gOk').onclick = () => run($('#gOk'), async () => {
    const r = await store.migrate(userLabel() + ' (migrado)');
    if (r.negative) setTimeout(() => toast(`Atención: ${r.negative} producto(s) quedaron con stock negativo.`, true), 2700);
  }, 'Ventas traspasadas');
}

/* ventas */
function renderSales() {
  const t = todaySerial(); const now = new Date();
  const monthStart = (Date.UTC(now.getFullYear(), now.getMonth(), 1) - EPOCH) / DAY;
  const sum = (arr) => arr.reduce((a, s) => a + (s.total || 0), 0);
  const today = state.sales.filter((s) => s.date === t), month = state.sales.filter((s) => s.date >= monthStart);
  const sorted = [...state.sales].sort((a, b) => (b.date ?? 0) - (a.date ?? 0) || b.row - a.row);
  $('#view').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="label">Hoy</div><div class="value">${fmt(sum(today))}</div></div>
      <div class="stat"><div class="label">Este mes</div><div class="value">${fmt(sum(month))}</div></div>
      <div class="stat"><div class="label">Total</div><div class="value">${fmt(sum(state.sales))}</div></div>
    </div>
    <div class="list">${sorted.length ? sorted.map((s) => `
      <div class="sale">
        <div class="main">
          <div class="name">${esc(s.name)}</div>
          <div class="small muted">${showDate(s.date)} · ${s.qty} × ${fmt(s.price)}${s.by ? ' · ' + esc(s.by) : ''}</div>
          <button class="link-danger" data-row="${s.row}">Anular</button>
        </div>
        <div class="amount">${fmt(s.total)}</div>
      </div>`).join('') : '<p class="empty">Aún no hay ventas registradas.<br>Vende desde la pestaña Inventario.</p>'}</div>`;
  $('#view').querySelectorAll('[data-row]').forEach((b) => { b.onclick = () => confirmVoid(state.sales.find((s) => s.row === +b.dataset.row)); });
}

// El N° identifica al producto aunque se le cambie el nombre; el nombre es solo respaldo.
function productForSale(s) {
  const byN = s.n != null ? state.products.filter((x) => x.n === s.n) : [];
  if (byN.length === 1) return byN[0];
  const byName = state.products.filter((x) => norm(x.name) === norm(s.name));
  if (byName.length === 1) return byName[0];
  return byN.find((x) => norm(x.name) === norm(s.name)) || null;
}

function confirmVoid(s) {
  const p = productForSale(s);
  const renamed = p && norm(p.name) !== norm(s.name);
  openModal(`
    <p class="modal-title">¿Anular esta venta?</p>
    <p>${esc(s.name)}<br><span class="muted small">${showDate(s.date)} · ${s.qty} × ${fmt(s.price)} = ${fmt(s.total)}</span></p>
    ${renamed ? `<p class="small muted">En el inventario este producto ahora se llama "${esc(p.name)}".</p>` : ''}
    ${p ? `<p class="small">Se borra de "Ventas" y el stock de "${esc(p.name)}" vuelve de ${p.qty} a ${p.qty + s.qty}.</p>`
        : '<p class="error small">El producto ya no existe en el listado; anula esta venta a mano en la hoja.</p>'}
    <div class="actions"><button class="btn" id="vCancel">Cancelar</button><button class="btn danger" id="vOk" ${p ? '' : 'disabled'}>Anular</button></div>`);
  $('#vCancel').onclick = closeModal;
  $('#vOk').onclick = () => run($('#vOk'), () => store.voidSale(s, p), 'Venta anulada');
}

/* resumen */
function renderSummary() {
  const rows = categories().map((c) => {
    const ps = state.products.filter((p) => p.cat === c);
    const ss = state.sales.filter((s) => s.cat === c);
    return { c, items: ps.length, units: ps.reduce((a, p) => a + p.qty, 0), val: ps.reduce((a, p) => a + p.qty * (p.avg || 0), 0),
      soldU: ss.reduce((a, s) => a + s.qty, 0), soldV: ss.reduce((a, s) => a + s.total, 0) };
  });
  const T = rows.reduce((a, r) => ({ items: a.items + r.items, units: a.units + r.units, val: a.val + r.val, soldU: a.soldU + r.soldU, soldV: a.soldV + r.soldV }),
    { items: 0, units: 0, val: 0, soldU: 0, soldV: 0 });
  const empty = state.products.filter((p) => p.qty <= 0);
  $('#view').innerHTML = `
    <h2>Stock por categoría</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Categoría</th><th>Ítems</th><th>Uds</th><th>Valorización</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r.c)}</td><td>${r.items}</td><td>${r.units}</td><td>${fmt(r.val)}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td>${T.items}</td><td>${T.units}</td><td>${fmt(T.val)}</td></tr></tbody>
    </table></div>
    <h2>Ventas por categoría</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Categoría</th><th>Uds vendidas</th><th>Monto</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r.c)}</td><td>${r.soldU}</td><td>${fmt(r.soldV)}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td>${T.soldU}</td><td>${fmt(T.soldV)}</td></tr></tbody>
    </table></div>
    <h2>Sin stock (${empty.length})</h2>
    ${empty.length ? `<div class="list">${empty.map((p) => `<div class="sale"><div class="main"><div class="name">${esc(p.name)}</div><div class="small muted">${esc(p.cat)}</div></div></div>`).join('')}</div>`
      : '<p class="muted">Todos los productos tienen stock.</p>'}
    <p class="muted small" style="margin-top:20px">Valorización = stock × precio promedio.</p>`;
}

/* ---------- arranque ---------- */
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.tab); });
$('#btnReload').onclick = () => reload();
$('#btnUser').onclick = () => {
  if (DEMO) { toast('Modo demo: los cambios no se guardan en la hoja real.'); return; }
  openModal(`<p class="modal-title">Cuenta</p><p>${esc(auth.email)}</p>
    <div class="actions"><button class="btn" id="uCancel">Cerrar</button><button class="btn danger" id="uOut">Cerrar sesión</button></div>`);
  $('#uCancel').onclick = closeModal;
  $('#uOut').onclick = () => { auth.signOut(); closeModal(); state.loaded = false; $('#staleBar').hidden = true; showLogin(); };
};
$('#btnStale').onclick = () => reload();

// Al abrir: si ya hubo sesión, mostrar los últimos datos al tiro y actualizar.
// Si el permiso de Google (dura 1 h) venció, se renueva al tocar "Actualizar" o al hacer cualquier cambio.
function resume() {
  if (!auth.email) return false;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem('data') || 'null'); } catch {}
  if (cached && cached.email !== auth.email) cached = null;
  if (!cached && !auth.valid()) return false;
  afterLogin();
  if (cached) { state.products = cached.products; state.sales = cached.sales; state.loaded = true; render(); }
  if (auth.valid()) { reload(true); return true; }
  const mins = Math.round((Date.now() - cached.at) / 60000);
  $('#staleMsg').textContent = `Datos de hace ${mins < 60 ? mins + ' min' : Math.round(mins / 60) + ' h'}.`;
  $('#staleBar').hidden = false;
  return true;
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

if (DEMO) {
  $('#demoBadge').hidden = false;
  afterLogin();
  reload(true);
} else if (!resume()) {
  showLogin();
}
