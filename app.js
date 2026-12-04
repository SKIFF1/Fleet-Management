(() => {
'use strict';

/* ---------- constants ---------- */
const LS_KEY = 'assetRegister.v2';
const CATS = ['Truck', 'Light vehicle', 'Trailer'];
const STATUSES = ['Not inspected', 'Operational', 'Running with defects', 'Grounded', 'Awaiting parts', 'In workshop', 'Standby'];
const STATUS_CLASS = { 'Not inspected': 'mute', 'Operational': 'ok', 'Running with defects': 'warn', 'Grounded': 'bad', 'Awaiting parts': 'bad', 'In workshop': 'info', 'Standby': 'mute' };
const DOC_STATUSES = ['', 'NOT FOUND - put on site list', 'Copy to distribute', 'OK'];

const CHECKS = {
  'Light vehicle': ['Engine oil and coolant levels', 'Brakes (pedal and handbrake)', 'Tyres and spare wheel', 'Lights and indicators', 'Steering and suspension', 'Windscreen, wipers and mirrors', 'Seat belts and horn', 'Battery and electrics', 'Leaks (fuel, oil, coolant)', 'Fire extinguisher and first aid kit', 'Warning triangle, jack and wheel spanner', 'Body damage'],
  'Truck': ['Engine oil level', 'Coolant level and hoses', 'Air system and brake pressure', 'Brakes (service and park)', 'Tyres and wheel nuts', 'Lights, indicators and reflectors', 'Steering', 'Suspension and springs', 'Fifth wheel and coupling', 'Exhaust and turbo', 'Gearbox and clutch', 'Battery and alternator', 'Fuel system leaks', 'Cab, mirrors and wipers', 'Seat belts, horn and reverse alarm', 'Fire extinguisher', 'Tracker / GPS working'],
  'Trailer': ['Kingpin and fifth wheel plate', 'Landing legs', 'Twist locks / container locks', 'Brakes and air lines (gladhands)', 'Brake drums and slack adjusters', 'Tyres and wheel nuts', 'Suspension and axles', 'Lights, reflectors and ABS cable', 'Chassis and cross members', 'Mudguards and marker boards', 'Spare wheel and carrier', 'Deck / floor condition']
};

/* Register read from the Control Technique sheet (GoCongo Malambwe fleet tasks, 1 Dec 2026).
   [category, GCF no, internal no, description, plate, CT cert no, CT issue, CT expiry, in folder, given to driver, doc status, notes] */
const NF = 'NOT FOUND - put on site list';
const CTI = '2026-11-06', CTE = '2027-05-05';
const SEED = [
  ['Truck', 'GC 03', 'TRU 03', 'Howo Sinotruk 371', '9275AQ/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GC 05', 'TRU 04', 'Howo Sinotruk 371', '9581AN/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GVR 07', 'LV 04', 'Toyota Hilux', '9872AL/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GC 20', 'TRU 05', 'Howo Sinotruk 371', '0983AT/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 20', 'TRU 01', 'Howo Sinotruk 371', '7501AA/14', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 21', 'TRU 02', 'Howo Sinotruk 371', '', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 26', 'LV 01', 'Toyota Landcruiser', '0048AL/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 71', 'TRU 07', 'Tata LPT2523', '0424AL/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 79', 'TRU 06', 'Howo Sinotruk 336', '0982AT/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 91', 'LV 02', 'Toyota Hilux', '9289AR/05', 'HK335594', CTI, CTE, 1, 0, 'Copy to distribute', ''],
  ['Light vehicle', 'GCF 92', 'LV 03', 'Toyota Hilux', '3522AK/05', 'HK335610', CTI, CTE, 1, 0, 'Copy to distribute', ''],
  ['Light vehicle', 'GCF 93', 'LV 06', 'Toyota Landcruiser', '3950AR/05', 'HK335611', CTI, CTE, 1, 1, 'OK', 'ASSET IN WORKSHOP'],
  ['Light vehicle', 'GCF 95', 'LV 05', 'Mahindra Scorpio', '2917AB/14', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 97', 'LV 07', 'Toyota Landcruiser', '0551AE/05', 'HK335589', CTI, CTE, 1, 0, 'Copy to distribute', ''],
  ['Light vehicle', 'GCF 122', 'LV 08', 'Mahindra Scorpio', '1678AV/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 149', 'TRU 08', 'Howo Sinotruk 400', '8874AB/14', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 155', 'TRU 09', 'Howo Sinotruk 400', '9381AB/04', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 205', 'LV 09', 'Mahindra Scorpio', '9929AX/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 213', 'TRU 10', 'Howo Sinotruk 400', '4776AY/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 214', 'TRU 11', 'Howo Sinotruk 400', '4685AY/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 225', 'LV 18', 'Toyota Landcruiser', '', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 231', 'TRU 16', 'Howo Sinotruk 400', '1830AY/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 232', 'TRU 17', 'Howo Sinotruk 400', '1832AY/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 280', 'TRU 20', 'Howo Sinotruk TX 371', '9870AY/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 284', 'LV 11', 'Hilux', '9009Y/05', '', '', '', 0, 0, NF, 'No certificate'],
  ['Light vehicle', 'GCF 285', 'LV 12', 'Hilux', '9899AY/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 287', 'LV 14', 'Hilux', '3781AY/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 288', 'LV 15', 'Hilux', '9971AY/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 290', 'LV 17', 'Hilux', '3978AY/05', '', '', '', 0, 0, NF, ''],
  ['Truck', 'GCF 319', 'TRU 18', 'Howo Sinotruk TX 371', '', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 334', '', 'Blue Surf', '9315AT/05', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', 'GCF 335', '', 'Black Surf', '3141AA/24', '', '', '', 0, 0, NF, ''],
  ['Light vehicle', '', '', 'Toyota Land Cruiser', '6996AF/05', 'HK335587', CTI, CTE, 1, 0, 'Copy to distribute', 'not on initial list']
];

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}-${MONTHS[+m - 1]}-${y}`; };
const daysTo = iso => { if (!iso) return null; const t = new Date(todayISO() + 'T00:00:00'), e = new Date(iso + 'T00:00:00'); return Math.round((e - t) / 864e5); };
const idLabel = a => [a.gcfNo, a.internalNo].filter(Boolean).join(' · ') || a.plate || 'Unnamed asset';

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600); }

function download(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}

/* ---------- state ---------- */
function seedAssets() {
  return SEED.map((r, i) => ({
    id: 'seed-' + i, cat: r[0], gcfNo: r[1], internalNo: r[2], description: r[3], plate: r[4], vin: '', site: 'Malambwe', custodian: '', odo: '',
    status: r[11] === 'ASSET IN WORKSHOP' ? 'In workshop' : 'Not inspected',
    ctNo: r[5], ctIssue: r[6], ctExpiry: r[7], ctDoc: r[10], inFolder: !!r[8], givenDriver: !!r[9], notes: r[11], checks: {}, updated: ''
  }));
}
function blank() {
  return { id: uid(), cat: 'Truck', gcfNo: '', internalNo: '', description: '', plate: '', vin: '', site: S.settings.site || '', dept: '', custodian: '', odo: '', status: 'Not inspected', ctNo: '', ctIssue: '', ctExpiry: '', ctDoc: '', inFolder: false, givenDriver: false, sighted: false, sightedDate: '', sticker: false, unaccReason: '', unrecorded: false, notes: '', checks: {}, updated: '' };
}
let S;
function load() {
  try { const r = JSON.parse(localStorage.getItem(LS_KEY)); if (r && Array.isArray(r.assets)) return r; } catch (e) { /* ignore */ }
  return null;
}
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { toast('Could not save on this device. Free up storage.'); } }
S = load() || { assets: seedAssets(), sel: [], banner: true, settings: { site: 'Malambwe', company: 'GoCongo', title: 'Fleet Asset Register Report', prepared: '', remarks: '', all: false } };
S.settings = Object.assign({ site: 'Malambwe', company: '', title: 'Fleet Asset Register Report', prepared: '', remarks: '', all: false }, S.settings || {});
S.sel = S.sel || [];
S.tomb = S.tomb || [];
if (!load()) save();

const faultsOf = a => Object.entries(a.checks || {}).filter(([, v]) => v.s === 'fault').map(([k, v]) => ({ item: k, note: v.n || '' }));
const quickLine = a => { const f = faultsOf(a), n = (a.notes || '').trim().replace(/\s*\n\s*/g, ' '); const iss = [...f.map(x => x.item + (x.note ? ' (' + x.note + ')' : '')), n ? 'Note: ' + n : ''].filter(Boolean); return { id: [a.gcfNo, a.internalNo].filter(Boolean).join(' / ') || '-', plate: a.plate || '-', status: a.status, iss: iss.join('; ') }; };
function ctState(a) {
  const d = daysTo(a.ctExpiry);
  if (d === null) return { k: 'none', cls: 'bad', txt: 'No CT on file', d };
  if (d < 0) return { k: 'expired', cls: 'bad', txt: `CT expired ${-d} d ago`, d };
  if (d <= 30) return { k: 'soon', cls: 'warn', txt: `CT expires in ${d} d`, d };
  return { k: 'valid', cls: 'ok', txt: `CT valid ${d} d`, d };
}


/* ---------- site verification (audit) ---------- */
const AUDIT = {
  ok: { label: 'Verified & compliant', cls: 'ok', def: 'Sighted on site, GCF number sticker applied, COF valid' },
  action: { label: 'Verified, action needed', cls: 'warn', def: 'Sighted on site, but GCF number sticker missing or COF expired or missing' },
  unrecorded: { label: 'Unrecorded asset', cls: 'info', def: 'On site, missing from the Excel register' },
  ghost: { label: 'Unaccounted / ghost record', cls: 'bad', def: 'On the Excel register, not sighted on site' },
};
const GHOST_REASONS = ['Out on long-haul / field deployment', 'In external repair', 'Disposed of, register not updated', 'Not found, reason unknown'];
function auditOf(a) {
  const ct = ctState(a).k, ctOk = ct === 'valid' || ct === 'soon';
  const issues = []; if (!a.sticker) issues.push('GCF sticker missing'); if (!ctOk) issues.push(ct === 'expired' ? 'COF expired' : 'COF missing'); else if (a.ctConfirmed === false) issues.push('CT registered, not yet confirmed (sticker and sighting)');
  if (a.unrecorded) return { k: 'unrecorded', issues };
  if (!a.sighted) return { k: 'ghost', issues: [] };
  return { k: issues.length ? 'action' : 'ok', issues };
}
function auditCounts(list) { const c = { ok: 0, action: 0, unrecorded: 0, ghost: 0 }; list.forEach(a => c[auditOf(a).k]++); return c; }

/* ---------- navigation ---------- */
let current = 'register';
const canEdit = () => ['office', 'admin'].includes(roleOf());
function applyRole() {
  const r = roleOf(), b = document.body;
  b.classList.toggle('r-view', !!auth && r === 'viewer');
  b.classList.toggle('r-disp', !!auth && r === 'dispatcher');
  b.classList.toggle('r-none', !!auth && !['admin', 'office', 'dispatcher', 'viewer'].includes(r));
  const lab = { admin: 'Admin', office: 'Office', dispatcher: 'Dispatcher', viewer: 'Viewer' }[r];
  const el = $('#siteLine'); if (el && lab && !el.textContent.includes(' · ' + lab)) el.textContent += ' · ' + lab;
}
function go(view) {
  current = view; applyRole();
  $$('.view').forEach(v => v.hidden = v.id !== 'view-' + view);
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.go === view));
  if (view === 'register') renderRegister();
  if (view === 'report') renderReport();
  if (view === 'data') renderSync();
  if (view === 'docs') renderDocs();
  if (view === 'form' && !draft) openForm(null);
  if (window.AR && AR.onView) AR.onView(view);
  window.scrollTo(0, 0);
}
$('#addAsset').onclick = () => { if (!canEdit()) return toast('Your role cannot add assets.'); draft = null; go('form'); };
$$('.tabs button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.go === 'form') draft = null;
  go(b.dataset.go);
}));

/* ---------- register ---------- */
const wide = window.matchMedia('(min-width: 720px)');
const ui = { view: (() => { try { return localStorage.getItem('assetRegister.view') || (window.innerWidth >= 1000 ? 'table' : 'cards'); } catch (e) { return 'cards'; } })(), cat: 'All', status: 'All', q: '', site: 'All', dept: 'All', notes: 'All', faultsOnly: false, audit: 'All' };
function filtered() {
  const q = ui.q.trim().toLowerCase();
  return S.assets.filter(a => {
    if (ui.cat !== 'All' && a.cat !== ui.cat) return false;
    if (ui.audit !== 'All' && auditOf(a).k !== ui.audit) return false;
    if (ui.status === '__dup') { if (!dupIds.has(a.id)) return false; }
    else if (ui.status === '__faults') { if (!faultsOf(a).length) return false; }
    else if (ui.status === '__ct') { if (!['none', 'expired', 'soon'].includes(ctState(a).k)) return false; }
    else if (ui.status !== 'All' && a.status !== ui.status) return false;
    if (ui.site !== 'All' && (a.site || '') !== ui.site) return false;
    if (ui.dept !== 'All' && (a.dept || '') !== ui.dept) return false;
    if (ui.notes === 'with' && !(a.notes || '').trim()) return false;
    if (ui.notes === 'without' && (a.notes || '').trim()) return false;
    if (q && ![a.gcfNo, a.internalNo, a.plate, a.vin, a.description, a.custodian, a.site, a.dept, a.ctNo, a.notes].join(' ').toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || (a.internalNo || a.gcfNo).localeCompare(b.internalNo || b.gcfNo, undefined, { numeric: true }));
}

function renderRegister() {
  computeDups();
  $('#siteLine').textContent = [S.settings.company, S.settings.site].filter(Boolean).join(' · ') || 'Trucks · Light vehicles · Trailers'; if (typeof APP_VERSION !== 'undefined') $('#siteLine').textContent += ' · ' + APP_VERSION;
  $('#banner').innerHTML = S.banner ? `<div class="banner"><span>Loaded ${SEED.length} vehicles from your Control Technique sheet. Check plates against the originals, or use Data, Import to load your own file.</span><button class="link" id="bannerClose">Dismiss</button></div>` : '';
  if (dupIds.size) { $('#banner').innerHTML += `<div class="banner dupban"><span><b>${dupIds.size} assets share a reference number</b> (GCF no, internal no or plate). Fix them so each reference is used once.</span><button class="link" id="showDup">Show them</button></div>`; $('#showDup').onclick = () => { ui.status = '__dup'; ui.cat = 'All'; renderRegister(); }; }
  { const tp = tidyPlan(); if (tp.length) { $('#banner').innerHTML += `<div class="banner"><span>${tp.length} assets do not follow the numbering format (GCF nn or GC nn, TRU-nn, LV-nn, TR-nn).</span><button class="link" id="tidyBtn">Review and fix</button></div>`; $('#tidyBtn').onclick = openTidy; } }
  if ($('#ctBtn')) { $('#ctBtn').textContent = 'Register CT certificate' + (ctPending().length ? ` (${ctPending().length} to confirm)` : ''); $('#ctBtn').onclick = () => openCtReg(''); }
  const bc = $('#bannerClose'); if (bc) bc.onclick = () => { S.banner = false; save(); renderRegister(); };

  const A = S.assets;
  const ok = A.filter(a => a.status === 'Operational').length;
  const down = A.filter(a => ['Grounded', 'Awaiting parts', 'In workshop'].includes(a.status)).length;
  const faults = A.reduce((n, a) => n + faultsOf(a).length, 0);
  const ctBad = A.filter(a => ['none', 'expired', 'soon'].includes(ctState(a).k)).length;
  $('#tiles').innerHTML = [
    ['', A.length, 'Assets'], ['good', ok, 'Operational'], ['bad', down, 'Down or in workshop'], ['warn', faults, 'Open faults'], ['bad', ctBad, 'CT missing or due']
  ].map(t => `<div class="tile ${t[0]}"><b>${t[1]}</b><span>${t[2]}</span></div>`).join('');

  const ac = auditCounts(S.assets);
  $('#auditTiles').innerHTML = ['ok', 'action', 'unrecorded', 'ghost'].map(k => `<button class="atile ${AUDIT[k].cls} ${ui.audit === k ? 'on' : ''}" data-aud="${k}"><b>${ac[k]}</b><span>${AUDIT[k].label}</span></button>`).join('');
  $$('#auditTiles .atile').forEach(b => b.onclick = () => { ui.audit = ui.audit === b.dataset.aud ? 'All' : b.dataset.aud; renderRegister(); });
  $('#catChips').innerHTML = ['All', ...CATS].map(c => {
    const n = c === 'All' ? A.length : A.filter(a => a.cat === c).length;
    return `<button class="chip ${ui.cat === c ? 'on' : ''}" data-cat="${c}">${c} (${n})</button>`;
  }).join('');
  $$('#catChips .chip').forEach(b => b.onclick = () => { ui.cat = b.dataset.cat; renderRegister(); });

  const sf = $('#statusFilter');
  sf.innerHTML = [['All', 'All statuses'], ...STATUSES.map(s => [s, s]), ['__faults', 'Has open faults'], ['__ct', 'CT missing, expired or due'], ['__dup', 'Duplicate references']]
    .map(([v, l]) => `<option value="${esc(v)}" ${ui.status === v ? 'selected' : ''}>${esc(l)}</option>`).join('');

  const uniq = k => [...new Set(S.assets.map(a => (a[k] || '').trim()).filter(Boolean))].sort();
  const sel = (id, label, cur, opts) => `<select id="${id}" aria-label="${label}"><option value="All">${label}: all</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  $('#moreFilters').innerHTML = sel('fSite', 'Site', ui.site, uniq('site').map(x => [x, x])) + sel('fDept', 'Department', ui.dept, uniq('dept').map(x => [x, x])) + sel('fNotes', 'Notes', ui.notes, [['with', 'With notes'], ['without', 'Without notes']])
    + (ui.site !== 'All' || ui.dept !== 'All' || ui.notes !== 'All' || ui.audit !== 'All' || ui.status !== 'All' || ui.cat !== 'All' || ui.q ? '<button class="link" id="fClear">Clear all filters</button>' : '');
  $('#fSite').onchange = e => { ui.site = e.target.value; renderRegister(); };
  $('#fDept').onchange = e => { ui.dept = e.target.value; renderRegister(); };
  $('#fNotes').onchange = e => { ui.notes = e.target.value; renderRegister(); };
  if ($('#fClear')) $('#fClear').onclick = () => { Object.assign(ui, { cat: 'All', status: 'All', q: '', site: 'All', dept: 'All', notes: 'All', audit: 'All' }); $('#q').value = ''; renderRegister(); };
  const list = filtered();
  $('#countLine').textContent = `${list.length} shown · ${S.sel.length} selected for report`;
  $('#bulk').hidden = !S.sel.length;
  const tbl = wide.matches && ui.view === 'table';
  $$('#vSwitch button').forEach(b => b.classList.toggle('on', b.dataset.v === (tbl ? 'table' : 'cards')));
  $('#list').className = tbl ? 'list tview' : 'list';
  $('#hScroll').hidden = !tbl;
  $('#list').innerHTML = !list.length ? `<div class="empty">No assets match. Tap Add asset to register one.</div>` : tbl ? tableHTML(list) : list.map(cardHTML).join('');
}
function tableHTML(list) {
  const rows = list.map(a => {
    const au = auditOf(a), f = faultsOf(a).length, ct = ctState(a), cls = STATUS_CLASS[a.status] || 'mute';
    const issues = au.k === 'ghost' ? (a.unaccReason || '') : au.issues.join(', ');
    return `<tr class="s-${cls}" data-edit="${a.id}">
      <td class="c-pick"><input type="checkbox" data-pick="${a.id}" ${S.sel.includes(a.id) ? 'checked' : ''} aria-label="Include ${esc(idLabel(a))} in report"></td>
      <td class="c-id"><b>${esc(idLabel(a))}</b></td>
      <td>${a.plate ? `<span class="plate">${esc(a.plate)}</span>` : ''}</td>
      <td>${esc(a.cat)}</td>
      <td class="c-desc" title="${esc(a.description || '')}">${esc(a.description || '')}</td>
      <td>${esc([a.site, a.dept].filter(Boolean).join(' / '))}</td>
      <td><span class="pill ${cls}">${esc(a.status)}</span></td>
      <td><span class="pill ${ct.cls}">${esc(ct.txt.replace('CT ', ''))}</span></td>
      <td>${f ? `<span class="pill bad">${f}</span>` : '<span class="muted">0</span>'}${dupIds.has(a.id) ? ' <span class="pill bad">DUP</span>' : ''}</td>
      <td><span class="pill ${AUDIT[au.k].cls}" title="${esc(issues)}">${esc(AUDIT[au.k].label)}</span></td>
      <td class="c-q"><button class="qbtn ${a.sighted || a.unrecorded ? 'on' : ''}" data-q="sighted" data-id="${a.id}" ${a.unrecorded ? 'disabled' : ''}>${a.sighted || a.unrecorded ? '&#10003;' : ''} Sighted</button><button class="qbtn ${a.sticker ? 'on' : ''}" data-q="sticker" data-id="${a.id}">${a.sticker ? '&#10003;' : ''} Sticker</button><button class="qbtn" data-wa="${a.id}" title="Send this asset on WhatsApp">WhatsApp</button></td>
    </tr>`;
  }).join('');
  return `<div class="tblwrap"><table class="atbl"><thead><tr><th></th><th>Asset</th><th>Plate</th><th>Type</th><th>Description</th><th>Site / dept</th><th>Status</th><th>CT</th><th>Faults</th><th>Site check</th><th>Quick</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
$('#hScroll').addEventListener('click', e => { const b = e.target.closest('[data-h]'), w = $('.tblwrap'); if (b && w) w.scrollBy({ left: +b.dataset.h * 360, behavior: 'smooth' }); });
$('#vSwitch').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; ui.view = b.dataset.v; try { localStorage.setItem('assetRegister.view', ui.view); } catch (x) {} renderRegister(); });
(wide.addEventListener ? wide.addEventListener('change', () => renderRegister()) : 0);
function cardHTML(a) {
  const au = auditOf(a);
  const f = faultsOf(a).length, ct = ctState(a), cls = STATUS_CLASS[a.status] || 'mute';
  return `<div class="card s-${cls}">
    <div class="pick"><input type="checkbox" data-pick="${a.id}" ${S.sel.includes(a.id) ? 'checked' : ''} aria-label="Include ${esc(idLabel(a))} in report"></div>
    <button class="card-body" data-edit="${a.id}">
      <span class="card-title"><b>${esc(idLabel(a))}</b>${a.plate ? `<span class="plate">${esc(a.plate)}</span>` : ''}</span>
      <span class="card-desc">${esc(a.cat)}${a.description ? ' · ' + esc(a.description) : ''}${a.site || a.dept ? ' · ' + esc([a.site, a.dept].filter(Boolean).join(' / ')) : ''}</span>
      ${(a.notes || '').trim() ? `<span class="card-notes"><b>Notes:</b> ${esc(a.notes.trim())}</span>` : ''}
      <span class="badges">
        <span class="pill ${cls}">${esc(a.status)}</span>
        <span class="pill ${ct.cls}">${esc(ct.txt)}</span>
        ${f ? `<span class="pill bad">${f} fault${f > 1 ? 's' : ''}</span>` : ''}
        ${dupIds.has(a.id) ? '<span class="pill bad">DUPLICATE</span>' : ''}
        <span class="pill ${AUDIT[au.k].cls}">${esc(AUDIT[au.k].label)}</span>
      </span>
      ${au.issues.length && au.k !== 'ghost' ? `<span class="card-desc t-warn">${esc(au.issues.join(', '))}</span>` : ''}
      ${au.k === 'ghost' && a.unaccReason ? `<span class="card-desc">${esc(a.unaccReason)}</span>` : ''}
    </button>
    <div class="quick"><button class="qbtn ${a.sighted || a.unrecorded ? 'on' : ''}" data-q="sighted" data-id="${a.id}" ${a.unrecorded ? 'disabled' : ''}>${a.sighted || a.unrecorded ? '&#10003; Sighted' : 'Sighted?'}</button><button class="qbtn ${a.sticker ? 'on' : ''}" data-q="sticker" data-id="${a.id}">${a.sticker ? '&#10003; GCF sticker' : 'GCF sticker?'}</button><button class="qbtn" data-wa="${a.id}">WhatsApp</button></div></div>`;
}
$('#q').addEventListener('input', e => { ui.q = e.target.value; const keep = e.target.selectionStart; renderRegister(); const q = $('#q'); q.focus(); q.setSelectionRange(keep, keep); });
$('#statusFilter').addEventListener('change', e => { ui.status = e.target.value; renderRegister(); });
$('#list').addEventListener('click', e => {
  const wa = e.target.closest('[data-wa]'); if (wa) { const a = S.assets.find(x => x.id === wa.dataset.wa); if (a) sendOne(a); return; }
  const q = e.target.closest('[data-q]');
  if (q) {
    const a = S.assets.find(x => x.id === q.dataset.id); if (!a) return;
    if (q.dataset.q === 'sighted') { a.sighted = !a.sighted; a.sightedDate = a.sighted ? todayISO() : ''; }
    else a.sticker = !a.sticker;
    a.updated = new Date().toISOString(); save(); scheduleSync(); renderRegister(); return;
  }
  if (e.target.closest('[data-pick], .c-pick')) return;
  const ed = e.target.closest('[data-edit]'); if (ed) { askOpen(ed.dataset.edit); return; }
});
$('#list').addEventListener('change', e => {
  const p = e.target.dataset.pick; if (!p) return;
  S.sel = e.target.checked ? [...new Set([...S.sel, p])] : S.sel.filter(x => x !== p);
  save(); $('#countLine').textContent = `${filtered().length} shown · ${S.sel.length} selected for report`; $('#bulk').hidden = !S.sel.length;
});
$('#bulkDel').onclick = () => {
  const ids = S.assets.filter(a => S.sel.includes(a.id)).map(a => a.id);
  if (!ids.length) return;
  if (!confirm(`Delete ${ids.length} asset${ids.length === 1 ? '' : 's'} from this phone and the cloud? This cannot be undone.`)) return;
  const now = new Date().toISOString();
  ids.forEach(id => S.tomb.push({ id, t: now }));
  S.assets = S.assets.filter(a => !ids.includes(a.id)); S.sel = [];
  save(); scheduleSync(); renderRegister(); toast(`${ids.length} deleted`);
};
$('#bulkBtn').onclick = () => {
  const cat = $('#bulkCat').value, now = new Date().toISOString();
  const n = S.assets.filter(a => S.sel.includes(a.id)).map(a => { a.cat = cat; a.checks = {}; a.updated = now; }).length;
  save(); scheduleSync(); renderRegister(); toast(`${n} asset${n === 1 ? '' : 's'} set to ${cat}`);
};
$('#selAll').onclick = () => { S.sel = [...new Set([...S.sel, ...filtered().map(a => a.id)])]; save(); renderRegister(); };
$('#selNone').onclick = () => { S.sel = []; save(); renderRegister(); };

/* ---------- add / edit ---------- */
let draft = null, editing = false;
function fillSelect(el, opts, val) { el.innerHTML = opts.map(o => `<option value="${esc(o)}" ${o === val ? 'selected' : ''}>${esc(o || 'Not set')}</option>`).join(''); }

function openForm(id, ro) {
  const ex = id && S.assets.find(a => a.id === id);
  editing = !!ex;
  draft = ex ? JSON.parse(JSON.stringify(ex)) : blank();
  current = 'form';
  $$('.view').forEach(v => v.hidden = v.id !== 'view-form');
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.go === 'form'));
  $('#formTitle').textContent = ro ? 'View ' + idLabel(draft) : editing ? 'Edit ' + idLabel(draft) : 'Add asset';
  $('#delBtn').hidden = !editing; $('#waBtn').hidden = !editing;
  $('#saveAdd').hidden = editing;
  fillSelect($('#f-cat'), CATS, draft.cat);
  fillSelect($('#f-status'), STATUSES, draft.status);
  fillSelect($('#f-ctDoc'), [...new Set([...DOC_STATUSES, draft.ctDoc])], draft.ctDoc);
  $$('#form [data-f]').forEach(el => {
    if (el.tagName === 'SELECT') return;
    if (el.type === 'checkbox') el.checked = !!draft[el.dataset.f]; else el.value = draft[el.dataset.f] ?? '';
  });
  fillSelect($('#f-unaccReason'), ['', ...GHOST_REASONS], draft.unaccReason || ''); auditHint();
  fillRefInputs(); renderChecklist(); ctHint(); { const dn = $('#dupNote'); if (dn) { dn.hidden = true; dn.innerHTML = ''; } }
  const view = !!ro && editing;
  $$('#form input, #form select, #form textarea, #form button').forEach(e => { e.disabled = view; });
  const fa = $('#form .form-actions'); if (fa) fa.hidden = view;
  const rb = $('#roBar'); rb.hidden = !view;
  rb.innerHTML = view ? `<span>Viewing only. Nothing here can be changed.</span>${canEdit() ? '<button class="btn primary" id="roEdit" type="button">Edit details</button>' : ''}` : '';
  if (view && canEdit()) $('#roEdit').onclick = () => openForm(draft.id);
  window.scrollTo(0, 0);
}
function askOpen(id) {
  const a = S.assets.find(x => x.id === id); if (!a) return;
  if (!canEdit()) return openForm(id, true);
  openModal2(`<h3>${esc(idLabel(a))}${a.plate ? ' · ' + esc(a.plate) : ''}</h3><p class="muted">${esc(a.cat)}${a.description ? ' · ' + esc(a.description) : ''}</p>
    <div class="row"><button class="btn primary" id="askView" type="button">View details</button><button class="btn" id="askEdit" type="button">Edit details</button><button class="btn" id="askNo" type="button">Cancel</button></div>`);
  $('#askView').onclick = () => { closeModal(); openForm(id, true); };
  $('#askEdit').onclick = () => { closeModal(); openForm(id); };
  $('#askNo').onclick = closeModal;
}
function auditHint() { const au = auditOf(draft); $('#auditHint').innerHTML = `<span class="pill ${AUDIT[au.k].cls}">${esc(AUDIT[au.k].label)}</span> ${esc(AUDIT[au.k].def)}${au.issues.length && au.k !== 'ghost' ? '. Needs: ' + esc(au.issues.join(', ')) : ''}`; }
function ctHint() {
  const c = ctState(draft);
  $('#ctHint').innerHTML = draft.ctExpiry ? `<span class="pill ${c.cls}">${esc(c.txt)}</span>` : 'No expiry date entered.';
}
function renderChecklist() {
  const items = CHECKS[draft.cat] || [];
  $('#checklist').innerHTML = items.map(k => {
    const v = draft.checks[k] || {}, s = v.s || '';
    return `<div class="chk" data-k="${esc(k)}"><span>${esc(k)}</span>
      <div class="seg" role="group" aria-label="${esc(k)}">
        <button type="button" data-s="ok" class="ok ${s === 'ok' ? 'on' : ''}">OK</button>
        <button type="button" data-s="fault" class="fault ${s === 'fault' ? 'on' : ''}">Fault</button>
        <button type="button" data-s="na" class="na ${s === 'na' ? 'on' : ''}">N/A</button>
      </div>
      ${s === 'fault' ? `<input class="fnote" data-fn placeholder="Describe the fault" value="${esc(v.n || '')}">` : ''}</div>`;
  }).join('');
}
$('#checklist').addEventListener('click', e => {
  const b = e.target.closest('[data-s]'); if (!b) return;
  const k = b.closest('.chk').dataset.k, cur = draft.checks[k] || {};
  if (cur.s === b.dataset.s) delete draft.checks[k]; else draft.checks[k] = { s: b.dataset.s, n: cur.n || '' };
  renderChecklist();
});
$('#checklist').addEventListener('input', e => {
  if (!e.target.matches('[data-fn]')) return;
  const k = e.target.closest('.chk').dataset.k; if (draft.checks[k]) draft.checks[k].n = e.target.value;
});
$('#allOk').onclick = () => { (CHECKS[draft.cat] || []).forEach(k => { if (!draft.checks[k]) draft.checks[k] = { s: 'ok', n: '' }; }); renderChecklist(); };
$('#form').addEventListener('input', e => {
  const f = e.target.dataset.f; if (!f) return;
  draft[f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (f === 'ctExpiry') ctHint();
  if (f === 'sighted') { draft.sightedDate = draft.sighted ? (draft.sightedDate || todayISO()) : ''; $('#f-sightedDate').value = draft.sightedDate; }
  if (f === 'unrecorded' && draft.unrecorded) { draft.sighted = true; $('#f-sighted').checked = true; draft.sightedDate = draft.sightedDate || todayISO(); $('#f-sightedDate').value = draft.sightedDate; }
  if (['sighted', 'sticker', 'unrecorded', 'ctExpiry', 'unaccReason', 'sightedDate'].includes(f)) auditHint();
});
const GCF_BASE = ['GCF', 'GC', 'GVR'], INT_BASE = ['TRU', 'LV', 'TR'];
function fillSel(sel, base, val) {
  sel.innerHTML = [['', '(none)'], ...base.map(x => [x, x])].concat(val && !base.includes(val) ? [[val, val]] : []).map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  sel.value = val;
}
function fillRefInputs() {
  const g = parseRef(draft.gcfNo), i = parseRef(draft.internalNo);
  fillSel($('#f-gcfPre'), GCF_BASE, g ? g.p : (draft.gcfNo ? '' : 'GCF')); $('#f-gcfNum').value = g ? g.d : (draft.gcfNo || '');
  fillSel($('#f-intPre'), INT_BASE, i ? i.p : (draft.internalNo ? '' : PREFIX[draft.cat])); $('#f-intNum').value = i ? i.d : (draft.internalNo || '');
}
function composeRefs() {
  let gn = $('#f-gcfNum').value.trim(), gp = $('#f-gcfPre').value;
  const typed = parseRef(gn); if (typed && gn !== typed.d) { gn = typed.d; if (GCF_BASE.includes(typed.p)) { gp = typed.p; $('#f-gcfPre').value = gp; } $('#f-gcfNum').value = gn; }
  draft.gcfNo = gn ? (gp ? gp + ' ' + gn : gn) : '';
  let n = $('#f-intNum').value.trim(), ip = $('#f-intPre').value;
  const ti = parseRef(n); if (ti && n !== ti.d) { n = ti.d; if (INT_BASE.includes(ti.p)) { ip = ti.p; $('#f-intPre').value = ip; } $('#f-intNum').value = n; }
  draft.internalNo = n ? (ip ? ip + '-' + (/^\d+$/.test(n) && n.length < 2 ? n.padStart(2, '0') : n) : n) : '';
}
['#f-gcfPre', '#f-gcfNum', '#f-intPre', '#f-intNum'].forEach(id => { const el = $(id); const h = () => { composeRefs(); showDupLive(conflictsOf(draft)); }; el.addEventListener('input', h); el.addEventListener('change', h); });
$('#form').addEventListener('change', e => {
  if (e.target.id === 'f-cat') { draft.cat = e.target.value; draft.checks = {}; renderChecklist(); if (!editing) { fillSel($('#f-intPre'), INT_BASE, PREFIX[draft.cat]); composeRefs(); showDupLive(conflictsOf(draft)); } }
});



/* ---------- preset reference numbers ---------- */
const PREFIX = { 'Truck': 'TRU', 'Light vehicle': 'LV', 'Trailer': 'TR' };
const parseRef = v => { const m = String(v || '').trim().toUpperCase().match(/^([A-Z]+)[\s-]*0*(\d+)$/); return m ? { p: m[1], n: +m[2], d: m[0].replace(/^[A-Z]+[\s-]*/, '') } : null; };
const fmtInternal = (cat, n) => (PREFIX[cat] || 'TRU') + '-' + String(n).padStart(2, '0');
const fmtGcf = (n, d, pre) => (pre || 'GCF') + ' ' + (d || n);
const GCF_PREFIXES = ['GCF', 'GC', 'GVR'];
function nextNum(kind, cat, skipId, pre) {
  let max = 0;
  S.assets.forEach(a => {
    if (a.id === skipId) return;
    const r = parseRef(kind === 'gcf' ? a.gcfNo : a.internalNo);
    if (!r) return;
    if (kind === 'gcf' ? r.p === (pre || 'GCF') : r.p === PREFIX[cat]) max = Math.max(max, r.n);
  });
  let n = max + 1;
  const used = new Set(S.assets.filter(a => a.id !== skipId).flatMap(a => [a.gcfNo, a.internalNo, a.plate].map(normRef)));
  while (used.has(normRef(kind === 'gcf' ? fmtGcf(n, null, pre) : fmtInternal(cat, n)))) n++;
  return n;
}

/* ---------- tidy existing reference numbers ---------- */
function tidyPlan() {
  const plan = [], taken = new Set(S.assets.flatMap(a => [a.gcfNo, a.internalNo, a.plate].map(normRef)).filter(Boolean));
  const pend = new Map(); // numbers reserved during this plan per prefix
  const free = (cat, n) => { const k = normRef(fmtInternal(cat, n)); return !taken.has(k); };
  S.assets.forEach(a => {
    const ch = {};
    const g = parseRef(a.gcfNo);
    if (g && GCF_PREFIXES.includes(g.p)) {
      const v = fmtGcf(g.n, g.d, g.p);
      if (v !== a.gcfNo) {
        const clash = S.assets.find(o => o !== a && [o.gcfNo, o.internalNo, o.plate].map(normRef).includes(normRef(v)));
        if (clash) ch.blocked = `${a.gcfNo} would become ${v}, which ${idLabel(clash)} already uses. Fix it by hand.`; else ch.gcfNo = v;
      }
    }
    const r = parseRef(a.internalNo);
    if (r) {
      const want = PREFIX[a.cat];
      if (r.p === want) { const v = fmtInternal(a.cat, r.n); if (v !== a.internalNo) ch.internalNo = v; }
      else if (['TRU', 'TRL', 'TR', 'LV'].includes(r.p)) {
        // wrong prefix for the category (for example a trailer numbered TRU 21): keep the number when free, else take the next free one
        let n = r.n; taken.delete(normRef(a.internalNo));
        if (!free(a.cat, n)) { n = nextNum('int', a.cat, a.id); while (!free(a.cat, n) || (pend.get(want) || new Set()).has(n)) n++; }
        (pend.get(want) || pend.set(want, new Set()).get(want)).add(n);
        ch.internalNo = fmtInternal(a.cat, n); taken.add(normRef(ch.internalNo));
      }
    }
    if (ch.gcfNo || ch.internalNo || ch.blocked) plan.push({ a, ch });
  });
  return plan;
}
function openTidy() {
  const plan = tidyPlan();
  if (!plan.length) return toast('All reference numbers already follow the format.');
  openModal2(`<h3>Tidy reference numbers</h3><div class="muted">Format: GCF nn or GC nn, TRU-nn for trucks, LV-nn for light vehicles, TR-nn for trailers. Untick any change you do not want.</div>
    <div class="implist">${plan.map((p, i) => `<label class="chk"><input type="checkbox" data-t="${i}" ${p.ch.gcfNo || p.ch.internalNo ? 'checked' : 'disabled'}> <span><b>${esc(p.a.description || p.a.plate || p.a.cat)}</b> (${esc(p.a.cat)})<br>${p.ch.blocked ? `<span class="t-bad">${esc(p.ch.blocked)}</span><br>` : ''}${p.ch.gcfNo ? `GCF: ${esc(p.a.gcfNo)} &rarr; <b>${esc(p.ch.gcfNo)}</b><br>` : ''}${p.ch.internalNo ? `Internal: ${esc(p.a.internalNo)} &rarr; <b>${esc(p.ch.internalNo)}</b>` : ''}</span></label>`).join('')}</div>
    <div class="row"><button class="btn primary" id="tOk">Apply selected</button><button class="btn" id="tNo">Cancel</button></div>`);
  $('#tNo').onclick = closeModal;
  $('#tOk').onclick = () => {
    const now = new Date().toISOString(); let n = 0;
    $$('[data-t]', $('#modal')).forEach(b => { if (!b.checked) return; const p = plan[+b.dataset.t]; if (p.ch.gcfNo) p.a.gcfNo = p.ch.gcfNo; if (p.ch.internalNo) p.a.internalNo = p.ch.internalNo; p.a.updated = now; n++; });
    save(); scheduleSync(); closeModal(); toast(`${n} assets updated`); go('register');
  };
}
function openModal2(html) { const m = $('#modal'); m.innerHTML = '<div class="box">' + html + '</div>'; m.hidden = false; }


/* ---------- register CT certificates by reg number ---------- */
const ctPending = () => S.assets.filter(a => a.ctConfirmed === false && a.ctExpiry);
function openCtReg(keepQ) {
  openModal2(`<h3>Register CT certificate</h3>
    <label>Registration, GCF or internal number<input id="cq" autocomplete="off" autocapitalize="characters" placeholder="e.g. ABC 1234 or GCF 20" value="${esc(keepQ || '')}"></label>
    <div id="cres" class="implist"></div><div id="cform"></div>
    ${ctPending().length ? `<div class="banner"><span><b>${ctPending().length}</b> awaiting confirmation</span><button class="link" id="cpend">Show</button></div>` : ''}
    <div class="row"><button class="btn" id="cdone">Close</button></div>`);
  if ($('#cpend')) $('#cpend').onclick = () => { $('#cq').value = ''; showPending(); };
  $('#cdone').onclick = closeModal;
  let pick = null;
  const showPending = () => {
    pick = null; $('#cform').innerHTML = '';
    $('#cres').innerHTML = ctPending().map(a => `<button type="button" class="chip ctpick" data-id="${a.id}" style="display:block;width:100%;text-align:left;margin:4px 0"><b>${esc(a.plate || '(no plate)')}</b> ${esc(idLabel(a))} ${esc(a.description || '')}<br><span class="t-warn">CT ${esc(a.ctNo || '')} expires ${esc(fmtDate(a.ctExpiry))}, not confirmed</span></button>`).join('') || '<div class="muted">Nothing waiting.</div>';
    $$('.ctpick', $('#cres')).forEach(b => b.onclick = () => choose(S.assets.find(a => a.id === b.dataset.id)));
  };
  const find = () => {
    const q = normRef($('#cq').value); pick = null; $('#cform').innerHTML = '';
    if (q.length < 2) { $('#cres').innerHTML = '<div class="muted">Type at least 2 characters of the reg number.</div>'; return; }
    const hits = S.assets.filter(a => [a.plate, a.gcfNo, a.internalNo].some(v => normRef(v).includes(q))).sort((a, b) => (normRef(a.plate) === q ? 0 : 1) - (normRef(b.plate) === q ? 0 : 1)).slice(0, 8);
    $('#cres').innerHTML = hits.length ? hits.map(a => { const c = ctState(a); return `<button type="button" class="chip ctpick" data-id="${a.id}" style="display:block;width:100%;text-align:left;margin:4px 0"><b>${esc(a.plate || '(no plate)')}</b> ${esc(idLabel(a))} ${esc(a.description || '')}<br><span class="t-${c.cls}">${esc(c.txt)}${a.ctExpiry ? ' (' + esc(fmtDate(a.ctExpiry)) + ')' : ''}</span></button>`; }).join('') : '<div class="t-bad">No asset matches. Add it in the register first.</div>';
    $$('.ctpick', $('#cres')).forEach(b => b.onclick = () => choose(S.assets.find(a => a.id === b.dataset.id)));
    if (hits.length === 1 && normRef(hits[0].plate) === q) choose(hits[0]);
  };
  const choose = a => {
    pick = a;
    $('#cres').innerHTML = `<div class="banner"><span><b>${esc(a.plate || idLabel(a))}</b> ${esc(idLabel(a))} ${esc(a.description || '')}</span><button class="link" id="cchg">Change</button></div>`;
    $('#cchg').onclick = () => { $('#cq').focus(); find(); };
    $('#cform').innerHTML = `<label>CT certificate number<input id="cno" value="${esc(a.ctNo || '')}"></label>
      <label>Issue date<input id="ciss" type="date" value="${esc(a.ctIssue || '')}"></label>
      <label>Expiry date<input id="cexp" type="date" value="${esc(a.ctExpiry || '')}"></label>
      <label class="chk"><input type="checkbox" id="cstk" ${a.ctSticker ? 'checked' : ''}> CT sticker stuck on the vehicle</label>
      <label class="chk"><input type="checkbox" id="csig" ${a.sighted ? 'checked' : ''}> Vehicle sighted on site</label>
      <div class="row"><button class="btn primary" id="cok">Confirm and save</button><button class="btn" id="clater">Save, confirm later</button></div>`;
    const commit = confirmed => {
      const exp = $('#cexp').value; if (!exp) return toast('Enter the expiry date on the certificate');
      const iss = $('#ciss').value; if (iss && iss > exp) return toast('Issue date is after the expiry date');
      a.ctNo = $('#cno').value.trim(); a.ctIssue = iss; a.ctExpiry = exp; a.ctConfirmed = confirmed;
      if (confirmed) { a.ctSticker = $('#cstk').checked; if ($('#csig').checked && !a.sighted) { a.sighted = true; a.sightedDate = todayISO(); } a.ctConfirmedDate = todayISO(); }
      a.updated = new Date().toISOString(); save(); scheduleSync(); renderRegister();
      toast(confirmed ? `CT confirmed for ${a.plate || idLabel(a)}` : `CT saved for ${a.plate || idLabel(a)}, confirm it later`); openCtReg('');
      setTimeout(() => { const q = $('#cq'); if (q) q.focus(); }, 50);
    };
    $('#cok').onclick = () => commit(true); $('#clater').onclick = () => commit(false);
  };
  $('#cq').oninput = find; find();
}

/* ---------- duplicate references ---------- */
const normRef = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const REF_FIELDS = [['gcfNo', 'GCF no'], ['internalNo', 'Internal no'], ['plate', 'Plate']];
// Conflicts for asset a against the others: the same reference used in any of GCF no, internal no or plate.
function conflictsOf(a, pool) {
  const out = [], mine = REF_FIELDS.map(([f, l]) => [f, l, normRef(a[f])]).filter(x => x[2]);
  mine.forEach(([f, l, v], i) => mine.slice(i + 1).forEach(([f2, l2, v2]) => { if (v === v2) out.push({ self: true, msg: `${l} and ${l2} are the same (${a[f]})` }); }));
  (pool || S.assets).forEach(o => {
    if (o.id === a.id) return;
    mine.forEach(([f, l, v]) => REF_FIELDS.forEach(([f2, l2]) => { if (normRef(o[f2]) === v) out.push({ other: o, msg: `${l} ${a[f]} is already used as ${l2} on ${idLabel(o)}${o.description ? ' (' + o.description + ')' : ''}` }); }));
  });
  return out;
}
let dupIds = new Set();
function computeDups() {
  dupIds = new Set();
  const seen = new Map();
  S.assets.forEach(a => REF_FIELDS.forEach(([f]) => { const v = normRef(a[f]); if (!v) return; if (!seen.has(v)) seen.set(v, new Set()); seen.get(v).add(a.id); }));
  seen.forEach(ids => { if (ids.size > 1) ids.forEach(id => dupIds.add(id)); });
  S.assets.forEach(a => { if (conflictsOf(a).some(c => c.self)) dupIds.add(a.id); });
}
function commit() {
  if (!(draft.gcfNo || draft.internalNo || draft.plate || draft.description)) { toast('Enter a GCF no, internal no, plate or description.'); return false; }
  if (faultsOf(draft).length && ['Operational', 'Not inspected'].includes(draft.status)) { draft.status = 'Running with defects'; toast('Status set to Running with defects because faults are logged.'); }
  { const r = parseRef(draft.internalNo); if (r && r.p === PREFIX[draft.cat]) draft.internalNo = fmtInternal(draft.cat, r.n); const g = parseRef(draft.gcfNo); if (g && GCF_PREFIXES.includes(g.p)) draft.gcfNo = fmtGcf(g.n, g.d, g.p); }
  const cf = conflictsOf(draft);
  if (cf.length) { showDup(cf); toast('Not saved: duplicate reference. See the note on the form.'); return false; }
  draft.updated = new Date().toISOString();
  const i = S.assets.findIndex(a => a.id === draft.id);
  if (i >= 0) S.assets[i] = draft; else S.assets.push(draft);
  save(); scheduleSync(); return true;
}

function showDup(cf) {
  let n = $('#dupNote');
  if (!n) { n = document.createElement('div'); n.id = 'dupNote'; n.className = 'dupnote'; $('#form').insertBefore(n, $('#form').firstChild); }
  n.hidden = !cf.length;
  n.innerHTML = cf.length ? `<b>Duplicate reference. This asset cannot be saved until it is fixed.</b><ul>${[...new Set(cf.map(c => c.msg))].map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '';
  if (cf.length) n.scrollIntoView({ block: 'center' });
}
$('#form').addEventListener('input', e => { if (e.target.matches && e.target.matches('[data-f=gcfNo],[data-f=internalNo],[data-f=plate]') && draft) { const t = Object.assign({}, draft, { [e.target.dataset.f]: e.target.value }); showDupLive(conflictsOf(t)); } });
function showDupLive(cf) { const n = $('#dupNote'); if (!cf.length && !n) return; showDup.call(null, cf); }
$('#form').addEventListener('submit', e => { e.preventDefault(); if (commit()) { toast('Asset saved'); draft = null; go('register'); } });
$('#saveAdd').onclick = () => { if (commit()) { toast('Saved. Add the next one.'); openForm(null); } };
$('#formCancel').onclick = () => { draft = null; go('register'); };
$('#waBtn').onclick = () => { if (draft) sendOne(draft); };
$('#delBtn').onclick = () => {
  if (!confirm('Delete ' + idLabel(draft) + '? This cannot be undone.')) return;
  S.tomb.push({ id: draft.id, t: new Date().toISOString() }); S.assets = S.assets.filter(a => a.id !== draft.id); S.sel = S.sel.filter(x => x !== draft.id); save(); scheduleSync(); draft = null; toast('Asset deleted'); go('register');
};

/* ---------- report ---------- */
function reportAssets() {
  const base = S.sel.length ? S.assets.filter(a => S.sel.includes(a.id)) : S.assets;
  return base.slice().sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || (a.internalNo || a.gcfNo).localeCompare(b.internalNo || b.gcfNo, undefined, { numeric: true }));
}
function repMeta() {
  const s = S.settings;
  return { title: s.title || 'Fleet Asset Register Report', company: s.company, site: s.site, date: s.date || todayISO(), prepared: s.prepared, remarks: s.remarks, all: !!s.all };
}

/* ---------- report types ---------- */
const RTYPES = {
  full: { label: 'Full report', title: 'Fleet Asset Register Report', sec: ['summary', 'verify', 'register', 'ct', 'docreg', 'faults', 'drivers', 'log', 'dispatch', 'recon', 'timers'] },
  status: { label: 'Asset status report', title: 'Asset Status Report', sec: ['summary', 'register', 'faults'] },
  compliance: { label: 'Compliance report', title: 'Fleet Compliance Report', sec: ['verify', 'ct', 'docreg', 'drivers', 'timers'] },
  quick: { label: 'Quick status list (WhatsApp)', title: 'Asset Status List', sec: ['quick'] },
  drivers: { label: 'Driver compliance report', title: 'Driver Compliance Report', sec: ['drivers'] },
  maint: { label: 'Incidents, servicing and repairs report', title: 'Incidents, Servicing and Repairs Report', sec: ['log'] },
  docs: { label: 'Document register report', title: 'Asset Document Register', sec: ['docreg'] },
  expiries: { label: 'CT and expiries report', title: 'CT and Document Expiry Report', sec: ['ct', 'timers'] },
  dispatch: { label: 'Dispatch report', title: 'Dispatch Report', sec: ['dispatch'] },
  recon: { label: 'Trip expenses and recon report', title: 'Trip Expenses and Reconciliation Report', sec: ['recon'] }
};
const rtype = () => RTYPES[S.settings.rtype] ? S.settings.rtype : 'full';
const secs = () => new Set(RTYPES[rtype()].sec);

function renderReport() {
  const m = repMeta();
  $$('[data-r]').forEach(el => { const k = el.dataset.r; if (el.type === 'checkbox') el.checked = !!S.settings[k]; else if (document.activeElement !== el) el.value = k === 'date' ? m.date : (S.settings[k] || ''); });
  if ($('#r-type')) { if (!$('#r-type').options.length) $('#r-type').innerHTML = Object.entries(RTYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join(''); $('#r-type').value = rtype(); }
  $('#repScope').textContent = S.sel.length ? `${S.sel.length} selected assets` : `All ${S.assets.length} assets`;
  $('#reportDoc').innerHTML = reportHTML();
}
if ($('#r-type')) $('#r-type').addEventListener('change', e => {
  const old = S.settings.title, defs = Object.values(RTYPES).map(t => t.title);
  S.settings.rtype = e.target.value;
  if (!old || defs.includes(old)) S.settings.title = RTYPES[e.target.value].title;
  save(); renderReport();
});
$$('[data-r]').forEach(el => el.addEventListener('input', () => {
  S.settings[el.dataset.r] = el.type === 'checkbox' ? el.checked : el.value; save();
  $('#reportDoc').innerHTML = reportHTML();
}));

function summary(list) {
  const c = { total: list.length, ok: 0, def: 0, down: 0, faults: 0, ctBad: 0 };
  list.forEach(a => {
    if (a.status === 'Operational' || a.status === 'Standby') c.ok++;
    else if (a.status === 'Running with defects') c.def++;
    else if (['Grounded', 'Awaiting parts', 'In workshop'].includes(a.status)) c.down++;
    c.faults += faultsOf(a).length;
    if (['none', 'expired'].includes(ctState(a).k)) c.ctBad++;
  });
  return c;
}


/* ---------- professional Excel (formatted, one tab per report) ---------- */
function loadScript(src) {
  return new Promise((res, rej) => { if (window.ExcelJS) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
}
const XL = { navy: 'FF14213D', navy2: 'FF1F3157', gold: 'FFB8892B', goldSoft: 'FFF3E9D2', zebra: 'FFF5F7FB', line: 'FFD5DAE3', white: 'FFFFFFFF',
  bad: ['FFFDE4E4', 'FF9B1C1C'], warn: ['FFFFF4D6', 'FF7A5200'], ok: ['FFE2F4E6', 'FF1E6B34'], info: ['FFE3ECF9', 'FF1F4E8C'] };
const XL_TABS = {
  'Maintenance log': ['Incidents, services, repairs and recoveries', 'FFC0392B'], 'Asset history': ['Per asset totals, cost, downtime and next service', 'FFC0392B'], 'Driver compliance': ['Licence, medical and training status per driver', 'FF2E7D4F'],
  'Dashboard': ['Summary of the register, CT and site verification', XL.navy], 'Trucks': ['Trucks: full register', 'FF2B5FA8'], 'Light vehicles': ['Light vehicles: full register', 'FF2B5FA8'], 'Trailers': ['Trailers: full register', 'FF2B5FA8'],
  'Site verification': ['Verified, action needed, unrecorded and ghost records', 'FFB8892B'], 'CT register': ['Controle Technique, one line per asset', 'FFB8892B'], 'Document register': ['Originals and copies held, one line per document', 'FF2E7D4F'], 'Open faults': ['Faults still open on each asset', 'FFB3261E'],
  'Weekly schedule': ['Dispatches planned for the selected week, with recon flags', 'FF2E7D4F'], 'Pre-dispatch checks': ['Readiness of each planned dispatch', 'FF2E7D4F'], 'Check results': ['Every vehicle and document check result', 'FF2E7D4F'],
  'Trip recon': ['Cash given, expenses, returned and variance per trip', 'FF6A3FA0'], 'Trip expenses': ['Every expense, with or without proof of payment', 'FF6A3FA0'], 'Trip notes': ['Notes captured on trips', 'FF6A3FA0'], 'Timers': ['Expiry timers for vehicles, trailers and drivers', 'FFA96A0B']
};
function xlTone(text) {
  const t = String(text).trim();
  if (/^(expired|no pop|not yet|no ct on file|no date|ghost|fail|grounded|awaiting parts|in workshop|declared with variance|not uploaded|missing|unrecorded|not on file)/i.test(t) || /^no$/i.test(t)) return XL.bad;
  if (/^(due|recon open|running with defects|action|not checked|registered, not confirmed|soon|expires|not inspected|standby)/i.test(t)) return XL.warn;
  if (/^(valid|ok|pass|yes|reconciled|operational|verified|compliant|with pop|on file|ready)/i.test(t)) return XL.ok;
  return null;
}
function xlSheet(ws, aoa, meta, title, sheetName) {
  const hdr = aoa[0] || [], n = Math.max(1, hdr.length);
  const lastCol = c => { let s = '', x = c; while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; };
  ws.properties.tabColor = { argb: (XL_TABS[sheetName] || [0, XL.navy])[1] };
  ws.mergeCells(1, 1, 1, n); const t = ws.getCell(1, 1); t.value = title + '  |  ' + sheetName;
  t.font = { name: 'Calibri', size: 15, bold: true, color: { argb: XL.white } }; t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy } }; t.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(1).height = 30;
  ws.mergeCells(2, 1, 2, n); const m = ws.getCell(2, 1); m.value = meta;
  m.font = { name: 'Calibri', size: 10, color: { argb: 'FF5B6577' } }; m.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.goldSoft } }; m.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(2).height = 18;
  ws.getRow(3).height = 6;
  const H = 4; hdr.forEach((h, i) => { const c = ws.getCell(H, i + 1); c.value = String(h); c.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: XL.white } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy2 } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; c.border = { bottom: { style: 'medium', color: { argb: XL.gold } } }; });
  ws.getRow(H).height = 30;
  const money = hdr.map(h => /amount|cash|expenses|variance|returned|total/i.test(h)), kmc = hdr.map(h => /\bkm\b|distance|weight|days left|^qty/i.test(h)), tonec = hdr.map(h => /status|result|flag|recon|pop|confirm|sticker|sighted|^ct\b|ct expiry|valid|audit|verif|condition|ready|^when$/i.test(h) && !/note|date/i.test(h));
  const widths = hdr.map(h => String(h).length + 3);
  aoa.slice(1).forEach((row, ri) => {
    const r = H + 1 + ri, wr = ws.getRow(r); wr.height = 18;
    for (let ci = 0; ci < n; ci++) {
      let v = row[ci]; if (v === undefined || v === null) v = '';
      const c = ws.getCell(r, ci + 1); c.value = v === '' ? null : v;
      if (sheetName === 'Trip recon' && typeof v === 'number') {
        const L = h => lastCol(hdr.indexOf(h) + 1), has = h => hdr.indexOf(h) >= 0;
        if (hdr[ci] === 'Total expenses' && has('Expenses with POP') && has('Expenses without POP')) c.value = { formula: `${L('Expenses with POP')}${r}+${L('Expenses without POP')}${r}`, result: v };
        else if (hdr[ci] === 'Variance' && has('Cash given') && has('Total expenses') && has('Cash returned')) c.value = { formula: `${L('Cash given')}${r}-${L('Total expenses')}${r}-${L('Cash returned')}${r}`, result: v };
      }
      c.font = { name: 'Calibri', size: 10 }; c.alignment = { vertical: 'middle', wrapText: String(v).length > 40, horizontal: typeof v === 'number' ? 'right' : 'left' };
      c.border = { bottom: { style: 'thin', color: { argb: XL.line } } };
      if (ri % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.zebra } };
      if (typeof v === 'number') { if (money[ci]) c.numFmt = '#,##0.00;[Red]-#,##0.00'; else if (kmc[ci]) c.numFmt = '#,##0'; }
      if (typeof v === 'number' && /variance/i.test(hdr[ci]) && Math.abs(v) > 0.004) { c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL.bad[1] } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.bad[0] } }; }
      else if (typeof v === 'string' && v && tonec[ci] && !(String(hdr[ci]) === 'Status' && ['Trucks', 'Light vehicles', 'Trailers', 'Maintenance log'].includes(sheetName))) { const tone = xlTone(v); if (tone) { c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: tone[1] } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: tone[0] } }; c.alignment.horizontal = 'center'; } }
      widths[ci] = Math.min(46, Math.max(widths[ci], String(v).length + 2));
    }
  });
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = Math.max(9, w); });
  { const si = hdr.indexOf('Status'), last = H + aoa.length - 1;
    const lists = { 'Trucks': STATUSES, 'Light vehicles': STATUSES, 'Trailers': STATUSES, 'Maintenance log': ['Open', 'In progress', 'Done'] };
    if (si >= 0 && lists[sheetName] && aoa.length > 1) {
      const L = lastCol(si + 1), ref = `${L}${H + 1}:${L}${last}`;
      const dv = { type: 'list', allowBlank: true, formulae: ['"' + lists[sheetName].join(',') + '"'], showErrorMessage: true, errorTitle: 'Status', error: 'Pick a status from the list.' };
      if (ws.dataValidations && ws.dataValidations.add) ws.dataValidations.add(ref, dv); else for (let rr = H + 1; rr <= last; rr++) ws.getCell(rr, si + 1).dataValidation = dv;
      const rules = lists[sheetName].map(st => { const t = sheetName === 'Maintenance log' ? (st === 'Done' ? XL.ok : st === 'In progress' ? XL.warn : XL.bad) : xlTone(st); return t ? { type: 'cellIs', operator: 'equal', formulae: ['"' + st + '"'], style: { font: { bold: true, color: { argb: t[1] } }, fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: t[0] } } } } : null; }).filter(Boolean);
      if (rules.length) ws.addConditionalFormatting({ ref, rules });
      ws.getCell(H, si + 1).note = 'Pick a status from the dropdown. Colours and the Dashboard counts update by themselves.';
    } }
  { const tc = hdr.map((h, i) => /^(cash given|expenses with pop|expenses without pop|total expenses|cash returned|variance|cost|total cost|amount|downtime days|days open or downtime)$/i.test(String(h)) && aoa.slice(1).some(rw => typeof rw[i] === 'number') ? i : -1).filter(i => i >= 0);
    if (tc.length && aoa.length > 1) { const tr = H + aoa.length + 1, first = H + 1, last = H + aoa.length - 1; ws.getRow(tr).height = 20;
      const lab = ws.getCell(tr, 1); lab.value = 'Total (visible rows)'; lab.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: XL.white } };
      for (let ci = 0; ci < n; ci++) { const c = ws.getCell(tr, ci + 1); c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy2 } }; if (tc.includes(ci)) { const cl = lastCol(ci + 1); c.value = { formula: `SUBTOTAL(109,${cl}${first}:${cl}${last})`, result: aoa.slice(1).reduce((x, rw) => x + (+rw[ci] || 0), 0) }; c.numFmt = '#,##0.00;[Red]-#,##0.00'; c.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: XL.white } }; c.alignment = { horizontal: 'right' }; } } } }
  let fx = 0; while (fx < 4 && n > 8 && /^(GCF No|Internal No|Plate|Description)$/.test(String(hdr[fx]))) fx++;
  ws.views = [{ state: 'frozen', ySplit: H, xSplit: fx, showGridLines: false }];
  if (aoa.length > 1) ws.autoFilter = { from: { row: H, column: 1 }, to: { row: H + aoa.length - 1, column: n } };
  ws.pageSetup = { orientation: n > 7 ? 'landscape' : 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 }, printTitlesRow: H + ':' + H };
  ws.headerFooter = { oddHeader: '&L&"Calibri,Bold"' + title.replace(/&/g, '&&') + '&R&D', oddFooter: '&L' + sheetName.replace(/&/g, '&&') + '&CPage &P of &N&R' + meta.replace(/&/g, '&&').slice(0, 60) };
}
function xlDashboard(ws, aoa, title, meta, ref) {
  ws.properties.tabColor = { argb: XL.navy };
  const cols = Math.max(3, ...aoa.map(r => r.length)); ws.getColumn(1).width = 46; ws.getColumn(2).width = 12; ws.getColumn(3).width = 78;
  ws.mergeCells(1, 1, 1, cols); const t = ws.getCell(1, 1); t.value = title + '  |  Summary'; t.font = { name: 'Calibri', size: 16, bold: true, color: { argb: XL.white } }; t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy } }; t.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(1).height = 32;
  ws.mergeCells(2, 1, 2, cols); const m = ws.getCell(2, 1); m.value = meta; m.font = { name: 'Calibri', size: 10, color: { argb: 'FF5B6577' } }; m.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.goldSoft } }; m.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(2).height = 18;
  let r = 3, z = 0;
  aoa.slice(3).forEach(row => {
    r++; const isHead = row.length >= 2 && typeof row[0] === 'string' && row[0] === row[0].toUpperCase() && row[0].length > 3 && typeof row[1] === 'string';
    if (!row.length) { ws.getRow(r).height = 8; z = 0; return; }
    const CATSH = { 'Truck': 'Trucks', 'Light vehicle': 'Light vehicles', 'Trailer': 'Trailers' }, SHN = ['Trucks', 'Light vehicles', 'Trailers'];
    const cf = (sh, st) => { const q = ref && ref(sh); return q ? `COUNTIF(${q},"${st}")` : null; };
    row.forEach((v, ci) => {
      const c = ws.getCell(r, ci + 1); c.value = v === '' ? null : v;
      if (!isHead && typeof v === 'number' && ref) {
        let f = null;
        if (STATUSES.includes(row[0]) && ci >= 1 && ci <= 4) f = ci >= 1 && ci <= 3 ? cf(SHN[ci - 1], row[0]) : ci === 4 ? `SUM(B${r}:D${r})` : null;
        else if (CATSH[row[0]] && ref(CATSH[row[0]])) { const sh = CATSH[row[0]], q = ref(sh); f = ci === 1 ? `ROWS(${q})` : ci === 2 ? `${cf(sh, 'Operational')}+${cf(sh, 'Standby')}` : ci === 3 ? cf(sh, 'Running with defects') : ci === 4 ? `${cf(sh, 'Grounded')}+${cf(sh, 'Awaiting parts')}+${cf(sh, 'In workshop')}` : ci === 5 ? cf(sh, 'Not inspected') : null; }
        else if (row[0] === 'Total' && ci >= 1) f = `SUM(${String.fromCharCode(65 + ci)}${r - 3}:${String.fromCharCode(65 + ci)}${r - 1})`;
        if (f) c.value = { formula: f, result: v };
      }
      if (isHead) { c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL.white } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy2 } }; c.alignment = { vertical: 'middle', horizontal: ci === 1 ? 'center' : 'left', indent: ci === 0 ? 1 : 0 }; c.border = { bottom: { style: 'medium', color: { argb: XL.gold } } }; }
      else { c.font = { name: 'Calibri', size: 10.5, bold: ci === 1 }; c.alignment = { vertical: 'middle', horizontal: ci === 1 ? 'center' : 'left', indent: ci === 0 ? 1 : 0, wrapText: ci === 2 }; c.border = { bottom: { style: 'thin', color: { argb: XL.line } } };
        if (z % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.zebra } };
        if (ci === 1 && typeof v === 'number') { const lab = String(row[0]); const bad = /expired|down|duplicate|no control|not inspected|open faults|ghost|unrecorded|action/i.test(lab) && v > 0, good = /valid|operational|compliant|verified/i.test(lab) && !/within 30/i.test(lab), warn = /within 30|defects/i.test(lab) && v > 0;
          const tone = bad ? XL.bad : warn ? XL.warn : good ? XL.ok : null; if (tone) { c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: tone[1] } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: tone[0] } }; } } }
    });
    ws.getRow(r).height = isHead ? 22 : 19; if (!isHead) z++;
  });
  ws.views = [{ showGridLines: false }];
  ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } };
}
async function proExcel(wb, name, list) {
  const m = repMeta(), title = m.title || 'Fleet Asset Report', meta = [m.company, m.site ? 'Site: ' + m.site : '', 'Date: ' + fmtDate(m.date), m.prepared ? 'Prepared by: ' + m.prepared : ''].filter(Boolean).join('   |   ');
  const X = new ExcelJS.Workbook(); X.creator = m.prepared || m.company || 'Fleet and Logistics App'; X.created = new Date(); X.title = title;
  const cover = X.addWorksheet('Contents', { views: [{ showGridLines: false }] });
  const names = wb.SheetNames.slice(), sheets = names.map(nm => ({ nm, aoa: XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, defval: '', raw: true }) }));
  // cover
  cover.properties.tabColor = { argb: XL.gold }; cover.getColumn(1).width = 3; cover.getColumn(2).width = 30; cover.getColumn(3).width = 62; cover.getColumn(4).width = 12;
  cover.mergeCells('A1:D1'); cover.getRow(1).height = 8; cover.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.gold } };
  cover.mergeCells('B2:D2'); const ct = cover.getCell('B2'); ct.value = title; ct.font = { name: 'Calibri', size: 22, bold: true, color: { argb: XL.navy } }; cover.getRow(2).height = 40; ct.alignment = { vertical: 'middle' };
  cover.mergeCells('B3:D3'); const cm = cover.getCell('B3'); cm.value = meta; cm.font = { name: 'Calibri', size: 11, color: { argb: 'FF5B6577' } }; cover.getRow(3).height = 22;
  const ac = auditCounts(list);
  const kf = [['Assets in report', list.length, null], ['Verified and compliant', ac.ok, XL.ok], ['Verified, action needed', ac.action, ac.action ? XL.warn : XL.ok], ['Unrecorded assets', ac.unrecorded, ac.unrecorded ? XL.bad : XL.ok], ['Unaccounted or ghost records', ac.ghost, ac.ghost ? XL.bad : XL.ok],
    ['Control Technique expired', list.filter(a => ctState(a).k === 'expired').length, null], ['No Control Technique on file', list.filter(a => ctState(a).k === 'none').length, null]];
  let r = 5; cover.mergeCells(r, 2, r, 4); const kh = cover.getCell(r, 2); kh.value = 'KEY FIGURES'; kh.font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL.white } }; kh.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy2 } }; kh.alignment = { indent: 1, vertical: 'middle' }; cover.getRow(r).height = 22;
  kf.forEach(([l, v, tone], i) => { r++; const a = cover.getCell(r, 2), b = cover.getCell(r, 4); cover.mergeCells(r, 2, r, 3); a.value = l; b.value = v; a.font = { name: 'Calibri', size: 11 }; a.alignment = { indent: 1, vertical: 'middle' }; b.font = { name: 'Calibri', size: 11, bold: true, color: { argb: tone ? tone[1] : XL.navy } }; b.alignment = { horizontal: 'center', vertical: 'middle' }; if (tone || i % 2) { [a, b].forEach(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: tone ? tone[0] : XL.zebra } }; }); } a.border = b.border = { bottom: { style: 'thin', color: { argb: XL.line } } }; cover.getRow(r).height = 20; });
  r += 2; const th = ['REPORT TAB', 'WHAT IT SHOWS', 'ROWS']; th.forEach((h, i) => { const c = cover.getCell(r, i + 2); c.value = h; c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL.white } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy2 } }; c.alignment = { indent: 1, vertical: 'middle', horizontal: i === 2 ? 'center' : 'left' }; }); cover.getRow(r).height = 22;
  sheets.forEach(({ nm, aoa }, i) => {
    r++; const info = XL_TABS[nm] || ['', XL.navy], rows = nm === 'Dashboard' ? '' : Math.max(0, aoa.length - 1);
    const a = cover.getCell(r, 2), b = cover.getCell(r, 3), c = cover.getCell(r, 4);
    a.value = { text: nm, hyperlink: "#'" + nm + "'!A1" }; a.font = { name: 'Calibri', size: 11, bold: true, underline: true, color: { argb: 'FF1F4E8C' } }; a.alignment = { indent: 1, vertical: 'middle' };
    b.value = info[0]; b.font = { name: 'Calibri', size: 10.5 }; b.alignment = { vertical: 'middle' }; c.value = rows === '' ? null : rows; c.font = { name: 'Calibri', size: 10.5 }; c.alignment = { horizontal: 'center', vertical: 'middle' };
    [a, b, c].forEach(x => { x.border = { bottom: { style: 'thin', color: { argb: XL.line } } }; if (i % 2) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.zebra } }; });
    a.border = { left: { style: 'thick', color: { argb: info[1] } }, bottom: { style: 'thin', color: { argb: XL.line } } }; cover.getRow(r).height = 20;
  });
  r += 2; cover.mergeCells(r, 2, r, 4); const ft = cover.getCell(r, 2); ft.value = 'Generated ' + new Date().toLocaleString() + '. Colours: red needs action, amber is due soon, green is in order.'; ft.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF5B6577' } };
  cover.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } };
  sheets.forEach(({ nm, aoa }) => { const ws = X.addWorksheet(nm.slice(0, 31)); if (nm === 'Dashboard') xlDashboard(ws, aoa, title, meta, shn => { const x = sheets.find(q => q.nm === shn); if (!x || x.aoa.length < 2) return null; const ci = (x.aoa[0] || []).indexOf('Status'); if (ci < 0) return null; const L = String.fromCharCode(65 + ci); return `'${shn}'!$${L}$5:$${L}$${4 + x.aoa.length - 1}`; }); else xlSheet(ws, aoa, meta, title, nm); });
  const buf = await X.xlsx.writeBuffer();
  download(`${name}-${todayISO()}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
function exportXlsx(list, name, scOver) {
  if (!window.XLSX) return exportCsv(list, name);
  const wb = buildWb(list, scOver || secs());
  toast('Building Excel...');
  loadScript('exceljs.min.js').then(() => proExcel(wb, name, list)).then(() => toast('Excel ready')).catch(e => {
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }); download(`${name}-${todayISO()}.xlsx`, new Blob([out], { type: 'application/octet-stream' })); toast('Plain Excel saved (' + e.message + ')');
  });
}

/* ---------- CT register (one line per asset) ---------- */
function ctRows(list) {
  const rank = a => { const c = ctState(a); return c.k === 'expired' ? 0 : a.ctConfirmed === false && a.ctExpiry ? 1 : c.k === 'soon' ? 2 : c.k === 'none' ? 3 : 4; };
  return list.slice().sort((a, b) => rank(a) - rank(b) || String(a.ctExpiry || '9999').localeCompare(String(b.ctExpiry || '9999'))).map(a => {
    const c = ctState(a), pend = a.ctConfirmed === false && !!a.ctExpiry;
    const status = c.k === 'none' ? 'No CT on file' : c.k === 'expired' ? 'EXPIRED' : pend ? 'Registered, not confirmed' : c.k === 'soon' ? 'Due within 30 days' : 'Valid';
    return { a, c, pend, status, cls: c.k === 'expired' || c.k === 'none' ? 'bad' : pend || c.k === 'soon' ? 'warn' : 'ok' };
  });
}
function ctRegisterHTML(list) {
  const rows = ctRows(list); if (!rows.length) return '';
  const n = k => rows.filter(r => r.status === k).length;
  return `<h4>CT register (one line per asset)</h4>
    <div class="sumgrid"><div><b>${n('Valid')}</b><span>Valid</span></div><div><b>${n('Due within 30 days')}</b><span>Due in 30 days</span></div><div><b>${n('EXPIRED')}</b><span>Expired</span></div><div><b>${n('No CT on file')}</b><span>No CT on file</span></div><div><b>${n('Registered, not confirmed')}</b><span>Not confirmed</span></div></div>
    <table><thead><tr><th>Asset</th><th>Plate</th><th>Description</th><th>CT no</th><th>Issued</th><th>Expiry</th><th>Days left</th><th>Status</th><th>CT sticker</th><th>Sighted</th></tr></thead><tbody>
    ${rows.map(({ a, c, status, cls }) => `<tr><td>${esc(idLabel(a))}</td><td>${esc(a.plate)}</td><td>${esc(a.description)}</td><td>${esc(a.ctNo)}</td><td>${a.ctIssue ? esc(fmtDate(a.ctIssue)) : ''}</td><td>${a.ctExpiry ? esc(fmtDate(a.ctExpiry)) : ''}</td><td>${c.d === null ? '' : c.d}</td><td><span class="t-${cls}">${esc(status)}</span></td><td>${a.ctSticker ? 'Yes' : 'No'}</td><td>${a.sighted || a.unrecorded ? 'Yes' : 'No'}</td></tr>`).join('')}
    </tbody></table>`;
}

/* ---------- document register (originals and copies held, per asset) ---------- */
const DOC_NODATE = ['Registration (carte grise)', "Demande d'immatriculation"];
const DN = t => t === 'Registration (carte grise)' ? 'Carte rose (Immatriculation)' : t === "Demande d'immatriculation" ? 'Carte rose (Immatriculation)' : t === 'Transport route authorization' ? 'Route authorization' : t === 'Carte de stationnement' ? 'Stationnement (Parking)' : t === 'Vignette (impôt + TSCR)' ? 'Vignette' : t;
const docTypesOf = a => ['Registration (carte grise)', 'Transport route authorization', 'Insurance', 'Controle Technique'].concat(a.cat === 'Light vehicle' ? [] : ['Carte de stationnement'], ['Vignette (impôt + TSCR)']);
const DOC_SHORT = { 'Registration (carte grise)': 'Carte rose', "Demande d'immatriculation": 'Immatriculation', 'Transport route authorization': 'Route auth.', 'Insurance': 'Insurance', 'Controle Technique': 'CT', 'Carte de stationnement': 'Stationnement', 'Vignette (impôt + TSCR)': 'Vignette' };
const dhOf = (a, t) => (a.dh && a.dh[t]) || {};
function docDateOf(a, t) {
  if (DOC_NODATE.includes(t)) return '';
  try { return (window.AR && AR.docDate && AR.docDate(a, t)) || (t === 'Controle Technique' ? a.ctExpiry || '' : ''); } catch (e) { return t === 'Controle Technique' ? a.ctExpiry || '' : ''; }
}
function docInfo(a, t) {
  const date = docDateOf(a, t), h = dhOf(a, t), nd = DOC_NODATE.includes(t);
  const d = date ? daysTo(date) : null;
  const k = nd ? 'nd' : !date ? 'none' : d < 0 ? 'expired' : d <= 30 ? 'soon' : 'ok';
  const txt = nd ? '' : !date ? 'No date' : d < 0 ? `Expired ${-d} d ago` : `${fmtDate(date)} · ${d} d`;
  return { t, date, d, k, txt, o: !!h.o, v: !!h.v, c: t === 'Controle Technique' ? !!a.inFolder : !!h.c, cls: k === 'expired' || k === 'none' ? 'bad' : k === 'soon' ? 'warn' : k === 'ok' ? 'ok' : 'mute' };
}
function docStats(a) {
  const rows = docTypesOf(a).map(t => docInfo(a, t));
  return { rows, n: rows.length, o: rows.filter(r => r.o).length, c: rows.filter(r => r.c).length, v: rows.filter(r => r.v).length, complete: rows.every(r => r.o && r.c), bad: rows.filter(r => r.k === 'expired' || r.k === 'none').length };
}
const dui = { q: '', cat: 'All', f: 'All', open: new Set() };
function renderDocs() {
  const el = $('#view-docs'); if (!el) return;
  const rw = canEdit();
  const all = S.assets.slice().sort((x, y) => idLabel(x).localeCompare(idLabel(y), undefined, { numeric: true }));
  const st = new Map(all.map(a => [a.id, docStats(a)]));
  const T = all.reduce((t, a) => { const s = st.get(a.id); t.n += s.n; t.o += s.o; t.c += s.c; t.v += s.v; t.complete += s.complete ? 1 : 0; t.bad += s.bad; return t; }, { n: 0, o: 0, c: 0, v: 0, complete: 0, bad: 0 });
  const q = dui.q.trim().toLowerCase();
  const list = all.filter(a => (dui.cat === 'All' || a.cat === dui.cat) && (dui.f === 'All' || (dui.f === 'complete') === st.get(a.id).complete) && (!q || [a.gcfNo, a.internalNo, a.plate, a.description].some(x => String(x || '').toLowerCase().includes(q))));
  el.innerHTML = `<div class="tiles dash">
      <div class="tile"><b>${T.complete}/${all.length}</b><span>Complete sets</span></div>
      <div class="tile"><b>${T.o}/${T.n}</b><span>Originals held</span></div>
      <div class="tile"><b>${T.c}/${T.n}</b><span>Copies held</span></div>
      <div class="tile"><b>${T.v}/${T.n}</b><span>Seen on vehicle</span></div>
      <div class="tile ${T.bad ? 'bad' : ''}"><b>${T.bad}</b><span>Expired or no date</span></div></div>
    <p class="muted">Tick what you have verified for each asset: original held, copy held, or seen on the vehicle (for example stuck on the windscreen). Unticked means not yet verified, not missing. Dates come from Timers, so an update there shows here.${rw ? '' : ' View only for your role.'}</p>
    <div class="toolbar"><input id="dq" type="search" placeholder="Search asset, plate, description" value="${esc(dui.q)}" autocomplete="off"></div>
    <div class="chips">${['All', ...CATS].map(c => `<button class="chip ${dui.cat === c ? 'on' : ''}" data-dcat="${c}">${c}</button>`).join('')}${[['All', 'Any'], ['incomplete', 'Incomplete'], ['complete', 'Complete']].map(([v, l]) => `<button class="chip ${dui.f === v ? 'on' : ''}" data-df="${v}">${l}</button>`).join('')}</div>
    <div class="docs-list">${list.length ? list.map(a => {
      const s = st.get(a.id), open = dui.open.has(a.id), pct = s.n ? Math.round((s.o + s.c) / (2 * s.n) * 100) : 0;
      return `<div class="dcard ${s.complete ? 'ok' : s.bad ? 'bad' : 'warn'}"><button class="dhead" data-dopen="${a.id}"><span class="dt"><b>${esc(idLabel(a))}</b>${a.plate ? `<span class="plate">${esc(a.plate)}</span>` : ''}<span class="muted">${esc(a.cat)}</span></span><span class="dsum">O ${s.o}/${s.n} · C ${s.c}/${s.n} · V ${s.v}/${s.n}${s.bad ? ` · <b class="t-bad">${s.bad} date${s.bad > 1 ? 's' : ''}</b>` : ''}</span><span class="bar"><i style="width:${pct}%"></i></span></button>
        ${open ? `<div class="dbody">${s.rows.map(r => `<div class="drow"><div class="dn">${esc(DN(r.t))}${r.txt ? `<div class="pill ${r.cls}">${esc(r.txt)}</div>` : ''}</div>
            <button class="tgl ${r.o ? 'on' : ''}" data-dtg="${a.id}" data-t="${esc(r.t)}" data-k="o" ${rw ? '' : 'disabled'}>${r.o ? '&#10003; ' : ''}Original</button><button class="tgl ${r.c ? 'on' : ''}" data-dtg="${a.id}" data-t="${esc(r.t)}" data-k="c" ${rw ? '' : 'disabled'}>${r.c ? '&#10003; ' : ''}Copy</button><button class="tgl ${r.v ? 'on' : ''}" data-dtg="${a.id}" data-t="${esc(r.t)}" data-k="v" ${rw ? '' : 'disabled'}>${r.v ? '&#10003; ' : ''}On vehicle</button></div>`).join('')}
          <div class="row">${rw ? `<button class="btn" data-dall="${a.id}" data-k="o">All originals</button><button class="btn" data-dall="${a.id}" data-k="c">All copies</button><button class="btn" data-dall="${a.id}" data-k="v">All on vehicle</button><button class="btn" data-dclr="${a.id}">Clear</button>` : ''}<button class="btn" data-dtim="${a.id}">Open in Timers</button></div></div>` : ''}</div>`;
    }).join('') : '<div class="empty">No assets match.</div>'}</div>`;
  const qi = $('#dq'); qi.oninput = () => { dui.q = qi.value; const pos = qi.selectionStart; renderDocs(); const n = $('#dq'); n.focus(); n.setSelectionRange(pos, pos); };
  const touch = (a, fn) => { if (!canEdit()) return; a.dh = a.dh || {}; fn(a.dh); a.updated = new Date().toISOString(); save(); scheduleSync(); renderDocs(); };
  $$('[data-dcat]', el).forEach(b => b.onclick = () => { dui.cat = b.dataset.dcat; renderDocs(); });
  $$('[data-df]', el).forEach(b => b.onclick = () => { dui.f = b.dataset.df; renderDocs(); });
  $$('[data-dopen]', el).forEach(b => b.onclick = () => { const id = b.dataset.dopen; dui.open.has(id) ? dui.open.delete(id) : dui.open.add(id); renderDocs(); });
  $$('[data-dtg]', el).forEach(b => b.onclick = () => { const a = S.assets.find(x => x.id === b.dataset.dtg); if (a) touch(a, dh => { if (b.dataset.t === 'Controle Technique' && b.dataset.k === 'c') { a.inFolder = !a.inFolder; return; } const o = dh[b.dataset.t] = Object.assign({}, dh[b.dataset.t]); o[b.dataset.k] = !o[b.dataset.k]; }); });
  $$('[data-dall]', el).forEach(b => b.onclick = () => { const a = S.assets.find(x => x.id === b.dataset.dall); if (a) touch(a, dh => { docTypesOf(a).forEach(t => { dh[t] = Object.assign({}, dh[t], { [b.dataset.k]: true }); }); if (b.dataset.k === 'c') a.inFolder = true; }); });
  $$('[data-dclr]', el).forEach(b => b.onclick = () => { const a = S.assets.find(x => x.id === b.dataset.dclr); if (a && confirm('Clear all ticks for this asset?')) touch(a, dh => { Object.keys(dh).forEach(k => delete dh[k]); a.inFolder = false; }); });
  $$('[data-dtim]', el).forEach(b => b.onclick = () => { const a = S.assets.find(x => x.id === b.dataset.dtim); if (a && window.AR && AR.openTimers) AR.openTimers(a); });
}
function docRegHTML(list) {
  if (!list.length) return '';
  const rows = list.map(a => ({ a, s: docStats(a) }));
  const T = rows.reduce((t, { s }) => ({ n: t.n + s.n, o: t.o + s.o, c: t.c + s.c, v: t.v + s.v, comp: t.comp + (s.complete ? 1 : 0), bad: t.bad + s.bad }), { n: 0, o: 0, c: 0, v: 0, comp: 0, bad: 0 });
  const cell = r => r.t === undefined ? '' : `<td class="dhc"><span class="dh ${r.o ? 'y' : 'n'}">O</span><span class="dh ${r.c ? 'y' : 'n'}">C</span><span class="dh ${r.v ? 'y' : 'n'}">V</span>${r.txt ? `<div class="t-${r.cls}">${esc(r.k === 'none' ? 'No date' : r.date ? fmtDate(r.date) : '')}</div>` : ''}</td>`;
  return `<h4>Document register (originals and copies held)</h4>
    <div class="sumgrid"><div><b>${T.comp}/${rows.length}</b><span>Complete sets</span></div><div><b>${T.o}/${T.n}</b><span>Originals held</span></div><div><b>${T.c}/${T.n}</b><span>Copies held</span></div><div><b>${T.v}/${T.n}</b><span>Seen on vehicle</span></div><div><b>${T.n - T.o}</b><span>Originals not yet verified</span></div><div><b>${T.bad}</b><span>Expired or no date</span></div></div>
    <p class="muted">O = original held in file, C = copy held in file, V = seen on the vehicle. Green = verified, red = not yet verified (it may still exist). Dates are the expiry dates in Timers.</p>
    ${CATS.map(cat => { const l = rows.filter(r => r.a.cat === cat); if (!l.length) return ''; const cols = [...new Set(l.flatMap(r => docTypesOf(r.a)))]; return `<h5>${esc(cat)} (${l.length})</h5><table class="dtbl"><thead><tr><th>Asset</th><th>Plate</th>${cols.map(c => `<th>${esc(DOC_SHORT[c] || c)}</th>`).join('')}<th>Held</th></tr></thead><tbody>
      ${l.map(({ a, s }) => `<tr><td>${esc(idLabel(a))}</td><td>${esc(a.plate)}</td>${cols.map(c => { const r = s.rows.find(x => x.t === c); return r ? cell(r) : '<td class="dhc muted">n/a</td>'; }).join('')}<td><b class="${s.complete ? 't-ok' : 't-bad'}">${s.o}/${s.n} · ${s.c}/${s.n}</b></td></tr>`).join('')}</tbody></table>`; }).join('')}`;
}
function docRows(list) {
  return list.flatMap(a => docStats(a).rows.map(r => ({ 'GCF No': a.gcfNo, 'Internal No': a.internalNo, 'Plate': a.plate, 'Description': a.description, 'Category': a.cat, 'Document': DN(r.t), 'Original held': r.o ? 'Yes' : 'No', 'Copy held': r.c ? 'Yes' : 'No', 'Seen on vehicle': r.v ? 'Yes' : 'No', 'Expiry date': r.date ? fmtDate(r.date) : '', 'Days left': r.d === null ? '' : r.d, 'Status': r.k === 'nd' ? (r.o || r.c ? 'On file' : 'Not on file') : r.k === 'none' ? 'No date' : r.k === 'expired' ? 'EXPIRED' : r.k === 'soon' ? 'Due within 30 days' : 'Valid' })));
}

function reportHTML() {
  computeDups();
  const sc = secs(), m = repMeta(), list = reportAssets(), sm = summary(list), vc = auditCounts(list);
  const notInsp = list.filter(a => a.status === 'Not inspected').length;
  const byCat = CATS.map(cat => { const l = list.filter(a => a.cat === cat); return l.length ? { cat, n: l.length, s: summary(l), ni: l.filter(a => a.status === 'Not inspected').length } : null; }).filter(Boolean);
  const detail = list.filter(a => m.all || faultsOf(a).length || (a.notes || '').trim());
  const ctCell = a => { const c = ctState(a); return `<span class="t-${c.cls === 'ok' ? 'ok' : c.cls}">${a.ctExpiry ? esc(fmtDate(a.ctExpiry)) + ' (' + (c.d < 0 ? 'expired' : c.d + ' d') + ')' : 'None'}</span>`; };

  return `
  <div class="rep-head">
    ${m.company ? `<div class="rep-co">${esc(m.company)}</div>` : ''}
    <h1>${esc(m.title)}</h1>
    <div class="rep-meta">${m.site ? `<span>Site: ${esc(m.site)}</span>` : ''}<span>Date: ${esc(fmtDate(m.date))}</span>${m.prepared ? `<span>Prepared by: ${esc(m.prepared)}</span>` : ''}</div>
  </div>
  ${sc.has('summary') ? `<h4>Summary</h4>
  <div class="sumgrid">
    <div><b>${sm.total}</b><span>Assets in report</span></div>
    <div><b>${sm.ok}</b><span>Operational</span></div>
    <div><b>${sm.def + sm.down}</b><span>Defects or down</span></div>
    <div><b>${sm.faults}</b><span>Open faults</span></div>
    <div><b>${sm.ctBad}</b><span>CT missing or expired</span></div>
  </div>
  ${byCat.length ? `<table style="margin-top:10px"><thead><tr><th>Category</th><th>Total</th><th>Operational</th><th>Running with defects</th><th>Down</th><th>Not inspected</th><th>Open faults</th></tr></thead><tbody>
    ${byCat.map(r => `<tr><td>${esc(r.cat)}</td><td>${r.n}</td><td>${r.s.ok}</td><td>${r.s.def}</td><td>${r.s.down}</td><td>${r.ni}</td><td>${r.s.faults}</td></tr>`).join('')}
  </tbody></table>` : ''}
  ` : ''}
  ${sc.has('verify') ? `<h4>Site verification</h4>
  <div class="sumgrid">${['ok', 'action', 'unrecorded', 'ghost'].map(k => `<div><b>${vc[k]}</b><span>${AUDIT[k].label}</span></div>`).join('')}</div>
  ${['action', 'unrecorded', 'ghost'].map(k => { const l = list.filter(a => auditOf(a).k === k); return l.length ? `<h5>${AUDIT[k].label} (${l.length})</h5><table><thead><tr><th>Asset</th><th>Plate</th><th>Description</th><th>${k === 'ghost' ? 'Reason not sighted' : 'Needs'}</th></tr></thead><tbody>${l.map(a => `<tr><td>${esc(idLabel(a))}</td><td>${esc(a.plate)}</td><td>${esc(a.description)}</td><td>${esc(k === 'ghost' ? (a.unaccReason || 'Not recorded') : auditOf(a).issues.join(', ') || (k === 'unrecorded' ? 'Add to the Excel register' : ''))}</td></tr>`).join('')}</tbody></table>` : ''; }).join('')}
  ` : ''}
  ${sc.has('register') ? `<h4>Asset register</h4>
  ${list.length ? `<table><thead><tr><th>GCF no</th><th>Internal</th><th>Plate</th><th>Description</th><th>Category</th><th>Status</th><th>CT expiry</th><th>Faults</th></tr></thead><tbody>
    ${list.map(a => { const f = faultsOf(a).length; return `<tr><td>${esc(a.gcfNo)}</td><td>${esc(a.internalNo)}</td><td>${esc(a.plate)}${dupIds.has(a.id) ? ' <span class="t-bad">DUPLICATE</span>' : ''}</td><td>${esc(a.description)}</td><td>${esc(a.cat)}</td><td>${esc(a.status)}</td><td>${ctCell(a)}</td><td>${f ? `<span class="t-bad">${f}</span>` : '0'}</td></tr>`; }).join('')}
  </tbody></table>` : '<p class="muted">No assets in the register yet.</p>'}
  ` : ''}
  ${sc.has('ct') ? ctRegisterHTML(list) : ''}
  ${sc.has('docreg') ? docRegHTML(list) : ''}
  ${sc.has('quick') ? `<h4>Quick status list</h4><table><thead><tr><th>GCF / Internal no</th><th>Reg no</th><th>Status</th><th>Issues and notes</th></tr></thead><tbody>${list.map(quickLine).map(q => `<tr><td>${esc(q.id)}</td><td>${esc(q.plate)}</td><td>${esc(q.status)}</td><td>${esc(q.iss || (q.status === 'Not inspected' ? 'Not yet inspected' : 'No issues recorded'))}</td></tr>`).join('')}</tbody></table>` : ''}
  ${sc.has('faults') && detail.length ? `<h4>Faults and notes</h4>` + detail.map(a => {
    const fs = faultsOf(a), cls = STATUS_CLASS[a.status] || 'mute';
    return `<div class="blk">
      <div class="blk-h"><b>${esc(idLabel(a))}</b>${a.plate ? `<span>${esc(a.plate)}</span>` : ''}<span>${esc(a.description)}</span><span class="pill ${cls}">${esc(a.status)}</span></div>
      ${fs.length ? `<ul>${fs.map(f => `<li><b>${esc(f.item)}</b>${f.note ? ': ' + esc(f.note) : ''}</li>`).join('')}</ul>` : ''}
      ${(a.notes || '').trim() ? `<div>${esc(a.notes).replace(/\n/g, '<br>')}</div>` : ''}
      ${!fs.length && !(a.notes || '').trim() ? '<div class="muted">No faults or notes recorded.</div>' : ''}
    </div>`;
  }).join('') : ''}
  ${window.AR && AR.extra ? AR.extra.html(sc) : ''}
  ${(m.remarks || '').trim() ? `<h4>Remarks</h4><p>${esc(m.remarks).replace(/\n/g, '<br>')}</p>` : ''}
  <div class="sign"><div>Prepared by (name and signature)</div><div>Received by (name and signature)</div></div>
  <div class="foot">${notInsp ? `${notInsp} asset${notInsp > 1 ? 's have' : ' has'} not been inspected yet. ` : ''}Generated ${esc(fmtDate(todayISO()))}.</div>`;
}

function reportText() {
  const sc = secs(), m = repMeta(), list = reportAssets(), sm = summary(list);
  const L = [];
  L.push(`*${m.title}*`);
  L.push([m.company, m.site, fmtDate(m.date)].filter(Boolean).join(' | '));
  if (m.prepared) L.push('Prepared by: ' + m.prepared);
  L.push('');
  if (sc.has('summary')) L.push(`Assets: ${sm.total} | Operational: ${sm.ok} | Defects/down: ${sm.def + sm.down} | Open faults: ${sm.faults} | CT missing/expired: ${sm.ctBad}`);
  if (sc.has('ct')) { const cr = ctRows(list).filter(r => r.cls !== 'ok'); if (cr.length) { L.push(`*CT register: attention (${cr.length})*`); cr.forEach(r => L.push(`- ${idLabel(r.a)}${r.a.plate ? ' ' + r.a.plate : ''}: ${r.status}${r.a.ctExpiry ? ' ' + fmtDate(r.a.ctExpiry) : ''}`)); L.push(''); } }
  if (sc.has('docreg')) { const ds = list.map(a => ({ a, s: docStats(a) })); L.push(`*Document register:* Complete sets ${ds.filter(x => x.s.complete).length}/${ds.length} | Originals held ${ds.reduce((n, x) => n + x.s.o, 0)}/${ds.reduce((n, x) => n + x.s.n, 0)} | Copies held ${ds.reduce((n, x) => n + x.s.c, 0)}/${ds.reduce((n, x) => n + x.s.n, 0)}`); ds.filter(x => !x.s.complete).forEach(x => L.push(`- ${idLabel(x.a)}${x.a.plate ? ' ' + x.a.plate : ''}: missing ${x.s.rows.filter(r => !r.o).map(r => DOC_SHORT[r.t] + ' (orig)').concat(x.s.rows.filter(r => !r.c).map(r => DOC_SHORT[r.t] + ' (copy)')).join(', ')}`)); L.push(''); }
  if (sc.has('verify')) { const ac = auditCounts(list); L.push(`*Site verification:* Compliant ${ac.ok} | Action needed ${ac.action} | Unrecorded ${ac.unrecorded} | Ghost ${ac.ghost}`); L.push(''); }
  if (sc.has('quick')) CATS.forEach(cat => {
    const l = list.filter(a => a.cat === cat); if (!l.length) return;
    L.push(`*${cat} (${l.length})*`);
    l.forEach(a => { const q = quickLine(a); L.push(`${q.id} | ${q.plate} | ${q.status} | ${q.iss || (q.status === 'Not inspected' ? 'Not yet inspected' : 'No issues')}`); L.push('   ' + docLine(a)); });
    L.push('');
  });
  if (sc.has('register')) CATS.forEach(cat => {
    const l = list.filter(a => a.cat === cat); if (!l.length) return;
    L.push(`*${cat} (${l.length})*`);
    l.forEach(a => { const f = faultsOf(a); L.push(`- ${idLabel(a)}${a.plate ? ' ' + a.plate : ''}${a.description ? ' ' + a.description : ''}: ${a.status}${f.length ? ', ' + f.length + ' fault(s)' : ''}${a.ctExpiry ? ', CT ' + fmtDate(a.ctExpiry) : ', no CT'}`); });
    L.push('');
  });
  const withF = list.filter(a => faultsOf(a).length || (a.notes || '').trim());
  if (sc.has('faults') && withF.length) {
    L.push('*Faults and notes*');
    withF.forEach(a => {
      L.push(idLabel(a) + (a.plate ? ' ' + a.plate : ''));
      faultsOf(a).forEach(f => L.push(`  • ${f.item}${f.note ? ': ' + f.note : ''}`));
      if ((a.notes || '').trim()) L.push('  Note: ' + a.notes.trim());
    });
    L.push('');
  }
  if (window.AR && AR.extra) { const x = AR.extra.text(sc); if (x) L.push(x); }
  if ((m.remarks || '').trim()) { L.push('*Remarks*'); L.push(m.remarks.trim()); }
  return L.join('\n');
}

function oneText(a) {
  const f = faultsOf(a), n = (a.notes || '').trim(), d = docStats(a), sh = r => DOC_SHORT[r.t] || r.t;
  const L = [`*${a.cat}: ${[a.gcfNo, a.internalNo].filter(Boolean).join(' / ') || '-'}*`, `Reg: ${a.plate || '-'}${a.description ? ' | ' + a.description : ''}`, `Status: ${a.status}${a.site ? ' | ' + a.site : ''}`];
  if (a.ctExpiry) L.push(`CT: ${a.ctNo ? a.ctNo + ', ' : ''}expires ${fmtDate(a.ctExpiry)}`); else L.push('CT: not recorded');
  L.push('', '*Issues*'); if (f.length) f.forEach(x => L.push(`- ${x.item}${x.note ? ': ' + x.note : ''}`)); else L.push(a.status === 'Not inspected' ? '- Not yet inspected' : '- None recorded');
  if (n) L.push('Note: ' + n.replace(/\s*\n\s*/g, ' '));
  L.push('', '*Documents*', `Originals ${d.o}/${d.n}, copies ${d.c}/${d.n}, on vehicle ${d.v}/${d.n}`);
  d.rows.forEach(r => L.push(`- ${sh(r)}: ${r.o ? 'Original in file' : 'original not verified'}, ${r.c ? 'copy in file' : 'copy not verified'}${r.v ? ', seen on vehicle' : ''}${r.k === 'expired' ? ', EXPIRED ' + fmtDate(r.date) : r.k === 'soon' ? ', due ' + fmtDate(r.date) : r.k === 'none' ? ', no date' : r.date ? ', exp ' + fmtDate(r.date) : ''}`));
  L.push('', `${fmtDate(todayISO())}`);
  return L.join('\n');
}
function sendOne(a) { window.open('https://wa.me/?text=' + encodeURIComponent(oneText(a)), '_blank'); }
function docLine(a) {
  const d = docStats(a), sh = r => DOC_SHORT[r.t] || r.t, mo = d.rows.filter(r => !r.o).map(sh), mc = d.rows.filter(r => !r.c).map(sh), ex = d.rows.filter(r => r.k === 'expired').map(sh), nd = d.rows.filter(r => r.k === 'none').map(sh);
  const p = [`Docs: originals ${d.o}/${d.n}, copies ${d.c}/${d.n}, on vehicle ${d.v}/${d.n}`];
  if (mo.length && mo.length < d.n) p.push('originals not yet verified: ' + mo.join(', ')); else if (mo.length) p.push('originals not yet verified');
  if (mc.length && mc.length < d.n) p.push('copies not yet verified: ' + mc.join(', '));
  if (ex.length) p.push('EXPIRED: ' + ex.join(', '));
  if (nd.length) p.push('no date: ' + nd.join(', '));
  return p.join(' | ');
}
function quickText(list) {
  const L = [`*Asset status list* - ${S.settings.site || ''} - ${fmtDate(todayISO())}`, `Format: GCF / Internal no | Reg no | Status | Issues and notes, then document status`, ''];
  CATS.forEach(cat => { const l = list.filter(a => a.cat === cat); if (!l.length) return; L.push(`*${cat} (${l.length})*`); l.forEach(a => { const q = quickLine(a); L.push(`${q.id} | ${q.plate} | ${q.status} | ${q.iss || (q.status === 'Not inspected' ? 'Not yet inspected' : 'No issues')}`); L.push('   ' + docLine(a)); }); L.push(''); });
  return L.join('\n').trim();
}
$('#qWhats').onclick = () => { const l = S.sel.length ? S.assets.filter(a => S.sel.includes(a.id)) : filtered(); if (!l.length) return toast('No assets shown'); window.open('https://wa.me/?text=' + encodeURIComponent(quickText(l)), '_blank'); };
$('#rPrint').onclick = () => window.print();
$('#rWhats').onclick = async () => {
  const text = reportText();
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
};
$('#rEmail').onclick = () => { location.href = 'mailto:?subject=' + encodeURIComponent(repMeta().title) + '&body=' + encodeURIComponent(reportText().replace(/\*/g, '')); };
$('#rCopy').onclick = async () => { try { await navigator.clipboard.writeText(reportText()); toast('Report text copied'); } catch (e) { toast('Copy failed. Select the report and copy manually.'); } };
const rfile = () => RTYPES[rtype()].label.replace(/[^A-Za-z0-9]+/g, '-').replace(/-$/, '');
$('#rXlsx').onclick = () => exportXlsx(reportAssets(), rfile());
if ($('#rXlsxAll')) $('#rXlsxAll').onclick = () => exportXlsx(reportAssets(), 'Fleet-Report-All', new Set(RTYPES.full.sec));
$('#rCsv').onclick = () => { if (!secs().has('register') && !secs().has('ct') && !secs().has('verify')) return toast('CSV lists assets only. Use Excel for this report.'); exportCsv(reportAssets(), rfile()); };

/* ---------- export ---------- */
function rows(list) {
  return list.map(a => ({
    'Category': a.cat, 'GCF No': a.gcfNo, 'Internal No': a.internalNo, 'Description': a.description, 'Plate': a.plate, 'Chassis / VIN': a.vin,
    'Site': a.site, 'Department': a.dept, 'Driver / custodian': a.custodian, 'Odometer / hours': a.odo, 'Status': a.status,
    'CT certificate no': a.ctNo, 'CT issue date': a.ctIssue, 'CT expiry date': a.ctExpiry, 'CT sticker on vehicle': a.ctSticker ? 'Yes' : 'No', 'CT confirmed': a.ctConfirmed === false ? 'NOT YET' : 'Yes', 'Days to expiry': daysTo(a.ctExpiry) ?? '',
    'Copy in asset folder': a.inFolder ? 'Yes' : '', 'Copy given to vehicle / driver': a.givenDriver ? 'Yes' : '', 'CT document status': a.ctDoc,
    'Audit category': AUDIT[auditOf(a).k].label, 'Sighted on site': a.sighted || a.unrecorded ? 'Yes' : 'No', 'Date sighted': a.sightedDate ? fmtDate(a.sightedDate) : '', 'GCF sticker applied': a.sticker ? 'Yes' : 'No', 'Audit issues': auditOf(a).issues.join('; '), 'Unaccounted reason': auditOf(a).k === 'ghost' ? a.unaccReason : '', 'Duplicate reference': dupIds.has(a.id) ? 'YES' : '', 'Open faults': faultsOf(a).length, 'Faults': faultsOf(a).map(f => f.item + (f.note ? ': ' + f.note : '')).join('; '), 'Notes': a.notes
  }));
}
function buildWb(list, sc) {
  computeDups();
  const m = repMeta(), wb = XLSX.utils.book_new();
  const DOWN = ['Grounded', 'Awaiting parts', 'In workshop'];
  const cnt = (l, f) => l.filter(f).length;
  const faultN = l => l.reduce((n, a) => n + faultsOf(a).length, 0);
  const ctBadN = l => cnt(l, a => ['none', 'expired'].includes(ctState(a).k));
  const catList = c => list.filter(a => a.cat === c);
  const SHEETS = [['Trucks', 'Truck'], ['Light vehicles', 'Light vehicle'], ['Trailers', 'Trailer']];

  // Dashboard
  const D = [];
  D.push([m.title]);
  D.push([m.company, m.site ? 'Site: ' + m.site : '', 'Date: ' + fmtDate(m.date), m.prepared ? 'Prepared by: ' + m.prepared : '']);
  D.push([]);
  D.push(['SUMMARY', 'Count']);
  D.push(['Assets in report', list.length]);
  D.push(['Operational (incl. standby)', cnt(list, a => a.status === 'Operational' || a.status === 'Standby')]);
  D.push(['Running with defects', cnt(list, a => a.status === 'Running with defects')]);
  D.push(['Down (grounded, awaiting parts, in workshop)', cnt(list, a => DOWN.includes(a.status))]);
  D.push(['Not inspected', cnt(list, a => a.status === 'Not inspected')]);
  D.push(['Open faults', faultN(list)]);
  D.push(['Control Technique valid', cnt(list, a => ctState(a).k === 'valid')]);
  D.push(['Control Technique expiring within 30 days', cnt(list, a => ctState(a).k === 'soon')]);
  D.push(['Control Technique expired', cnt(list, a => ctState(a).k === 'expired')]);
  D.push(['No Control Technique on file', cnt(list, a => ctState(a).k === 'none')]);
  D.push(['Assets with a duplicate reference', cnt(list, a => dupIds.has(a.id))]);
  D.push([]);
  D.push(['SITE VERIFICATION', 'Count', 'Meaning']);
  { const ac = auditCounts(list); ['ok', 'action', 'unrecorded', 'ghost'].forEach(k => D.push([AUDIT[k].label, ac[k], AUDIT[k].def])); }
  D.push([]);
  D.push(['BY CATEGORY', 'Total', 'Operational', 'Running with defects', 'Down', 'Not inspected', 'Open faults', 'CT missing or expired']);
  SHEETS.forEach(([, c]) => { const l = catList(c); D.push([c, l.length, cnt(l, a => a.status === 'Operational' || a.status === 'Standby'), cnt(l, a => a.status === 'Running with defects'), cnt(l, a => DOWN.includes(a.status)), cnt(l, a => a.status === 'Not inspected'), faultN(l), ctBadN(l)]); });
  D.push(['Total', list.length, cnt(list, a => a.status === 'Operational' || a.status === 'Standby'), cnt(list, a => a.status === 'Running with defects'), cnt(list, a => DOWN.includes(a.status)), cnt(list, a => a.status === 'Not inspected'), faultN(list), ctBadN(list)]);
  D.push([]);
  D.push(['BY STATUS', 'Trucks', 'Light vehicles', 'Trailers', 'Total']);
  STATUSES.forEach(st => { const n = c => cnt(catList(c), a => a.status === st); D.push([st, n('Truck'), n('Light vehicle'), n('Trailer'), cnt(list, a => a.status === st)]); });
  const attn = list.filter(a => faultsOf(a).length || DOWN.includes(a.status) || a.status === 'Running with defects' || ['expired', 'soon'].includes(ctState(a).k));
  D.push([]);
  D.push(['NEEDS ATTENTION', 'Category', 'Plate', 'Status', 'CT expiry', 'Open faults']);
  if (attn.length) attn.forEach(a => D.push([idLabel(a), a.cat, a.plate, a.status, a.ctExpiry ? fmtDate(a.ctExpiry) : 'None', faultsOf(a).length])); else D.push(['Nothing flagged']);
  if ((m.remarks || '').trim()) { D.push([]); D.push(['REMARKS']); D.push([m.remarks.trim()]); }
  const wd = XLSX.utils.aoa_to_sheet(D);
  wd['!cols'] = [{ wch: 46 }, { wch: 16 }, { wch: 16 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 22 }];
  if (sc.has('summary')) XLSX.utils.book_append_sheet(wb, wd, 'Dashboard');

  // One tab per category
  if (sc.has('register')) SHEETS.forEach(([tab, c]) => {
    const r = rows(catList(c));
    const ws = XLSX.utils.json_to_sheet(r.length ? r : [{ 'Note': 'No assets in this category' }]);
    ws['!cols'] = Object.keys(r[0] || { a: 1 }).map(k => ({ wch: Math.max(12, Math.min(40, k.length + 4)) }));
    XLSX.utils.book_append_sheet(wb, ws, tab);
  });

  // Site verification
  if (sc.has('verify')) { const order = ['action', 'unrecorded', 'ghost', 'ok'];
    const vr = list.slice().sort((a, b) => order.indexOf(auditOf(a).k) - order.indexOf(auditOf(b).k)).map(a => ({ 'Audit category': AUDIT[auditOf(a).k].label, 'Category': a.cat, 'GCF No': a.gcfNo, 'Internal No': a.internalNo, 'Plate': a.plate, 'Description': a.description, 'Sighted on site': a.sighted || a.unrecorded ? 'Yes' : 'No', 'Date sighted': a.sightedDate ? fmtDate(a.sightedDate) : '', 'GCF sticker applied': a.sticker ? 'Yes' : 'No', 'CT expiry': a.ctExpiry ? fmtDate(a.ctExpiry) : 'None', 'Action needed': auditOf(a).issues.join('; '), 'Reason not sighted': auditOf(a).k === 'ghost' ? a.unaccReason : '', 'Notes': a.notes }));
    const wv = XLSX.utils.json_to_sheet(vr.length ? vr : [{ Note: 'No assets' }]); wv['!cols'] = [26, 14, 12, 12, 14, 24, 10, 13, 10, 13, 34, 32, 40].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, wv, 'Site verification'); }
  // CT register
  if (sc.has('ct')) { const cr = ctRows(list).map(({ a, c, status }) => ({ 'GCF No': a.gcfNo, 'Internal No': a.internalNo, 'Plate': a.plate, 'Description': a.description, 'Category': a.cat, 'Site': a.site, 'CT certificate no': a.ctNo, 'CT issue date': a.ctIssue ? fmtDate(a.ctIssue) : '', 'CT expiry date': a.ctExpiry ? fmtDate(a.ctExpiry) : '', 'Days left': c.d === null ? '' : c.d, 'Status': status, 'CT sticker on vehicle': a.ctSticker ? 'Yes' : 'No', 'Sighted on site': a.sighted || a.unrecorded ? 'Yes' : 'No', 'Confirmed': a.ctConfirmed === false ? 'NOT YET' : 'Yes' }));
    const wc = XLSX.utils.json_to_sheet(cr.length ? cr : [{ Note: 'No assets' }]); wc['!cols'] = [10, 12, 14, 26, 14, 14, 18, 13, 13, 9, 24, 12, 12, 11].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, wc, 'CT register'); }
  if (sc.has('docreg')) { const dr = docRows(list); const wd = XLSX.utils.json_to_sheet(dr.length ? dr : [{ Note: 'No assets' }]); wd['!cols'] = [10, 12, 14, 26, 14, 32, 13, 11, 13, 9, 20].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, wd, 'Document register'); }
  // Faults
  const fl = []; list.forEach(a => faultsOf(a).forEach(f => fl.push({ 'Category': a.cat, 'GCF No': a.gcfNo, 'Internal No': a.internalNo, 'Plate': a.plate, 'Description': a.description, 'Checklist item': f.item, 'Fault detail': f.note })));
  const wf = XLSX.utils.json_to_sheet(fl.length ? fl : [{ 'Note': 'No open faults' }]);
  wf['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 36 }, { wch: 40 }];
  if (sc.has('faults')) XLSX.utils.book_append_sheet(wb, wf, 'Open faults');

  if (window.AR && AR.extra) AR.extra.sheets(wb, sc);
  if (!wb.SheetNames.length) { const w0 = XLSX.utils.aoa_to_sheet([['Nothing to report for this report type.']]); XLSX.utils.book_append_sheet(wb, w0, 'Report'); }
  return wb;
}
function exportCsv(list, name) {
  computeDups();
  const r = rows(list); if (!r.length) return toast('Nothing to export');
  const keys = Object.keys(r[0]), q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = '﻿' + [keys.map(q).join(','), ...r.map(o => keys.map(k => q(o[k])).join(','))].join('\r\n');
  download(`${name}-${todayISO()}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}
$('#dXlsx').onclick = () => exportXlsx(S.assets, 'Asset-Register', new Set(RTYPES.full.sec));
$('#dCsv').onclick = () => exportCsv(S.assets, 'Asset-Register');

/* ---------- backup ---------- */
$('#bkSave').onclick = () => download(`asset-register-backup-${todayISO()}.json`, new Blob([JSON.stringify(S)], { type: 'application/json' }));
$('#bkFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.assets)) throw 0; S = Object.assign(S, d); S.tomb = S.tomb || []; S.sel = S.sel || []; const now = new Date().toISOString(); S.assets.forEach(a => { if (!a.updated) a.updated = now; }); save(); scheduleSync(); toast(`Restored ${S.assets.length} assets`); go('register'); }
  catch (err) { toast('That file is not a valid backup.'); }
});
$('#wipe').onclick = () => { if (confirm('Delete every asset on this device?') && confirm('Really delete all assets? Save a backup first if unsure.')) { const now = new Date().toISOString(); S.assets.forEach(a => S.tomb.push({ id: a.id, t: now })); S.assets = []; S.sel = []; S.banner = false; save(); scheduleSync(); toast('All assets deleted'); go('register'); } };

/* ---------- import ---------- */
function mapHeader(h) {
  const n = String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!n) return null;
  if (n.includes('description') || n.startsWith('desc')) return 'description';
  if (n === 'dept' || n === 'department') return 'dept';
  if (n.startsWith('damage') || n.startsWith('issues')) return 'damage';
  if (n.startsWith('workrequired')) return 'work';
  if (n === 'priority') return 'priority';
  if (n.startsWith('responsible')) return 'responsible';
  if (n === 'docstatus') return 'ctDoc';
  if (n.startsWith('ctcert') || n === 'ctno' || n === 'certificateno') return 'ctNo';
  if (n.startsWith('issue')) return 'ctIssue';
  if (n.startsWith('expiry') || n.startsWith('expiration')) return 'ctExpiry';
  if (n.startsWith('copyinasset')) return 'inFolder';
  if (n.startsWith('copygiven')) return 'givenDriver';
  if (n.startsWith('gcf') || n === 'fleetno' || n === 'assetno' || n === 'fleet') return 'gcfNo';
  if (n.startsWith('internal') || n === 'unitno' || n === 'trailerno' || n === 'trailer' || n === 'horseno' || n === 'horse') return 'internalNo';
  if (n === 'vehicle' || n === 'makemodel' || n === 'model') return 'description';
  if (n.startsWith('plate') || n.startsWith('reg')) return 'plate';
  if (n === 'category' || n === 'type' || n === 'class') return 'cat';
  if (n === 'status') return 'ctDoc';
  if (n.startsWith('action') || n.startsWith('note') || n === 'remarks' || n === 'comments') return 'notes';
  if (n.startsWith('vin') || n.startsWith('chassis')) return 'vin';
  if (n === 'site' || n === 'location') return 'site';
  if (n.startsWith('driver') || n.startsWith('custodian')) return 'custodian';
  if (n.startsWith('odo') || n.startsWith('km') || n.startsWith('hours')) return 'odo';
  return null;
}
function toISO(v) {
  if (v === '' || v == null) return '';
  let d;
  if (v instanceof Date) d = new Date(v.getTime() + 12 * 3600e3);
  else { const t = Date.parse(String(v)); if (isNaN(t)) return ''; d = new Date(t + 12 * 3600e3 - new Date(t).getTimezoneOffset() * 0); }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function catFromText(t) {
  t = String(t || '').toLowerCase();
  if (/trail|trl\b|semi|flat ?deck|flatbed|lowbed|low bed|tanker|tautliner|skeleton|interlink|link\b|tri-?axle|side ?tipper|tipper trailer|bowser|dolly|drawbar/.test(t)) return 'Trailer';
  if (/\bhorse|\btruck|tractor unit|prime mover|tipper truck|howo|sinotruk|\blpt|scania|fuso|volvo fh|\bman tg|mercedes actros|actros|\btru\b|\btrk\b/.test(t)) return 'Truck';
  if (/light|\blv\b|hilux|landcruiser|land cruiser|scorpio|pickup|bakkie|\bsuv\b|surf|ranger|prado|fortuner/.test(t)) return 'Light vehicle';
  return '';
}
function guessCat(raw, desc, internal, sheetName) {
  const r = String(raw || '').trim();
  if (r) { const c = catFromText(r) || (/^light|^lv|vehicle|car/i.test(r) ? 'Light vehicle' : ''); if (c) return c; }
  const sh = catFromText(sheetName); if (sh) return sh;
  const d = catFromText(desc); if (d) return d;
  const i = String(internal || '').trim().toLowerCase();
  if (/^(trl|trailer)/.test(i)) return 'Trailer';
  if (/^(tru|trk|hs|horse)/.test(i)) return 'Truck';
  if (/^lv/.test(i)) return 'Light vehicle';
  return 'Light vehicle';
}
const keyOf = a => (a.gcfNo || a.internalNo || a.plate || a.description || '').toLowerCase().replace(/\s+/g, '');

function importSheet(ws, sheetName) {
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', cellDates: true });
  let hi = grid.findIndex((r, i) => i < 15 && r.filter(c => mapHeader(c)).length >= 3);
  if (hi < 0) { toast('Could not find a header row with columns like GCF No, Plate, Description.'); return; }
  const map = grid[hi].map(mapHeader);
  let added = 0, updated = 0;
  grid.slice(hi + 1).forEach(r => {
    const o = {}; map.forEach((k, i) => { if (k && o[k] === undefined && r[i] !== '' && r[i] != null) o[k] = r[i]; });
    if (!(o.gcfNo || o.internalNo || o.plate || o.description)) return;
    if (typeof o.gcfNo === 'number' && !o.internalNo && !o.plate && !o.description) return;
    const a = blank();
    ['gcfNo', 'internalNo', 'description', 'plate', 'vin', 'site', 'dept', 'custodian', 'odo', 'ctNo', 'ctDoc', 'notes'].forEach(k => { if (o[k] != null) a[k] = String(o[k]).trim(); });
    const extra = [o.damage && 'Issues found: ' + o.damage, o.work && 'Work required: ' + o.work, o.priority && 'Priority: ' + o.priority, o.responsible && 'Responsible: ' + o.responsible].filter(Boolean);
    if (extra.length) a.notes = [a.notes, ...extra].filter(Boolean).join('\n');
    a.ctIssue = toISO(o.ctIssue); a.ctExpiry = toISO(o.ctExpiry);
    a.inFolder = /^y/i.test(String(o.inFolder || '')); a.givenDriver = /^y/i.test(String(o.givenDriver || ''));
    a.cat = guessCat(o.cat, a.description, a.internalNo, sheetName);
    if (/workshop/i.test(a.notes)) a.status = 'In workshop';
    a.updated = new Date().toISOString();
    const ex = S.assets.find(x => keyOf(x) && keyOf(x) === keyOf(a));
    if (ex) { Object.keys(a).forEach(k => { if (!['id', 'checks', 'status'].includes(k) && a[k] !== '' && a[k] !== false) ex[k] = a[k]; }); ex.unrecorded = false; ex.updated = a.updated; updated++; }
    else { S.assets.push(a); added++; }
  });
  S.banner = false; save(); scheduleSync(); closeModal(); computeDups(); toast(`Imported: ${added} added, ${updated} updated${dupIds.size ? '. ' + dupIds.size + ' assets share a reference, see Duplicate references in the filter.' : ''}`); go('register');
}
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!window.XLSX) return toast('Import library not loaded. Reload the app.');
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
    if (wb.SheetNames.length === 1) return importSheet(wb.Sheets[wb.SheetNames[0]], wb.SheetNames[0]);
    const m = $('#modal'); m.hidden = false;
    m.innerHTML = `<div class="box"><h3>Which sheet do you want to import?</h3>${wb.SheetNames.map((n, i) => `<button class="btn" data-sh="${i}">${esc(n)}</button>`).join('')}<button class="link" id="mClose">Cancel</button></div>`;
    m.onclick = ev => { const b = ev.target.closest('[data-sh]'); if (b) importSheet(wb.Sheets[wb.SheetNames[+b.dataset.sh]], wb.SheetNames[+b.dataset.sh]); else if (ev.target.id === 'mClose' || ev.target === m) closeModal(); };
  } catch (err) { toast('Could not read that file.'); }
});




/* ---------- manual document checklist (printable Excel) ---------- */
const MC_SETS = {
  'Truck': ['Carte rose', 'Route authorization', 'Insurance', 'Controle Technique', 'Parking', 'Vignette', 'Immatriculation'],
  'Light vehicle': ['Insurance', 'Controle Technique', 'Immatriculation', 'Carte rose', 'Vignette'],
  'Trailer': ['Route authorization', 'Insurance', 'Controle Technique', 'Stationnement (Parking)', 'Vignette', 'Immatriculation']
};
const MC_TITLE = { 'Truck': 'Trucks', 'Light vehicle': 'Light vehicles', 'Trailer': 'Trailers' };
const MC_COL = { 'Truck': 'FF2B5FA8', 'Light vehicle': 'FF2E7D4F', 'Trailer': 'FFB8892B' };
async function manualChecklist(list, filled) {
  await loadScript('exceljs.min.js');
  const m = repMeta(), X = new ExcelJS.Workbook(); X.creator = m.prepared || m.company || 'Fleet and Logistics App'; X.created = new Date(); X.title = 'Document checklist';
  const thin = { style: 'thin', color: { argb: XL.line } }, box = { top: thin, left: thin, bottom: thin, right: thin };
  const med = { style: 'medium', color: { argb: XL.navy } };
  let made = 0;
  CATS.forEach(cat => {
    const items = list.filter(a => a.cat === cat); if (!items.length) return; made++;
    const docTy = docTypesOf({ cat }), docs = docTy.map(DN), accent = MC_COL[cat], nDoc = docs.length, firstDoc = 5, lastDoc = firstDoc + nDoc * 3 - 1, notesCol = lastDoc + 1, total = notesCol;
    const ws = X.addWorksheet(MC_TITLE[cat], { views: [{ showGridLines: false, state: 'frozen', ySplit: 6 }], properties: { tabColor: { argb: accent } } });
    const widths = [5, 19, 14, 24].concat(Array(nDoc * 3).fill(5.4), [34]), wPt = widths.reduce((n, w) => n + (w * 7 + 5) * 0.75, 0), scale = Math.max(50, Math.min(100, Math.floor(798 / wPt * 100) - 2)), RH = 30, HEAD = 140, NOTES = 118, perMax = Math.max(6, Math.floor((520 * 100 / scale - HEAD - NOTES) / RH)), pages = Math.ceil(items.length / perMax), per = Math.ceil(items.length / pages);
    ws.pageSetup = { paperSize: 9, orientation: 'landscape', scale, horizontalCentered: true, margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.55, header: 0.2, footer: 0.25 }, printTitlesRow: '1:6' };
    ws.headerFooter = { oddFooter: `&L&8${(m.company || '').replace(/&/g, '&&')} - Document checklist - ${MC_TITLE[cat]}&C&8Checked by: ______________________   Date: ____________&R&8Page &P of &N` };
    ws.getColumn(1).width = 5; ws.getColumn(2).width = 19; ws.getColumn(3).width = 14; ws.getColumn(4).width = 24;
    for (let c = firstDoc; c <= lastDoc; c++) ws.getColumn(c).width = 5.4;
    ws.getColumn(notesCol).width = 34;
    // title band
    ws.mergeCells(1, 1, 1, total); const t = ws.getCell(1, 1); t.value = `DOCUMENT CHECKLIST  -  ${MC_TITLE[cat].toUpperCase()}`; t.font = { name: 'Calibri', size: 18, bold: true, color: { argb: XL.white } }; t.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(1).height = 34;
    for (let c = 1; c <= total; c++) ws.getCell(1, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy } };
    ws.mergeCells(2, 1, 2, total); const u = ws.getCell(2, 1); u.value = [m.company, m.site ? 'Site: ' + m.site : '', 'Date: ' + fmtDate(m.date), items.length + ' ' + MC_TITLE[cat].toLowerCase()].filter(Boolean).join('     |     '); u.font = { name: 'Calibri', size: 10.5, color: { argb: XL.white } }; u.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(2).height = 20;
    for (let c = 1; c <= total; c++) ws.getCell(2, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.navy2 } };
    ws.mergeCells(3, 1, 3, total); const k = ws.getCell(3, 1); k.value = (filled ? 'Ticks come from the app. ' : 'Tick each box by hand. ') + 'O = original held in file     C = copy held in file     V = seen on the vehicle (e.g. stuck on the windscreen).  An empty box means not yet verified, not missing.'; k.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF5A6478' } }; k.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(3).height = 18;
    for (let c = 1; c <= total; c++) ws.getCell(3, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL.goldSoft } };
    ws.getRow(4).height = 6;
    // group header (row 5) + sub header (row 6)
    ws.getRow(5).height = 44; ws.getRow(6).height = 18;
    const head = (r, c, v, o) => { const x = ws.getCell(r, c); if (v !== null) x.value = v; x.font = { name: 'Calibri', size: o && o.size || 10, bold: true, color: { argb: XL.white } }; x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, textRotation: o && o.rot || 0 }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o && o.fill || accent } }; x.border = { top: thin, left: thin, bottom: thin, right: thin }; };
    ['No.', 'GCF / Internal no', 'Reg no', 'Description'].forEach((h, i) => { ws.mergeCells(5, i + 1, 6, i + 1); head(5, i + 1, h, { fill: XL.navy2 }); head(6, i + 1, null, { fill: XL.navy2 }); });
    docs.forEach((d, i) => { const c = firstDoc + i * 3, fl = i % 2 ? accent : XL.navy2; ws.mergeCells(5, c, 5, c + 2); head(5, c, d, { fill: fl, size: 9 }); head(5, c + 1, null, { fill: fl }); head(5, c + 2, null, { fill: fl }); head(6, c, 'O', { fill: fl }); head(6, c + 1, 'C', { fill: fl }); head(6, c + 2, 'V', { fill: fl }); });
    ws.mergeCells(5, notesCol, 6, notesCol); head(5, notesCol, 'Notes', { fill: XL.navy2 }); head(6, notesCol, null, { fill: XL.navy2 });
    // rows
    items.forEach((a, i) => {
      const r = 7 + i; ws.getRow(r).height = RH; const zebra = i % 2 ? XL.zebra : XL.white;
      const set = (c, v, o) => { const x = ws.getCell(r, c); x.value = v; x.font = { name: 'Calibri', size: o && o.size || 10.5, bold: !!(o && o.bold) }; x.alignment = { horizontal: o && o.h || 'left', vertical: 'middle', wrapText: true, indent: o && o.h ? 0 : 1 }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebra } }; x.border = box; };
      set(1, i + 1, { h: 'center', size: 9.5 }); set(2, [a.gcfNo, a.internalNo].filter(Boolean).join(' / ') || '-', { bold: true }); set(3, a.plate || '', { bold: true }); set(4, a.description || '', { size: 9.5 });
      for (let c = firstDoc; c <= lastDoc; c++) { const di = Math.floor((c - firstDoc) / 3), ki = (c - firstDoc) % 3, inf = docInfo(a, docTy[di]), on = filled && (ki === 0 ? inf.o : ki === 1 ? inf.c : inf.v); set(c, on ? '☑' : '☐', { h: 'center', size: 14 }); ws.getCell(r, c).font = { name: 'Segoe UI Symbol', size: 14, bold: !!on, color: { argb: on ? 'FF1E7B4B' : 'FF3A4660' } }; }
      for (let d = 1; d < nDoc; d++) ws.getCell(r, firstDoc + d * 3).border = Object.assign({}, box, { left: med });
      ws.getCell(r, firstDoc).border = Object.assign({}, box, { left: med });
      set(notesCol, filled ? (() => { const st = docStats(a), nv = st.rows.filter(x => !x.o && !x.c && !x.v).map(x => DN(x.t)), ex = st.rows.filter(x => x.k === 'expired').map(x => DN(x.t)); return [nv.length === st.rows.length ? 'Nothing verified yet' : nv.length ? 'Not yet verified: ' + nv.join(', ') : 'All verified', ex.length ? 'EXPIRED: ' + ex.join(', ') : ''].filter(Boolean).join('. '); })() : '', { size: 9 });
      if ((i + 1) % per === 0 && i + 1 < items.length) ws.getRow(r).addPageBreak();
    });
    // notes area
    let r = 7 + items.length + 1;
    ws.mergeCells(r, 1, r, total); const nh = ws.getCell(r, 1); nh.value = 'GENERAL NOTES'; nh.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: XL.white } }; nh.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(r).height = 20;
    for (let c = 1; c <= total; c++) ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: accent } };
    for (let n = 1; n <= 3; n++) { r++; ws.mergeCells(r, 1, r, total); ws.getRow(r).height = 24; for (let c = 1; c <= total; c++) ws.getCell(r, c).border = { bottom: thin }; }
    r += 2; ws.mergeCells(r, 1, r, 8); ws.mergeCells(r, 9, r, total); ws.getRow(r).height = 24;
    const sg = ws.getCell(r, 1); sg.value = 'Checked by (name and signature):'; sg.font = { name: 'Calibri', size: 10, bold: true }; sg.alignment = { vertical: 'bottom' };
    const sd = ws.getCell(r, 9); sd.value = 'Date:'; sd.font = { name: 'Calibri', size: 10, bold: true }; sd.alignment = { vertical: 'bottom' };
    for (let c = 1; c <= total; c++) ws.getCell(r, c).border = { bottom: { style: 'thin', color: { argb: XL.navy } } };
    ws.pageSetup.printArea = `A1:${ws.getColumn(total).letter}${r}`;
  });
  if (!made) return toast('No trucks, light vehicles or trailers to list');
  const buf = await X.xlsx.writeBuffer();
  download(`Document-Checklist${filled ? '-with-ticks' : ''}-${todayISO()}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  toast('Checklist ready: open it and print');
}
const mcRun = filled => { const l = S.sel.length ? S.assets.filter(a => S.sel.includes(a.id)) : filtered(); if (!l.length) return toast('No assets shown'); toast('Building checklist...'); manualChecklist(l.slice().sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || (a.internalNo || a.gcfNo).localeCompare(b.internalNo || b.gcfNo, undefined, { numeric: true })), filled).catch(e => toast('Could not build: ' + e.message)); };
$('#mcBtn').onclick = () => mcRun(false); $('#mcBtn2').onclick = () => mcRun(true);

/* ---------- update status etc. from an edited Excel report ---------- */
$('#statusFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!canEdit()) return toast('Your role cannot update assets.');
  if (!window.XLSX) return toast('Excel library not loaded. Reload the app.');
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    const norm = v => String(v == null ? '' : v).trim(), low = v => norm(v).toLowerCase().replace(/\s+/g, '');
    const yes = v => /^y/i.test(norm(v));
    const changes = []; let rowsSeen = 0, unmatched = 0;
    ['Trucks', 'Light vehicles', 'Trailers'].forEach(sn => {
      const ws = wb.Sheets[sn]; if (!ws) return;
      const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      const hi = grid.findIndex((r, i) => i < 10 && r.includes('Status') && (r.includes('GCF No') || r.includes('Plate'))); if (hi < 0) return;
      const H = grid[hi], ix = n => H.indexOf(n);
      grid.slice(hi + 1).forEach(r => {
        const gcf = norm(r[ix('GCF No')]), int = norm(r[ix('Internal No')]), plate = norm(r[ix('Plate')]); if (!gcf && !int && !plate) return; rowsSeen++;
        const a = S.assets.find(x => low(x.gcfNo) === low(gcf) && low(x.internalNo) === low(int) && (gcf || int)) || (plate && S.assets.find(x => low(x.plate) === low(plate)));
        if (!a) { unmatched++; return; }
        const ch = {};
        const st = norm(r[ix('Status')]); if (st && STATUSES.includes(st) && st !== a.status) ch.status = st;
        if (ix('Sighted on site') >= 0 && norm(r[ix('Sighted on site')])) { const v = yes(r[ix('Sighted on site')]); if (v !== !!a.sighted) { ch.sighted = v; ch.sightedDate = v ? todayISO() : ''; } }
        if (ix('GCF sticker applied') >= 0 && norm(r[ix('GCF sticker applied')])) { const v = yes(r[ix('GCF sticker applied')]); if (v !== !!a.sticker) ch.sticker = v; }
        const nt = norm(r[ix('Notes')]); if (ix('Notes') >= 0 && nt && nt !== norm(a.notes)) ch.notes = nt;
        if (Object.keys(ch).length) changes.push({ a, ch });
      });
    });
    if (!rowsSeen) return toast('No Trucks, Light vehicles or Trailers sheets found. Use a report exported from this app.');
    const m = $('#modal'); m.hidden = false;
    const desc = ({ a, ch }) => `<li><b>${esc(idLabel(a))}</b>${a.plate ? ' ' + esc(a.plate) : ''}: ${[ch.status && `status ${esc(a.status)} &rarr; <b>${esc(ch.status)}</b>`, ch.sighted !== undefined && `sighted ${ch.sighted ? 'Yes' : 'No'}`, ch.sticker !== undefined && `GCF sticker ${ch.sticker ? 'Yes' : 'No'}`, ch.notes && 'notes changed'].filter(Boolean).join(', ')}</li>`;
    m.innerHTML = `<div class="box"><h3>Update from Excel</h3><p>${changes.length} asset${changes.length === 1 ? '' : 's'} will change${unmatched ? `, ${unmatched} row${unmatched === 1 ? '' : 's'} not matched and skipped` : ''}.</p>${changes.length ? `<ul class="chglist" style="max-height:40vh;overflow:auto;padding-left:18px">${changes.slice(0, 60).map(desc).join('')}${changes.length > 60 ? `<li>and ${changes.length - 60} more</li>` : ''}</ul>` : ''}<div class="row">${changes.length ? '<button class="btn primary" id="stApply">Apply changes</button>' : ''}<button class="btn" id="stNo">Cancel</button></div></div>`;
    $('#stNo').onclick = closeModal;
    if ($('#stApply')) $('#stApply').onclick = () => { const now = new Date().toISOString(); changes.forEach(({ a, ch }) => { Object.assign(a, ch); a.updated = now; }); save(); scheduleSync(); closeModal(); renderRegister(); toast(`${changes.length} asset${changes.length === 1 ? '' : 's'} updated`); };
  } catch (err) { toast('Could not read that file.'); }
});

/* ---------- cloud sync (Supabase) ---------- */
const DB_KEY = 'assetRegister.db', DEFAULT_DB = { url: 'https://eyktpsogyhptxzcizrwn.supabase.co', key: 'sb_publishable_K73DXgOo181KCCCOYhxuNQ_guSTtpuz', name: 'Main database' };
let DB = DEFAULT_DB;
try { const d = JSON.parse(localStorage.getItem(DB_KEY)); if (d && d.url && d.key) DB = d; } catch (e) { /* default */ }
let SB_URL = DB.url, SB_KEY = DB.key;
const AUTH_KEY = 'assetRegister.auth';
let auth = null;
try { auth = JSON.parse(localStorage.getItem(AUTH_KEY)) || null; } catch (e) { auth = null; }
let syncing = false, syncTimer = null, syncMsg = '';
const saveAuth = () => { try { if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); else localStorage.removeItem(AUTH_KEY); } catch (e) { /* ignore */ } };
const ts = v => (v ? (Date.parse(v) || 0) : 0);
function jwtSub(t) { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (e) { return ''; } }

async function authCall(path, body) {
  const r = await fetch(SB_URL + '/auth/v1/' + path, { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.msg || j.error_description || j.message || j.error || ('Error ' + r.status));
  return j;
}
function setSession(j, email) {
  if (!j.access_token) return false;
  auth = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email: (j.user && j.user.email) || email || (auth && auth.email) || '', uid: jwtSub(j.access_token) };
  saveAuth(); return true;
}
async function ensureToken() {
  if (!auth) throw new Error('Not signed in');
  if (auth.exp - Date.now() > 60000) return;
  try { setSession(await authCall('token?grant_type=refresh_token', { refresh_token: auth.refresh })); }
  catch (e) { if (/invalid|expired|not found|revoked|already used/i.test(e.message)) { auth = null; saveAuth(); gate(); } throw e; }
}
async function rest(method, query, body, extra) {
  await ensureToken();
  const r = await fetch(SB_URL + '/rest/v1/' + query, { method, headers: Object.assign({ apikey: SB_KEY, Authorization: 'Bearer ' + auth.access, 'Content-Type': 'application/json' }, extra || {}), body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.message || ('Error ' + r.status)); }
  return method === 'GET' ? r.json() : null;
}
const UPSERT = { Prefer: 'resolution=merge-duplicates,return=minimal' };

function scheduleSync() { if (!auth) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), 1500); }

async function syncNow(manual) {
  if (!auth || syncing) return;
  if (!navigator.onLine) { if (manual) toast('No connection. It will sync when you are online.'); return; }
  syncing = true; syncMsg = 'Syncing...'; renderSync();
  try {
    const rw = !['dispatcher', 'viewer'].includes(roleOf());
    if (rw && S.tomb.length) {
      await rest('POST', 'asset_register?on_conflict=owner,id', S.tomb.map(t => ({ owner: auth.uid, id: t.id, data: {}, deleted: true, updated_at: t.t })), UPSERT);
      S.tomb = [];
    }
    const remote = await rest('GET', 'asset_register?select=id,data,updated_at,deleted&limit=10000');
    const rmap = new Map(remote.map(r => [r.id, r]));
    let pulled = 0;
    for (const r of remote) {
      const l = S.assets.find(a => a.id === r.id);
      if (r.deleted) { if (l && ts(l.updated) <= ts(r.updated_at)) { S.assets = S.assets.filter(a => a.id !== r.id); S.sel = S.sel.filter(x => x !== r.id); pulled++; } continue; }
      if (!l) {
        const k = keyOf(r.data || {});
        const twin = k && S.assets.find(a => keyOf(a) === k && !rmap.has(a.id));
        if (twin) { const old = twin.id; twin.id = r.id; S.sel = S.sel.map(x => x === old ? r.id : x); if (ts(r.updated_at) > ts(twin.updated)) Object.assign(twin, r.data, { id: r.id }); pulled++; continue; }
        S.assets.push(Object.assign({}, r.data, { id: r.id })); pulled++;
      } else if (ts(r.updated_at) > ts(l.updated)) { Object.assign(l, r.data, { id: r.id }); pulled++; }
    }
    if (!rw) { const live = new Set(remote.filter(r => !r.deleted).map(r => r.id)); S.assets = S.assets.filter(a => live.has(a.id)); S.sel = S.sel.filter(x => live.has(x)); S.tomb = []; }
    const toPush = rw ? S.assets.filter(a => { const r = rmap.get(a.id); return !r || ts(a.updated) > ts(r.updated_at); }) : [];
    for (let i = 0; i < toPush.length; i += 200) {
      await rest('POST', 'asset_register?on_conflict=owner,id', toPush.slice(i, i + 200).map(a => ({ owner: auth.uid, id: a.id, data: a, deleted: false, updated_at: a.updated || new Date(0).toISOString() })), UPSERT);
    }
    // deleted rows hold no data (only an id) and are kept 30 days so other phones can remove their copy, then purged
    if (rw) try { await rest('DELETE', 'asset_register?deleted=eq.true&updated_at=lt.' + encodeURIComponent(new Date(Date.now() - 30 * 864e5).toISOString())); } catch (e) { /* retry next sync */ }
    S.lastSync = new Date().toISOString(); save();
    syncMsg = `Synced ${new Date().toLocaleTimeString()}. ${pulled} received, ${toPush.length} sent.`;
    if (manual) toast('Sync complete');
    if (current === 'register') renderRegister();
  } catch (e) {
    syncMsg = 'Sync failed: ' + e.message;
    if (manual) toast(syncMsg);
  } finally { syncing = false; renderSync(); }
}

const PIN_SUFFIX = 'Fleet#Pin26', PIN_DOMAIN = '@fleet.local';
let emailMode = false, usersCache = null, usersMsg = '';
function roleOf() { try { return JSON.parse(atob(auth.access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).app_metadata.role || ''; } catch (e) { return ''; } }
async function doAuth(ids) {
  ids = ids || { u: '#sbUser', p: '#sbPin', err: null };
  const fail = m => { if (ids.err && $(ids.err)) $(ids.err).textContent = m; else toast(m); };
  const who = $(ids.u).value.trim().toLowerCase(), pw = $(ids.p).value;
  let email, password;
  if (emailMode) { email = who; password = pw; if (!email || !password) return fail('Enter your email and password.'); }
  else {
    if (!/^[a-z0-9._-]{3,20}$/.test(who)) return fail('Enter your username.');
    if (!/^\d{4}$/.test(pw)) return fail('Your PIN is 4 digits.');
    email = who + PIN_DOMAIN; password = pw + PIN_SUFFIX;
  }
  if (!navigator.onLine) return fail('No connection. You need signal for the first sign in.');
  const btn = $('#lgBtn'); if (btn && ids.err) { btn.disabled = true; btn.textContent = 'Signing in...'; }
  try {
    const j = await authCall('token?grant_type=password', { email, password });
    if (!setSession(j, email)) return fail('Sign in failed.');
    await rememberSecret(password === undefined ? pw : pw); locked = false; failCount = 0; usersCache = null; liveTokens = null; gate(); toast('Signed in'); if (window.AR && AR.onAuth) AR.onAuth(); await syncNow(true);
  } catch (e) { fail(/invalid login/i.test(e.message) ? 'Wrong username or PIN.' : e.message); }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Sign in'; } }
}
/* ---------- app lock (locks when the phone locks) ---------- */
const PINH_KEY = 'assetRegister.pinhash';
let isReload = false; try { const nv = performance.getEntriesByType('navigation')[0]; isReload = !!nv && nv.type === 'reload'; } catch (e) { /* ignore */ }
let locked = !!auth && !isReload, failCount = 0;
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
async function hashSecret(secret, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, k, 256));
}
async function rememberSecret(secret) {
  try { const salt = crypto.getRandomValues(new Uint8Array(16)); localStorage.setItem(PINH_KEY, JSON.stringify({ uid: auth.uid, salt: b64(salt), hash: await hashSecret(secret, salt) })); } catch (e) { /* no crypto: lock falls back to re-login */ }
}
function lockApp() { if (auth && !locked) { locked = true; failCount = 0; closeModalSafe(); gate(); } }
function closeModalSafe() { }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') lockApp(); });
function signOutNow() { auth = null; saveAuth(); locked = false; try { localStorage.removeItem(PINH_KEY); } catch (e) { /* ignore */ } usersCache = null; liveTokens = null; if (window.AR && AR.onAuth) AR.onAuth(); gate(); renderSync(); }
async function tryUnlock() {
  const pin = $('#ulPin').value, err = $('#ulErr');
  let rec = null; try { rec = JSON.parse(localStorage.getItem(PINH_KEY)); } catch (e) { rec = null; }
  if (!rec || rec.uid !== auth.uid) { signOutNow(); return; } // session from before the lock existed: sign in once more
  if (!pin) { err.textContent = 'Enter your ' + (auth.email.endsWith(PIN_DOMAIN) ? 'PIN' : 'password') + '.'; return; }
  let ok = false; try { ok = (await hashSecret(pin, unb64(rec.salt))) === rec.hash; } catch (e) { ok = false; }
  if (ok) { locked = false; failCount = 0; gate(); if (window.AR && AR.onView) AR.onView(current); scheduleSync(); return; }
  failCount++;
  if (failCount >= 5) { signOutNow(); const le = $('#lgErr'); if (le) le.textContent = 'Too many wrong attempts. Sign in again.'; return; }
  err.textContent = `Wrong ${auth.email.endsWith(PIN_DOMAIN) ? 'PIN' : 'password'}. ${5 - failCount} tries left.`; if ($('#login')._reset) $('#login')._reset(true); else { $('#ulPin').value = ''; $('#ulPin').focus(); }
}
/* ---------- PIN pad ---------- */
const padHTML = () => `<div class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}" aria-label="${n}">${n}</button>`).join('')}<button type="button" class="pad-s" data-k="clear" aria-label="Clear">Clear</button><button type="button" data-k="0" aria-label="0">0</button><button type="button" class="pad-s" data-k="back" aria-label="Delete">&#9003;</button></div>`;
function bindPad(root, input, onFull) {
  const upd = () => $$('.dots i', root).forEach((d, i) => d.classList.toggle('on', i < input.value.length));
  const press = k => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement !== input) document.activeElement.blur();
    if (k === 'back') input.value = input.value.slice(0, -1); else if (k === 'clear') input.value = ''; else if (input.value.length < 4) input.value += k;
    upd(); if (navigator.vibrate) navigator.vibrate(8);
    if (input.value.length === 4) setTimeout(onFull, 120);
  };
  $$('.pad button', root).forEach(b => b.onclick = () => press(b.dataset.k));
  root._reset = (shake) => { input.value = ''; upd(); if (shake) { const d = $('.dots', root); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); } };
  root._key = e => { if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && document.activeElement !== input) return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('back'); else if (e.key === 'Escape') press('clear'); };
}
document.addEventListener('keydown', e => { const el = $('#login'); if (el && !el.hidden && el._key) el._key(e); });
/* ---------- login screen ---------- */
function gate() {
  const el = $('#login'); if (!el) return;
  document.body.classList.toggle('locked', !auth || locked);
  el.hidden = !!auth && !locked;
  if (auth && locked) {
    const nm = auth.email.endsWith(PIN_DOMAIN) ? auth.email.slice(0, -PIN_DOMAIN.length) : auth.email, pinUser = auth.email.endsWith(PIN_DOMAIN);
    el.innerHTML = `<form class="lg-box" id="ulForm" autocomplete="off">
      <img src="icons/icon-192.png" alt="" width="72" height="72"><h1>Locked</h1><div class="lg-sub">Signed in as <b>${esc(nm)}</b></div>
      ${pinUser ? `<div class="lg-sub">Enter your PIN</div><input id="ulPin" type="hidden">${padHTML()}` : '<label>Password<input id="ulPin" type="password" autocomplete="off"></label>'}
      <div class="lg-err" id="ulErr" role="alert"></div>
      ${pinUser ? '' : '<button class="btn primary" type="submit">Unlock</button>'}
      <button class="link" id="ulOut" type="button">Sign in as someone else</button>
      <div class="lg-foot">The app locks when the screen locks or you leave it.</div></form>`;
    $('#ulForm').onsubmit = e => { e.preventDefault(); tryUnlock(); };
    if (pinUser) bindPad(el, $('#ulPin'), tryUnlock);
    $('#ulOut').onclick = () => { if (confirm('Sign out? You will need a connection to sign in again.')) signOutNow(); };
    if (!pinUser) setTimeout(() => { const u = $('#ulPin'); if (u) u.focus(); }, 50);
    return;
  }
  if (auth) return;
  el.innerHTML = `<form class="lg-box" id="lgForm" autocomplete="on">
    <img src="icons/icon-192.png" alt="" width="72" height="72">
    <h1>Fleet and Logistics App</h1><div class="lg-sub">${esc(S.settings.company || 'GoCongo')} · ${esc(S.settings.site || 'Malambwe')}</div>
    <label>${emailMode ? 'Email' : 'Username'}<input id="lgUser" autocapitalize="none" autocorrect="off" autocomplete="username" ${emailMode ? 'type="email"' : ''}></label>
    ${emailMode ? '<label>Password<input id="lgPin" type="password" autocomplete="current-password"></label>' : `<input id="lgPin" type="hidden"><div class="lg-sub" style="margin-top:2px">Enter your PIN</div>${padHTML()}`}
    <div class="lg-err" id="lgErr" role="alert"></div>
    ${emailMode ? '<button class="btn primary" id="lgBtn" type="submit">Sign in</button>' : ''}
    <button class="link" id="lgMode" type="button">${emailMode ? 'Use username and PIN' : 'Use email and password instead'}</button>
    <div class="lg-foot">Ask your admin for a username and PIN.<br>Database: ${esc(DB.name || DB.url)}</div></form>`;
  const submitLogin = async () => { await doAuth({ u: '#lgUser', p: '#lgPin', err: '#lgErr' }); if (!auth && el._reset) { el._reset(true); if (!$('#lgUser').value.trim()) $('#lgUser').focus(); } };
  $('#lgForm').onsubmit = e => { e.preventDefault(); submitLogin(); };
  el._key = null; if (!emailMode) bindPad(el, $('#lgPin'), submitLogin);
  $('#lgMode').onclick = () => { emailMode = !emailMode; gate(); };
  setTimeout(() => { const u = $('#lgUser'); if (u) u.focus(); }, 50);
}
async function adminCall(body) {
  await ensureToken();
  const r = await fetch(SB_URL + '/functions/v1/admin-users', { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + auth.access, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('Error ' + r.status));
  return j;
}
async function loadUsers() { try { usersCache = (await adminCall({ action: 'list' })).users; usersMsg = ''; } catch (e) { usersMsg = e.message; } renderUsers(); }
function renderUsers() {
  const el = $('#usersBox'); if (!el) return;
  if (!auth || roleOf() !== 'admin') { el.innerHTML = ''; return; }
  if (!usersCache && !usersMsg) { el.innerHTML = '<p class="muted">Loading users...</p>'; loadUsers(); return; }
  el.innerHTML = `<h3>Users</h3><p class="muted">Admins create the logins. Each user signs in with a username and a 4-digit PIN.</p>
    ${usersMsg ? `<p class="t-bad">${esc(usersMsg)}</p>` : ''}
    <div class="ulist">${(usersCache || []).map(u => `<div class="urow"><div><b>${esc(u.username)}</b>${u.self ? ' (you)' : ''}<div class="muted">${esc(u.name || '')} · ${esc(u.role || 'no role')}${u.pin_login ? '' : ' · email login'}</div></div>
      <div class="uact">${u.pin_login ? `<button class="link" data-pin="${esc(u.id)}">Reset PIN</button>` : ''}${u.self ? '' : `<button class="link" data-role="${esc(u.id)}" data-r="${u.role === 'admin' ? 'office' : 'admin'}">Make ${u.role === 'admin' ? 'office' : 'admin'}</button><button class="link" data-del="${esc(u.id)}" data-n="${esc(u.username)}">Delete</button>`}</div></div>`).join('')}</div>
    <h4>Add user</h4><div class="grid"><label>Username<input id="nuUser" autocapitalize="none" autocomplete="off" placeholder="e.g. jean"></label><label>Name<input id="nuName" autocomplete="off"></label>
    <label>PIN (4 digits)<input id="nuPin" inputmode="numeric" maxlength="4" autocomplete="off"></label><label>Role<select id="nuRole"><option value="viewer">Viewer (read only, reports)</option><option value="dispatcher">Dispatcher (plan trips, checks, start trips)</option><option value="office">Office (everything except users)</option><option value="admin">Admin (also manages users)</option></select></label></div>
    <div class="actions"><button class="btn primary" id="nuAdd">Create user</button></div>`;
  const run = async (fn, ok) => { try { await fn(); toast(ok); await loadUsers(); } catch (e) { toast(e.message); } };
  $('#nuAdd').onclick = () => run(async () => { await adminCall({ action: 'create', username: $('#nuUser').value, name: $('#nuName').value, pin: $('#nuPin').value, role: $('#nuRole').value }); }, 'User created');
  $$('[data-pin]', el).forEach(b => b.onclick = () => { const p = prompt('New 4-digit PIN'); if (p === null) return; run(() => adminCall({ action: 'reset_pin', id: b.dataset.pin, pin: p }), 'PIN changed'); });
  $$('[data-role]', el).forEach(b => b.onclick = () => run(() => adminCall({ action: 'set_role', id: b.dataset.role, role: b.dataset.r }), 'Role changed'));
  $$('[data-del]', el).forEach(b => b.onclick = () => { if (confirm('Delete user ' + b.dataset.n + '? They will no longer be able to sign in.')) run(() => adminCall({ action: 'delete', id: b.dataset.del }), 'User deleted'); });
}
function changePin() {
  const p = prompt('New 4-digit PIN'); if (p === null) return;
  if (!/^\d{4}$/.test(p)) return toast('PIN must be exactly 4 digits.');
  ensureToken().then(() => fetch(SB_URL + '/auth/v1/user', { method: 'PUT', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + auth.access, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: p + PIN_SUFFIX }) }))
    .then(async r => { if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).msg) || 'Could not change PIN'); toast('PIN changed'); }).catch(e => toast(e.message));
}

/* ---------- live Excel links ---------- */
const LIVE_SHEETS = [['assets', 'All assets'], ['trucks', 'Trucks'], ['light-vehicles', 'Light vehicles'], ['trailers', 'Trailers'], ['schedule', 'Weekly schedule', 1], ['prechecks', 'Pre-dispatch checks', 1], ['timers', 'Timers', 1]];
let liveTokens = null, liveMsg = '';
const liveUrl = (t, sh) => `${SB_URL}/functions/v1/report-feed?t=${t}&sheet=${sh}`;
async function loadLive() { try { liveTokens = await rest('GET', 'report_tokens?select=token,label,created_at,last_used_at&order=created_at.desc'); liveMsg = ''; } catch (e) { liveMsg = e.message; liveTokens = liveTokens || []; } renderLive(); }
function renderLive() {
  const el = $('#liveBox'); if (!el) return;
  if (!auth) { el.innerHTML = '<p class="muted">Sign in to create a live Excel link.</p>'; return; }
  if (!liveTokens) { el.innerHTML = '<p class="muted">Loading...</p>'; loadLive(); return; }
  const office = ['office', 'admin'].includes(roleOf());
  el.innerHTML = `<p class="muted">A live link lets Excel pull the latest register, schedule, checks and timers from the cloud. In Excel: Data, Get Data, From Web, paste a link, then press Refresh All whenever you want new figures. Or open the .iqy file in Excel. In Google Sheets use <b>=IMPORTDATA("link")</b>. Anyone holding a link can read that data, so revoke it if it leaks.</p>
    ${liveMsg ? `<p class="t-bad">${esc(liveMsg)}</p>` : ''}
    ${liveTokens.map(t => `<div class="ltoken"><div><b>${esc(t.label || 'Live link')}</b> <span class="muted">created ${esc(fmtDate(t.created_at.slice(0, 10)))}${t.last_used_at ? ', last used ' + esc(fmtDate(t.last_used_at.slice(0, 10))) : ', not used yet'}</span></div>
      ${LIVE_SHEETS.filter(x => !x[2] || office).map(([k, l]) => `<div class="lrow2"><span>${esc(l)}</span><button class="link" data-copy="${esc(liveUrl(t.token, k))}">Copy link</button><button class="link" data-iqy="${esc(liveUrl(t.token, k))}" data-n="${esc(l)}">Excel file</button></div>`).join('')}
      <button class="btn danger" data-rev="${esc(t.token)}">Revoke this link</button></div>`).join('')}
    <p class="muted">The live link brings in plain data only, because Excel cannot keep colours and layout when it refreshes. For the formatted workbook with every report on its own tab, use the button below. It is built fresh each time you tap it.</p>
    <div class="actions"><button class="btn primary" id="liveNew">Create live link</button><button class="btn" id="liveXl">Formatted Excel: all reports</button></div>`;
  $('#liveXl').onclick = () => exportXlsx(S.assets, 'Fleet-Report-All', new Set(RTYPES.full.sec));
  $('#liveNew').onclick = async () => { try { await rest('POST', 'report_tokens', { label: 'Excel link ' + fmtDate(todayISO()) }, { Prefer: 'return=minimal' }); toast('Link created'); } catch (e) { toast(e.message); } loadLive(); };
  $$('[data-copy]', el).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link copied'); } catch (e) { prompt('Copy this link', b.dataset.copy); } });
  $$('[data-iqy]', el).forEach(b => b.onclick = () => download(`Live-${b.dataset.n.replace(/\s+/g, '-')}.iqy`, new Blob([`WEB\r\n1\r\n${b.dataset.iqy}\r\n`], { type: 'text/plain' })));
  $$('[data-rev]', el).forEach(b => b.onclick = async () => { if (!confirm('Revoke this link? Any Excel file using it stops refreshing.')) return; try { await rest('DELETE', 'report_tokens?token=eq.' + b.dataset.rev); toast('Link revoked'); } catch (e) { toast(e.message); } loadLive(); });
}

/* ---------- choose database ---------- */
function renderDb() {
  const el = $('#dbBox'); if (!el) return;
  const custom = DB !== DEFAULT_DB;
  el.innerHTML = `<p class="muted">Connected to: <b>${esc(DB.name || DB.url)}</b><br>${esc(DB.url.replace('https://', ''))}</p>
    <div class="actions"><button class="btn" id="dbChange">Change database</button>${custom ? '<button class="btn" id="dbReset">Back to main database</button>' : ''}</div>`;
  $('#dbChange').onclick = () => {
    openModal2(`<h3>Change database</h3><div class="muted">Enter the Supabase project URL and its publishable (anon) key. You will be signed out. The new project must have the same tables and functions set up. Assets on this phone stay on the phone and sync to the new database after you sign in.</div>
      <label>Name<input id="dbName" placeholder="e.g. Kolwezi site"></label><label>Project URL<input id="dbUrl" inputmode="url" autocapitalize="none" placeholder="https://xxxx.supabase.co"></label><label>Publishable key<input id="dbKey" autocapitalize="none" placeholder="sb_publishable_..."></label>
      <div class="row"><button class="btn primary" id="dbOk">Save and sign out</button><button class="btn" id="dbNo">Cancel</button></div>`);
    $('#dbNo').onclick = closeModal;
    $('#dbOk').onclick = async () => {
      const url = $('#dbUrl').value.trim().replace(/\/+$/, ''), key = $('#dbKey').value.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) return toast('The URL looks like https://xxxx.supabase.co');
      if (key.length < 20) return toast('Paste the publishable key.');
      try { const r = await fetch(url + '/auth/v1/settings', { headers: { apikey: key } }); if (!r.ok) throw new Error('Rejected'); } catch (e) { return toast('Could not reach that database with that key. Check both and your connection.'); }
      switchDb({ url, key, name: $('#dbName').value.trim() || url.replace('https://', '') });
    };
  };
  if ($('#dbReset')) $('#dbReset').onclick = () => { if (confirm('Go back to the main database? You will be signed out.')) switchDb(null); };
}
function switchDb(d) {
  try { if (d) localStorage.setItem(DB_KEY, JSON.stringify(d)); else localStorage.removeItem(DB_KEY); } catch (e) { /* ignore */ }
  auth = null; saveAuth(); S.lastSync = null; liveTokens = null; usersCache = null; save();
  try { localStorage.removeItem('fleetOps.v1'); } catch (e) { /* ignore */ }
  location.reload();
}
function renderSync() {
  const el = $('#syncBox'); if (!el) return;
  renderDb();
  if (auth) {
    const last = syncMsg || (S.lastSync ? 'Last synced ' + new Date(S.lastSync).toLocaleString() + '.' : 'Not synced yet.');
    const nm = auth.email.endsWith(PIN_DOMAIN) ? auth.email.slice(0, -PIN_DOMAIN.length) : auth.email;
    el.innerHTML = `<p class="muted">Signed in as <b>${esc(nm)}</b>${roleOf() ? ' (' + esc(roleOf()) + ')' : ''}. ${esc(last)}</p>
      <div class="actions"><button class="btn primary" id="syncBtn" ${syncing ? 'disabled' : ''}>Sync now</button>${auth.email.endsWith(PIN_DOMAIN) ? '<button class="btn" id="chPin">Change my PIN</button>' : ''}<button class="btn" id="signOut">Sign out</button></div>`;
    $('#syncBtn').onclick = () => syncNow(true);
    if ($('#chPin')) $('#chPin').onclick = changePin;
    $('#signOut').onclick = () => { syncMsg = ''; signOutNow(); toast('Signed out. Data stays on this phone.'); };
    renderUsers(); renderLive();
  } else {
    el.innerHTML = `<p class="muted">Sign in with the username and PIN your admin gave you. Changes sync when you have signal.</p>
      <div class="grid"><label>${emailMode ? 'Email' : 'Username'}<input id="sbUser" autocapitalize="none" autocomplete="username"></label>
      <label>${emailMode ? 'Password' : 'PIN'}<input id="sbPin" type="password" ${emailMode ? '' : 'inputmode="numeric" maxlength="4"'} autocomplete="current-password"></label></div>
      <div class="actions"><button class="btn primary" id="sbIn">Sign in</button><button class="link" id="sbMode">${emailMode ? 'Use username and PIN' : 'Use email and password instead'}</button></div>`;
    $('#sbIn').onclick = doAuth; $('#sbMode').onclick = () => { emailMode = !emailMode; renderSync(); };
    $('#sbPin').addEventListener('keydown', e => { if (e.key === 'Enter') doAuth(); });
    const ub = $('#usersBox'); if (ub) ub.innerHTML = ''; liveTokens = null; renderLive();
  }
}

/* ---------- install + offline ---------- */
let deferred;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
$('#installBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; };
const net = () => $('#netDot').classList.toggle('off', !navigator.onLine);
window.addEventListener('online', () => { net(); scheduleSync(); }); window.addEventListener('offline', net); net();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(); });
const APP_VERSION = 'v69';
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const had = !!navigator.serviceWorker.controller; let shown = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || shown) return; shown = true;
    const b = document.createElement('div'); b.className = 'updbar'; b.innerHTML = '<span>New version ready</span><button type="button">Reload</button>';
    b.querySelector('button').onclick = () => location.reload(); document.body.appendChild(b);
  });
  navigator.serviceWorker.register('sw.js').then(r => { r.update().catch(() => {}); }).catch(() => {});
}

/* ---------- bridge for the fleet modules (fleet.js) ---------- */
window.AR = {
  auth: () => auth, ensureToken, get SB_URL() { return SB_URL; }, get SB_KEY() { return SB_KEY; }, toast, esc, fmtDate, todayISO, daysTo, download,
  assets: () => S.assets, go, role: roleOf, assetLabel: idLabel,
  refreshReport: () => { if (current === 'report') renderReport(); if (current === 'docs') renderDocs(); },
};

/* ---------- start ---------- */
S.assets.forEach(a => { const dm = a.dh && a.dh["Demande d'immatriculation"]; if (dm) { const r = a.dh['Registration (carte grise)'] || {}; a.dh['Registration (carte grise)'] = { o: !!(r.o || dm.o), c: !!(r.c || dm.c), v: !!(r.v || dm.v) }; delete a.dh["Demande d'immatriculation"]; } });
S.assets.forEach(a => { const c = a.dh && a.dh['Controle Technique']; if (c && c.c && !a.inFolder) a.inFolder = true; });
gate();
go('register');
scheduleSync();
})();

