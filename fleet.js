/* Fleet operations: trips, pre-dispatch checks, document checks, timers.
   Talks to the Supabase "fleet" schema. Needs an office account (Data tab, Cloud sync). */
(function () {
  'use strict';
  const AR = window.AR;
  const { esc, fmtDate, todayISO, daysTo, toast, download } = AR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CK = 'fleetOps.v1';
  const EMPTY = { vehicles: [], drivers: [], dispatches: [], lines: [], coup: [], checks: [], dchecks: [], hand: [], training: [], docs: [], vdocs: [], events: [], tnotes: [], cash: [], exps: [], recon: [], at: null };
  let D = Object.assign({}, EMPTY);
  try { D = Object.assign({}, EMPTY, JSON.parse(localStorage.getItem(CK)) || {}); } catch (e) { /* ignore */ }
  const ensured = new Set();
  let err = '', loading = false, openId = null, editing = null, week = mondayOf(todayISO()), tFilter = 'All', tQuery = '', tOpen = new Set();

  /* ---------- dates ---------- */
  function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return iso2(d); }
  function iso2(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function mondayOf(iso) { const d = new Date(iso + 'T00:00:00'); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return iso2(d); }
  const DAYN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const stamp = () => { const d = new Date(); return iso2(d) + ' ' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':'); };
  const nowLocal = () => { const d = new Date(); return iso2(d) + 'T' + [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, '0')).join(':'); };
  const normReg = s => String(s || '').toUpperCase().replace(/[\s\/]/g, '');
  function timerCls(iso) { const d = daysTo(iso); if (d === null) return { cls: 'mute', txt: 'Not set', d: null, k: 'none' }; if (d < 0) return { cls: 'bad', txt: `Expired ${-d} d ago`, d, k: 'expired' }; if (d <= 30) return { cls: 'warn', txt: d === 0 ? 'Expires today' : `${d} d left`, d, k: 'soon' }; return { cls: 'ok', txt: `${d} d left`, d, k: 'ok' }; }

  /* ---------- API ---------- */
  async function api(method, path, body) {
    const a = AR.auth();
    if (!a) throw new Error('Sign in first: Data tab, Cloud sync. Use an office account.');
    await AR.ensureToken();
    const t = AR.auth();
    const h = { apikey: AR.SB_KEY, Authorization: 'Bearer ' + t.access, 'Content-Type': 'application/json' };
    h[method === 'GET' ? 'Accept-Profile' : 'Content-Profile'] = 'fleet';
    if (method === 'POST' && !path.startsWith('rpc/')) h.Prefer = 'return=representation';
    const r = await fetch(AR.SB_URL + '/rest/v1/' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const m = j.message || ('Error ' + r.status);
      if (/schema must be one of|PGRST106|Invalid schema/i.test(m + (j.code || ''))) throw new Error('The fleet schema is not exposed. In Supabase: Project Settings, API, Exposed schemas, add "fleet", save.');
      if (r.status === 401 || r.status === 403 || /permission denied|row-level|office/i.test(m)) throw new Error(/office/i.test(m) ? m : 'This account is not an office or admin user, so it cannot use fleet data.');
      throw new Error(m);
    }
    if (r.status === 204) return null;
    const txt = await r.text(); return txt ? JSON.parse(txt) : null;
  }
  const get = p => api('GET', p);
  const rpc = (fn, args) => api('POST', 'rpc/' + fn, args);

  async function loadAll(quiet) {
    if (loading) return; loading = true; err = ''; paint();
    try {
      const [vehicles, drivers, dispatches, training, docs] = await Promise.all([
        get('vehicles?select=id,reg,model,vehicle_type,capacity_t,licence_expiry,insurance_expiry,cof_expiry,status,home_depot,gcf_no&order=reg'),
        get('drivers?select=*&order=name'),
        get('dispatches?select=*&order=date.desc&limit=400'),
        get('driver_training?select=*&order=next_due_date'),
        get('documents?select=id,title,doc_type,entity_type,entity_id,filename,expiry_date,notes&expiry_date=not.is.null&order=expiry_date')]);
      const open = dispatches.filter(d => d.status !== 'Completed').map(d => d.id);
      const all = dispatches.map(d => d.id);
      const inO = open.length ? 'in.(' + open.join(',') + ')' : null, inA = all.length ? 'in.(' + all.join(',') + ')' : null;
      const none = Promise.resolve([]);
      const [lines, coup, checks, dchecks, hand, tnotes, cash, exps, recon, vdocs, events] = await Promise.all([
        inA ? get('dispatch_lines?select=*&order=line_no&dispatch_id=' + inA) : none,
        inA ? get('dispatch_couplings?select=*&order=position&dispatch_id=' + inA) : none,
        inO ? get('dispatch_checks?select=*&dispatch_id=' + inO) : none,
        inO ? get('dispatch_doc_checks?select=*&dispatch_id=' + inO) : none,
        inO ? get('dispatch_handover?select=dispatch_id,acknowledged,acknowledged_at&dispatch_id=' + inO) : none,
        inA ? get('trip_notes?select=*&order=id&dispatch_id=' + inA) : none,
        inA ? get('trip_cash?select=*&order=id&dispatch_id=' + inA) : none,
        inA ? get('trip_expenses?select=*&order=exp_date,id&dispatch_id=' + inA) : none,
        inA ? get('trip_recon?select=*&dispatch_id=' + inA) : none,
        get('documents?select=id,title,doc_type,entity_type,entity_id,filename,mime,size_bytes,expiry_date,notes,uploaded_by,uploaded_at,storage_path&entity_type=eq.vehicle&order=uploaded_at.desc').catch(() => []),
        get('asset_events?select=*&order=event_date.desc,id.desc&limit=2000').catch(() => [])]);
      D = { vehicles, drivers, dispatches, lines, coup, checks, dchecks, hand, training, docs, vdocs, events, tnotes, cash, exps, recon, at: new Date().toISOString() };
      try { localStorage.setItem(CK, JSON.stringify(D)); } catch (e) { /* quota */ }
    } catch (e) { err = e.message || String(e); if (!quiet) toast(err.slice(0, 120)); }
    loading = false; paint(); AR.refreshReport();
  }

  /* ---------- lookups ---------- */
  const veh = id => D.vehicles.find(v => v.id === id);
  const drv = id => D.drivers.find(d => d.id === id);
  const gcfOf = v => { if (!v) return ''; const a = regAsset(v), g = v.gcf_no || (a && a.gcfNo) || ''; return g && normReg(g) !== normReg(v.reg) ? g : ''; };
  const vreg = v => v ? (gcfOf(v) ? gcfOf(v) + ' | ' : '') + v.reg : '?';
  const vlabel = v => v ? (vreg(v) + (v.model ? ' ' + v.model : '')) : '?';
  const isTrailer = v => /trailer/i.test(v.vehicle_type || '');
  const horses = () => D.vehicles.filter(v => !isTrailer(v));
  const trailers = () => D.vehicles.filter(isTrailer);
  const trailersOf = id => D.coup.filter(c => c.dispatch_id === id).map(c => veh(c.trailer_id)).filter(Boolean);
  const linesOf = id => D.lines.filter(l => l.dispatch_id === id);
  const okS = s => s === 'Pass' || s === 'N/A';
  function readiness(d) {
    const ch = D.checks.filter(c => c.dispatch_id === d.id), dc = D.dchecks.filter(c => c.dispatch_id === d.id);
    const vOk = ch.filter(c => okS(c.status)).length, vFail = ch.filter(c => c.status === 'Fail').length;
    const dOk = dc.filter(c => okS(c.status) && !(c.expiry_date && c.expiry_date < d.date)).length, dFail = dc.filter(c => c.status === 'Fail').length;
    const signed = D.hand.some(h => h.dispatch_id === d.id && h.acknowledged === 1);
    const missing = [];
    if (vOk < 21) missing.push(`Vehicle checks ${vOk}/21`); if (vFail) missing.push(`${vFail} vehicle fail`);
    if (!dc.length) missing.push('Document checks not started'); else if (dOk < dc.length) missing.push(`Document checks ${dOk}/${dc.length}`);
    if (!signed) missing.push('Driver countersign');
    return { vOk, vFail, dOk, dTot: dc.length, dFail, signed, missing, ready: !missing.length };
  }
  /* ---------- trip cash and expense reconciliation ---------- */
  const EXP_CATS = ['Fuel', 'Tolls', 'Border and clearance fees', 'Police and fines', 'Meals and accommodation', 'Repairs and tyres', 'Loading and offloading', 'Parking', 'Other'];
  const money = n => (Math.round((+n || 0) * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sum = (a, k) => a.reduce((t, x) => t + (+x[k] || 0), 0);
  const who = () => { const a = AR.auth(); return a && a.email ? a.email.replace(/@fleet\.local$/, '') : ''; };
  function reconOf(d) {
    const cash = (D.cash || []).filter(c => c.dispatch_id === d.id), exps = (D.exps || []).filter(e => e.dispatch_id === d.id), rc = (D.recon || []).find(r => r.dispatch_id === d.id) || null;
    const given = sum(cash, 'amount'), spent = sum(exps, 'amount'), withPop = sum(exps.filter(e => e.has_pop), 'amount'), noPop = spent - withPop, returned = rc ? +rc.cash_returned || 0 : 0;
    const variance = Math.round((given - spent - returned) * 100) / 100, declared = !!rc && rc.status === 'Declared', any = !!(cash.length || exps.length);
    const noPopN = exps.filter(e => !e.has_pop).length;
    let st = 'none', txt = 'No cash or expenses'; 
    if (any) { if (!declared) { st = 'open'; txt = 'Recon open, variance ' + money(variance); } else if (Math.abs(variance) > 0.004) { st = 'var'; txt = 'Declared with variance ' + money(variance); } else { st = 'ok'; txt = 'Reconciled'; } }
    return { cash, exps, rc, given, spent, withPop, noPop, noPopN, returned, variance, declared, any, st, txt };
  }
  const reconChip = d => { const r = reconOf(d); return r.st === 'none' ? '' : chip(r.txt, r.st === 'ok' ? 'ok' : r.st === 'open' ? 'warn' : 'bad'); };
  const chip = (txt, cls) => `<span class="pill ${cls}">${esc(txt)}</span>`;
  function readyChips(d) {
    const r = readiness(d);
    return chip(`Vehicle ${r.vOk}/21`, r.vOk === 21 && !r.vFail ? 'ok' : r.vFail ? 'bad' : 'warn') + chip(r.dTot ? `Docs ${r.dOk}/${r.dTot}` : 'Docs not checked', r.dTot && r.dOk === r.dTot ? 'ok' : r.dFail ? 'bad' : 'warn') + chip(r.signed ? 'Signed' : 'Not signed', r.signed ? 'ok' : 'warn');
  }

  /* ---------- modal ---------- */
  const modal = () => $('#modal');
  function openModal(html) { const m = modal(); m.innerHTML = '<div class="box">' + html + '</div>'; m.hidden = false; m.onclick = e => { if (e.target === m) closeModal(); }; }
  function closeModal() { const m = modal(); m.hidden = true; m.innerHTML = ''; m.onclick = null; }
  function askText(title, label, ok, cb, opts) {
    opts = opts || {};
    openModal(`<h3>${esc(title)}</h3><label>${esc(label)}${opts.type === 'date' ? `<input id="mi" type="date" value="${esc(opts.value || '')}">` : `<textarea id="mi" rows="3">${esc(opts.value || '')}</textarea>`}</label><div class="row"><button class="btn primary" id="mok">${esc(ok)}</button><button class="btn" id="mno">Cancel</button>${opts.clear ? '<button class="btn" id="mclr">Clear date</button>' : ''}</div>`);
    $('#mno').onclick = closeModal;
    $('#mok').onclick = async () => { const v = $('#mi').value.trim(); if (!v && !opts.allowEmpty) return toast('This is required'); closeModal(); await cb(v); };
    if (opts.clear) $('#mclr').onclick = async () => { closeModal(); await cb(''); };
  }
  async function act(fn, okMsg) { try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast((e.message || String(e)).slice(0, 140)); } }

  /* ---------- TRIPS view ---------- */
  function captureForm() {
    const el = $('#view-trips'); if (!editing || !editing.f || !$('#tripForm', el)) return;
    $$('[data-t]', el).forEach(i => editing.f[i.dataset.t] = i.value);
    $$('[data-tr]', el).forEach(i => editing.tr[+i.dataset.tr] = i.value ? +i.value : null);
    $$('[data-l]', el).forEach(i => { if (editing.lines[+i.dataset.l]) editing.lines[+i.dataset.l][i.dataset.k] = i.value; });
    editing.c = editing.c || {}; $$('[data-c]', el).forEach(i => editing.c[i.dataset.c] = i.checked);
  }
  function paint() { captureForm(); if (!$('#view-trips').hidden) renderTrips(); if (!$('#view-timers').hidden) renderTimers(); if ($('#view-log') && !$('#view-log').hidden) renderLog(); }
  const gate = () => {
    if (!AR.auth()) return '<div class="fc"><b>Sign in first.</b><p class="muted">Open the Data tab, Cloud sync, and sign in with an office account. Fleet trips and checks live in the cloud.</p></div>';
    if (err) return `<div class="fc warnbox"><b>Could not load fleet data.</b><p>${esc(err)}</p><button class="btn" id="retry">Try again</button></div>`;
    return '';
  };

  function renderTrips() {
    const el = $('#view-trips');
    if (editing) return renderForm(el);
    if (openId) return renderDetail(el);
    const end = addDays(week, 6), wk = D.dispatches.filter(d => d.date >= week && d.date <= end);
    const noFleet = AR.auth() && !err && !loading && D.at && !D.vehicles.length;
    el.innerHTML = `
      <div class="sheet-head"><h2>Trips</h2><span class="muted">${D.at ? 'Updated ' + new Date(D.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span></div>
      ${gate()}
      <div class="weekbar"><button class="btn" id="wPrev" aria-label="Previous week">&lsaquo;</button><div><b>${fmtDate(week)} to ${fmtDate(end)}</b>${week === mondayOf(todayISO()) ? '<div class="muted">This week</div>' : '<button class="link" id="wNow">Go to this week</button>'}</div><button class="btn" id="wNext" aria-label="Next week">&rsaquo;</button></div>
      ${dashHTML(wk)}
      <div class="row"><button class="btn primary" id="planBtn">Plan trip</button><button class="btn" id="refBtn">${loading ? 'Loading...' : 'Refresh'}</button><button class="btn" id="impBtn">Add vehicles from register</button><button class="btn" id="vDocsB">Vehicle documents</button></div>
      ${noFleet ? '<div class="fc"><b>No vehicles in the fleet yet.</b><p class="muted">Use "Add vehicles from register" to bring your trucks and trailers across, then plan a trip.</p></div>' : ''}
      <div class="days">${DAYN.map((n, i) => {
        const day = addDays(week, i), list = wk.filter(d => d.date === day);
        return `<div class="day ${day === todayISO() ? 'today' : ''}"><div class="day-h"><b>${n}</b> <span class="muted">${fmtDate(day)}${list.length ? '' : ' · no dispatches'}</span></div>${list.map(tripCard).join('')}</div>`;
      }).join('')}</div>`;
    $('#wPrev').onclick = () => { week = addDays(week, -7); renderTrips(); AR.refreshReport(); };
    $('#wNext').onclick = () => { week = addDays(week, 7); renderTrips(); AR.refreshReport(); };
    if ($('#wNow')) $('#wNow').onclick = () => { week = mondayOf(todayISO()); renderTrips(); AR.refreshReport(); };
    $('#planBtn').onclick = () => { editing = { new: true }; renderTrips(); window.scrollTo(0, 0); };
    $('#refBtn').onclick = () => loadAll(false);
    $('#impBtn').onclick = importFromRegister; $('#vDocsB').onclick = () => vehList('');
    if ($('#retry')) $('#retry').onclick = () => loadAll(false);
    $$('[data-trip]', el).forEach(b => b.onclick = () => { openId = +b.dataset.trip; renderTrips(); window.scrollTo(0, 0); });
  }

  function dashHTML(wk) {
    const cnt = st => wk.filter(d => d.status === st).length, km = wk.reduce((t, d) => t + (+d.distance_km || 0), 0);
    const kmDone = wk.filter(d => d.status === 'Completed').reduce((t, d) => t + (+d.distance_km || 0), 0);
    const openRc = wk.filter(d => ['open', 'var'].includes(reconOf(d).st)).length;
    const withKm = wk.filter(d => +d.distance_km > 0);
    const avg = withKm.length ? km / withKm.length : 0;
    const tile = (n, l, cls) => `<div class="tile ${cls || ''}"><b>${n}</b><span>${l}</span></div>`;
    return `<div class="tiles dash">${tile(cnt('Planned'), 'Planned')}${tile(cnt('In transit'), 'Dispatched, in transit')}${tile(cnt('Completed'), 'Completed')}${tile(Math.round(km).toLocaleString(), 'Total km planned')}${tile(openRc, 'Recon flags', openRc ? 'warnt' : '')}</div>
      ${wk.length ? `<table class="mini dashkm"><thead><tr><th>Trip</th><th>Route</th><th>Status</th><th>km</th></tr></thead><tbody>${wk.slice().sort((a, b) => a.date.localeCompare(b.date)).map(d => `<tr><td>${esc(d.ref)}</td><td>${esc(d.origin || '?')} &rarr; ${esc(d.destination || '?')}</td><td>${esc(d.status)}</td><td>${d.distance_km ? Math.round(d.distance_km).toLocaleString() : '-'}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Average per trip${withKm.length ? '' : ''} · completed km ${Math.round(kmDone).toLocaleString()}</td><td><b>${Math.round(avg).toLocaleString()}</b></td></tr></tfoot></table>` : ''}`;
  }
  function tripCard(d) {
    const v = veh(d.vehicle_id), dr = drv(d.driver_id), tr = trailersOf(d.id), ls = linesOf(d.id);
    const load = ls.length ? ls.map(l => `${l.quantity ? l.quantity + ' ' + l.unit + ' ' : ''}${l.product}`).join(', ') : (d.product_line || '');
    const done = d.status === 'Completed', transit = d.status === 'In transit';
    return `<button class="trip" data-trip="${d.id}">
      <div class="trip-h"><b>${esc(d.ref)}</b>${chip(d.status, done ? 'mute' : transit ? 'ok' : 'warn')}${transit && d.started_at ? `<span class="muted">left ${esc(d.started_at.slice(11, 16))}</span>` : ''}</div>
      <div>${esc(d.origin || '?')} &rarr; <b>${esc(d.destination || '?')}</b>${d.customer ? ' · ' + esc(d.customer) : ''}</div>
      <div class="muted">${esc(vreg(v))}${tr.length ? ' + ' + tr.map(t => esc(vreg(t))).join(' + ') : ''} · ${esc(dr ? dr.name : 'No driver')}</div>
      <div class="muted">${esc(load)}${d.tonnage ? ' · ' + d.tonnage + ' t' : ''}</div>
      ${done ? '' : `<div class="chips-row">${readyChips(d)}</div>`}${reconChip(d) ? `<div class="chips-row">${reconChip(d)}</div>` : ''}</button>`;
  }

  /* ---------- trip detail ---------- */
  const CATS_V = ['Vehicle inspection', 'Operational'];
  function renderDetail(el) {
    const d = D.dispatches.find(x => x.id === openId);
    if (!d) { if (loading) { el.innerHTML = '<div class="fc">Loading trip...</div>'; return; } openId = null; return renderTrips(); }
    const v = veh(d.vehicle_id), dr = drv(d.driver_id), tr = trailersOf(d.id), ls = linesOf(d.id), r = readiness(d);
    const planned = d.status === 'Planned', ch = D.checks.filter(c => c.dispatch_id === d.id), dc = D.dchecks.filter(c => c.dispatch_id === d.id);
    if (planned && !ch.length && !ensured.has(d.id)) { ensured.add(d.id); act(async () => { await rpc('ensure_checks', { p_dispatch: d.id }); await loadAll(true); }); }
    el.innerHTML = `
      <div class="sheet-head"><h2>${esc(d.ref)}</h2><button class="link" id="back">Back to week</button></div>
      <div class="tgrid"><div class="ta">
      <div class="fc o1">
        <div class="trip-h">${chip(d.status, d.status === 'Planned' ? 'warn' : d.status === 'In transit' ? 'ok' : 'mute')}<span class="muted">${fmtDate(d.date)}${d.started_at ? ' · left ' + esc(d.started_at.slice(11, 16)) : ''}</span></div>
        <dl class="kv">
          <dt>Driver</dt><dd>${esc(dr ? dr.name : 'None')}${dr && dr.phone ? ` · <a href="tel:${esc(dr.phone)}">${esc(dr.phone)}</a>` : ''}</dd>
          <dt>Horse</dt><dd>${esc(vlabel(v))}</dd>
          <dt>Trailers</dt><dd>${tr.length ? tr.map(t => esc(vlabel(t))).join('<br>') : 'None coupled'}</dd>
          <dt>Route</dt><dd>${esc(d.origin || '?')} &rarr; <b>${esc(d.destination || '?')}</b>${d.distance_km ? ' · ' + d.distance_km + ' km' : ''}</dd>
          <dt>Customer</dt><dd>${esc(d.customer || '-')}</dd>
          <dt>Notes</dt><dd>${esc(d.notes || '-')}</dd>
        </dl>
        <h4>Load on this trip</h4>
        ${ls.length ? `<table class="mini"><thead><tr><th>Product</th><th>Qty</th><th>Weight t</th></tr></thead><tbody>${ls.map(l => `<tr><td>${esc(l.product)}${l.description ? '<br><span class="muted">' + esc(l.description) + '</span>' : ''}</td><td>${l.quantity || ''} ${esc(l.unit || '')}</td><td>${l.weight_t || ''}</td></tr>`).join('')}</tbody></table><div class="muted">Total ${d.tonnage || 0} t</div>` : '<div class="muted">No load lines</div>'}
      </div>
      ${planned ? `<div class="fc o2 ready ${r.ready ? 'go' : ''}">
        <h4>Ready to dispatch?</h4>
        <ol class="steps"><li class="${r.vOk === 21 && !r.vFail ? 'done' : ''}">Vehicle prechecks ${r.vOk}/21</li><li class="${r.dTot && r.dOk === r.dTot ? 'done' : ''}">Document checks ${r.dTot ? r.dOk + '/' + r.dTot : 'not started'}</li><li class="${r.signed ? 'done' : ''}">Driver countersign</li></ol>
        ${r.ready ? '' : `<div class="muted">Still needed: ${esc(r.missing.join(', '))}</div>`}
        <label>Dispatch time<input type="datetime-local" id="tAt" value="${nowLocal()}"></label>
        <button class="btn primary" id="startBtn" ${r.ready ? '' : 'disabled'}>Start trip</button>
      </div>` : ''}
      </div><div class="tb">
      <div class="fc o3"><h4>1. Vehicle prechecks (pass or fail)</h4>${checksHTML(d, ch, planned)}</div>
      <div class="fc o4"><h4>2. Document checks (horse, trailers, driver)</h4>${dc.length ? docChecksHTML(d, dc, planned) : (planned ? '<button class="btn primary" id="docStart">Start document checks</button>' : '<div class="muted">No document checks recorded.</div>')}</div>
      </div><div class="ta2">
      ${planned ? `<div class="fc o5"><h4>3. Driver countersign</h4><label class="chk"><input type="checkbox" id="sign" ${r.signed ? 'checked' : ''}> ${esc(dr ? dr.name : 'Driver')} confirms the vehicle was checked, documents are valid and the load was briefed.</label></div>` : ''}
      <div class="o6">${notesHTML(d)}</div>
      <div class="o7">${reconHTML(d)}</div>
      </div></div>
      <div class="row">${planned ? '<button class="btn" id="editTrip">Edit trip</button>' : ''}<button class="btn" id="tripXls">Trip report (Excel)</button><button class="btn danger" id="delTrip">Delete trip</button></div>`;
    $('#back').onclick = () => { openId = null; renderTrips(); };
    bindMoney(el, d);
    $('#tripXls').onclick = () => tripReport(d);
    $('#delTrip').onclick = () => { if (!confirm(`Delete trip ${d.ref} and all its checks? This cannot be undone.`)) return; act(async () => { await rpc('delete_dispatch', { p_id: d.id }); openId = null; await loadAll(true); }, 'Trip deleted'); };
    if ($('#editTrip')) $('#editTrip').onclick = () => { editing = { id: d.id }; renderTrips(); window.scrollTo(0, 0); };
    if ($('#startBtn')) $('#startBtn').onclick = () => { const v2 = $('#tAt').value; if (!v2) return toast('Enter the dispatch time'); act(async () => { await rpc('start_trip_checked', { p_id: d.id, p_at: v2.replace('T', ' ') + ':00' }); await loadAll(true); }, 'Trip started'); };
    if ($('#docStart')) $('#docStart').onclick = () => act(async () => { await rpc('ensure_doc_checks', { p_dispatch: d.id }); await loadAll(true); });
    if ($('#sign')) $('#sign').onchange = e => act(async () => { await rpc('countersign', { p_dispatch: d.id, p_on: e.target.checked, p_at: stamp() }); await loadAll(true); });
    $$('[data-tick]', el).forEach(b => b.onclick = () => act(async () => { await rpc('tick_all', { p_dispatch: d.id, p_category: b.dataset.tick, p_at: stamp() }); await loadAll(true); }));
    $$('[data-chk]', el).forEach(b => b.onclick = () => {
      const item = b.dataset.item, st = b.dataset.chk;
      const send = note => act(async () => { await rpc('set_check', { p_dispatch: d.id, p_item: item, p_status: st, p_note: note || '', p_at: stamp() }); await loadAll(true); });
      if (st === 'Fail') askText('Describe the defect', item, 'Record fail', send, { value: (ch.find(c => c.item === item) || {}).notes || '' }); else send('');
    });
    $$('[data-dchk]', el).forEach(b => b.onclick = () => {
      const id = +b.dataset.id, st = b.dataset.dchk, row = dc.find(c => c.id === id);
      const exp = ($('#ex' + id) || {}).value || '';
      const send = note => act(async () => { await rpc('set_doc_check', { p_id: id, p_status: st, p_expiry: exp, p_note: note || '', p_at: stamp() }); await loadAll(true); });
      if (st === 'Fail') askText('Why did it fail?', row.subject_label + ': ' + row.item, 'Record fail', send, { value: row.notes || '' }); else send('');
    });
  }
  function segBtns(attr, cur, extra, enabled) {
    return `<div class="seg">${['Pass', 'Fail', 'N/A'].map(s => `<button type="button" class="${cur === s ? 'on ' + s.replace('/', '').toLowerCase() : ''}" ${attr}="${s}" ${extra} ${enabled ? '' : 'disabled'}>${s}</button>`).join('')}</div>`;
  }
  function checksHTML(d, ch, planned) {
    if (!ch.length) return planned ? '<div class="muted">Preparing the 21-point checklist...</div>' : '<div class="muted">No checks recorded.</div>';
    return CATS_V.map(cat => {
      const l = ch.filter(c => c.category === cat);
      return `<div class="grp"><div class="grp-h"><b>${esc(cat)}</b>${planned ? `<button class="link" data-tick="${esc(cat)}">Tick all pass</button>` : ''}</div>${l.map(c => `<div class="chkrow"><div>${esc(c.item)}${c.notes ? `<div class="t-bad">${esc(c.notes)}</div>` : ''}${c.checked_at ? `<div class="muted">${esc(c.checked_by)} ${esc(c.checked_at.slice(5, 16))}</div>` : ''}</div>${segBtns('data-chk', c.status, `data-item="${esc(c.item)}"`, planned)}</div>`).join('')}</div>`;
    }).join('');
  }
  function docChecksHTML(d, dc, planned) {
    const groups = [...new Set(dc.map(c => c.subject_type + '|' + c.subject_label))];
    return groups.map(g => {
      const [type, label] = g.split('|'), l = dc.filter(c => c.subject_type === type && c.subject_label === label);
      return `<div class="grp"><div class="grp-h"><b>${esc(type)}</b> ${esc(label)}</div>${l.map(c => {
        const t = c.expiry_date ? timerCls(c.expiry_date) : null, late = c.expiry_date && c.expiry_date < d.date;
        return `<div class="chkrow"><div>${esc(c.item)}${late ? '<div class="t-bad">Expired before dispatch date</div>' : ''}${c.notes ? `<div class="t-bad">${esc(c.notes)}</div>` : ''}<label class="exp">Expiry <input type="date" id="ex${c.id}" value="${esc(c.expiry_date || '')}" ${planned ? '' : 'disabled'}></label>${t ? `<span class="t-${t.cls}">${esc(t.txt)}</span>` : ''}</div>${segBtns('data-dchk', c.status, `data-id="${c.id}"`, planned)}</div>`;
      }).join('')}</div>`;
    }).join('');
  }

  /* ---------- plan / edit trip ---------- */
  function renderForm(el) {
    const ex = editing.id ? D.dispatches.find(x => x.id === editing.id) : null;
    const lines = editing.lines || (ex ? linesOf(ex.id).map(l => ({ product: l.product, description: l.description, quantity: l.quantity, unit: l.unit, weight_t: l.weight_t })) : [{ product: '', description: '', quantity: '', unit: 't', weight_t: '' }]);
    const tr = editing.tr || (ex ? trailersOf(ex.id).map(t => t.id) : []);
    editing.lines = lines; editing.tr = tr;
    const f = editing.f || (ex ? ex : { ref: nextRef(), date: week <= todayISO() && todayISO() <= addDays(week, 6) ? todayISO() : week, vehicle_id: '', driver_id: '', origin: '', destination: '', customer: '', distance_km: '', notes: '' });
    editing.f = f;
    const opt = (list, cur, lab) => '<option value="">Select...</option>' + list.map(x => `<option value="${x.id}" ${x.id == cur ? 'selected' : ''}>${esc(lab(x))}</option>`).join('');
    el.innerHTML = `
      <div class="sheet-head"><h2>${ex ? 'Edit trip' : 'Plan trip'}</h2><button class="link" id="fCancel">Cancel</button></div>
      <form id="tripForm" class="fc" autocomplete="off" novalidate>
        <div class="grid tf">
          <label>Trip ref<input data-t="ref" value="${esc(f.ref)}"></label>
          <label>Dispatch date<input type="date" data-t="date" value="${esc(f.date)}"></label>
          <label class="w2">Driver<select data-t="driver_id">${opt(D.drivers, f.driver_id, d => d.name)}</select></label>
          <label>Horse (truck)<select data-t="vehicle_id">${opt(horses(), f.vehicle_id, vlabel)}</select></label>
          ${[0, 1, 2].map(i => `<label>Trailer ${i + 1}${i ? ' (optional)' : ''}<select data-tr="${i}">${opt(trailers(), tr[i], vlabel)}</select></label>`).join('')}
          <label>Customer<input data-t="customer" value="${esc(f.customer || '')}"></label>
          <label>From<input data-t="origin" value="${esc(f.origin || '')}"></label>
          <label>To<input data-t="destination" value="${esc(f.destination || '')}"></label>
          <label>Distance (km)<input type="number" step="any" inputmode="decimal" data-t="distance_km" value="${esc(f.distance_km || '')}"></label>
          <label class="wall">Notes<textarea rows="2" data-t="notes">${esc(f.notes || '')}</textarea></label>
        </div>
        <h4>Load</h4>
        ${lines.map((l, i) => `<div class="lrow"><input data-l="${i}" data-k="product" placeholder="Product" value="${esc(l.product)}"><input data-l="${i}" data-k="description" placeholder="Description" value="${esc(l.description || '')}"><input data-l="${i}" data-k="quantity" type="number" step="any" inputmode="decimal" placeholder="Qty" value="${esc(l.quantity || '')}"><input data-l="${i}" data-k="unit" placeholder="Unit" value="${esc(l.unit || 't')}"><input data-l="${i}" data-k="weight_t" type="number" step="any" inputmode="decimal" placeholder="Weight t" value="${esc(l.weight_t || '')}">${lines.length > 1 ? `<button type="button" class="link" data-rl="${i}">Remove</button>` : ''}</div>`).join('')}
        <button type="button" class="btn" id="addLine">Add load line</button>
        <h4>Driver and documents at planning</h4>
        <div id="planPanel"></div>
        <label class="chk"><input type="checkbox" data-c="horseDocs" ${(editing.c || {}).horseDocs ? 'checked' : ''}> Horse documents are on hand</label>
        <label class="chk"><input type="checkbox" data-c="trailerDocs" ${(editing.c || {}).trailerDocs ? 'checked' : ''}> Trailer documents are on hand</label>
        <label class="chk"><input type="checkbox" data-c="prechecks" ${(editing.c || {}).prechecks ? 'checked' : ''}> Vehicle prechecks are done (marks all 21 as Pass)</label>
        <div class="muted">Ticked items are recorded as passed on save. Anything expired or without a date stays open and shows on the trip.</div>
        <div class="row"><button type="button" class="btn" id="addDrv">Add driver</button><button type="submit" class="btn primary">${ex ? 'Save trip' : 'Save to schedule'}</button></div>
      </form>`;
    const sync = captureForm;
    const panel = () => { sync(); $('#planPanel', el).innerHTML = planPanelHTML(f, tr); };
    panel(); $$('[data-t=vehicle_id],[data-tr],[data-t=driver_id]', el).forEach(x => x.addEventListener('change', panel));
    $('#planPanel', el).addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.td; if (k) { editing.td = editing.td || {}; editing.td[k] = e.target.value; } });
    $('#fCancel').onclick = () => { editing = null; renderTrips(); };
    $('#addLine').onclick = () => { sync(); lines.push({ product: '', description: '', quantity: '', unit: 't', weight_t: '' }); renderForm(el); };
    $$('[data-rl]', el).forEach(b => b.onclick = () => { sync(); lines.splice(+b.dataset.rl, 1); renderForm(el); });
    $('#addDrv').onclick = () => { sync(); driverModal(null, () => renderForm(el)); };
    $('#tripForm').onsubmit = e => {
      e.preventDefault(); sync();
      const ls = lines.filter(l => (l.product || '').trim());
      if (!f.vehicle_id || !f.driver_id) return toast('Choose the horse and the driver');
      if (!f.date) return toast('Choose the dispatch date');
      if (!ls.length) return toast('Add at least one load line');
      const ids = tr.filter(Boolean); if (new Set(ids).size !== ids.length) return toast('The same trailer is selected twice');
      if ((editing.c || {}).prechecks && !confirm('Mark all 21 vehicle checks as passed? Only do this if the vehicle was fully checked.')) return;
      act(async () => {
        const id = await rpc('save_dispatch', { p: { id: ex ? ex.id : null, ref: f.ref, date: f.date, vehicle_id: +f.vehicle_id, driver_id: +f.driver_id, origin: f.origin, destination: f.destination, customer: f.customer, distance_km: +f.distance_km || 0, notes: f.notes,
          revenue: ex ? ex.revenue : 0, driver_cost: ex ? ex.driver_cost : 0, toll_cost: ex ? ex.toll_cost : 0, other_cost: ex ? ex.other_cost : 0,
          lines: ls.map(l => ({ product: l.product.trim(), description: l.description || '', quantity: +l.quantity || 0, unit: l.unit || 't', weight_t: +l.weight_t || 0 })) } });
        await api('DELETE', 'dispatch_couplings?dispatch_id=eq.' + id);
        if (ids.length) await api('POST', 'dispatch_couplings', ids.map((t, i) => ({ dispatch_id: id, trailer_id: t, position: i + 1 })));
        if (ex) {
          await api('DELETE', 'dispatch_doc_checks?dispatch_id=eq.' + id + '&subject_type=eq.Trailer' + (ids.length ? '&subject_id=not.in.(' + ids.join(',') + ')' : ''));
          await api('DELETE', 'dispatch_doc_checks?dispatch_id=eq.' + id + '&subject_type=eq.Horse&subject_id=neq.' + (+f.vehicle_id));
        }
        const c = editing.c || {}; let note = '';
        if (c.horseDocs || c.trailerDocs) {
          await rpc('ensure_doc_checks', { p_dispatch: id });
          const rows = await get('dispatch_doc_checks?select=*&dispatch_id=eq.' + id);
          let bad = 0;
          for (const r of rows) {
            if ((r.subject_type === 'Horse' && !c.horseDocs) || (r.subject_type === 'Trailer' && !c.trailerDocs) || r.subject_type === 'Driver') continue;
            const typed = (editing.td || {})[r.subject_id + '|' + r.item] || vdocExpiry(r.subject_id, r.item); try { await rpc('set_doc_check', { p_id: r.id, p_status: 'Pass', p_expiry: r.expiry_date || typed || '', p_note: '', p_at: stamp() }); } catch (e) { bad++; }
          }
          if (bad) note = ` ${bad} document${bad > 1 ? 's' : ''} could not be confirmed (expired or no date). Fix them in the trip.`;
        }
        if (c.prechecks) { await rpc('ensure_checks', { p_dispatch: id }); await rpc('tick_all', { p_dispatch: id, p_category: 'Vehicle inspection', p_at: stamp() }); await rpc('tick_all', { p_dispatch: id, p_category: 'Operational', p_at: stamp() }); }
        editing = null; openId = id; week = mondayOf(f.date); await loadAll(true);
        if (note) toast('Trip saved.' + note);
      }, 'Trip saved');
    };
  }

  function docRows(label, v) {
    if (!v) return '';
    const chipFor = (txt, iso) => { const t = timerCls(iso); return `<div class="plrow"><span>${esc(txt)}</span>${iso ? `<span class="pill ${t.cls}">${esc(fmtDate(iso))} · ${esc(t.txt)}</span>` : '<span class="pill bad">No date on file</span>'}</div>`; };
    const td = (editing && editing.td) || {};
    const dateRow = item => `<div class="plrow"><span>${esc(item)}</span><input type="date" class="tdate" data-td="${v.id}|${esc(item)}" value="${esc(td[v.id + '|' + item] || vdocExpiry(v.id, item) || '')}" aria-label="${esc(item)} expiry"></div>`;
    const paper = txt => `<div class="plrow"><span>${esc(txt)}</span><span class="muted">check the paper copy</span></div>`;
    return `<div class="plgrp"><b>${esc(label)}</b> ${esc(vlabel(v))}${paper('Carte rose (Immatriculation)')}${dateRow('Transport route authorization')}${chipFor('Insurance', v.insurance_expiry)}${chipFor('Controle Technique', v.cof_expiry)}${/pickup|ldv|light/i.test(v.vehicle_type || '') && label !== 'Trailer' ? '' : dateRow('Carte de stationnement')}${dateRow('Vignette (impôt + TSCR)')}<div class="muted">Enter the expiry date of each document you hold.</div></div>`;
  }
  function planPanelHTML(f, tr) {
    const dr = drv(+f.driver_id), hv = veh(+f.vehicle_id);
    const chipFor = (txt, iso) => { const t = timerCls(iso); return `<div class="plrow"><span>${esc(txt)}</span>${iso ? `<span class="pill ${t.cls}">${esc(fmtDate(iso))} · ${esc(t.txt)}</span>` : '<span class="pill bad">No date on file</span>'}</div>`; };
    const trn = D.training.filter(t => dr && t.driver_id === dr.id);
    return `<div class="plgrp"><b>Driver</b> ${dr ? esc(dr.name) + (dr.phone ? ' · ' + esc(dr.phone) : '') : '<span class="t-bad">None selected</span>'}${dr ? chipFor('Driving licence', dr.licence_expiry) + chipFor('Medical fitness', dr.medical_expiry) + trn.map(t => chipFor('Training: ' + t.title, t.next_due_date)).join('') : ''}</div>`
      + docRows('Horse', hv) + tr.filter(Boolean).map(id => docRows('Trailer', veh(+id))).join('');
  }
  function nextRef() { const d = new Date(), p = `TRP-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-`; let n = 1; while (D.dispatches.some(x => x.ref === p + String(n).padStart(2, '0'))) n++; return p + String(n).padStart(2, '0'); }

  function driverModal(dr, done) {
    openModal(`<h3>${dr ? 'Edit driver' : 'Add driver'}</h3>
      <label>Name<input id="dn" value="${esc(dr ? dr.name : '')}"></label><label>Phone<input id="dp" value="${esc(dr ? dr.phone : '')}"></label>
      <label>Licence no<input id="dl" value="${esc(dr ? dr.licence_no : '')}"></label><label>Licence class<input id="dc" value="${esc(dr ? dr.licence_class : '')}"></label>
      <label>Licence expiry<input type="date" id="de" value="${esc(dr ? dr.licence_expiry || '' : '')}"></label><label>Medical fitness expiry<input type="date" id="dm" value="${esc(dr ? dr.medical_expiry || '' : '')}"></label>
      <div class="row"><button class="btn primary" id="dok">Save driver</button><button class="btn" id="dno">Cancel</button>${dr ? '<button class="btn danger" id="ddel">Delete driver</button>' : ''}</div>`);
    $('#dno').onclick = closeModal;
    $('#dok').onclick = () => { const name = $('#dn').value.trim(); if (!name) return toast('Enter the driver name'); act(async () => { await rpc('save_driver', { p: { id: dr ? dr.id : null, name, phone: $('#dp').value, licence_no: $('#dl').value, licence_class: $('#dc').value, licence_expiry: $('#de').value, medical_expiry: $('#dm').value, email: dr ? dr.email : '', status: dr ? dr.status : 'Active' } }); closeModal(); await loadAll(true); if (done) done(); }, 'Driver saved'); };
    if (dr) $('#ddel').onclick = () => { if (!confirm(`Delete driver ${dr.name}? Trips that use this driver may block the delete.`)) return; act(async () => { await api('DELETE', 'drivers?id=eq.' + dr.id); closeModal(); await loadAll(true); if (done) done(); }, 'Driver deleted'); };
  }

  /* ---------- bring register assets into the fleet ---------- */
  function importFromRegister() {
    if (!AR.auth()) return toast('Sign in first (Data tab)');
    const have = new Set(D.vehicles.map(v => normReg(v.reg)));
    const regOf = a => normReg(a.plate) || normReg(a.gcfNo) || normReg(a.internalNo);
    const todo = AR.assets().filter(a => regOf(a) && !have.has(regOf(a)));
    if (!todo.length) return toast(D.vehicles.length ? 'All register assets are already in the fleet' : 'The register is empty');
    const TYPE = { Truck: 'Heavy duty', 'Light vehicle': 'Pickup / LDV', Trailer: 'Trailer' };
    openModal(`<h3>Add to fleet</h3><div class="muted">${todo.length} register assets are not in the fleet. Tick the ones to add.</div>
      <div class="row"><button class="link" id="iAll">All</button><button class="link" id="iNone">None</button><button class="link" id="iTT">Trucks and trailers only</button></div>
      <div class="implist">${todo.map((a, i) => `<label class="chk"><input type="checkbox" data-i="${i}" data-c="${esc(a.cat)}" checked> <span><b>${esc(regOf(a))}</b> ${esc(a.cat)} · ${esc(a.description || '')}</span></label>`).join('')}</div>
      <div class="row"><button class="btn primary" id="iOk">Add selected</button><button class="btn" id="iNo">Cancel</button></div>`);
    const boxes = () => $$('[data-i]', modal());
    $('#iAll').onclick = () => boxes().forEach(b => b.checked = true); $('#iNone').onclick = () => boxes().forEach(b => b.checked = false);
    $('#iTT').onclick = () => boxes().forEach(b => b.checked = b.dataset.c !== 'Light vehicle');
    $('#iNo').onclick = closeModal;
    $('#iOk').onclick = () => {
      const pick = boxes().filter(b => b.checked).map(b => todo[+b.dataset.i]); if (!pick.length) return toast('Nothing selected');
      act(async () => {
        let n = 0, bad = [];
        for (const a of pick) {
          try { await rpc('save_vehicle', { p: { reg: regOf(a), model: a.description || '', vehicle_type: TYPE[a.cat] || 'Heavy duty', cof_expiry: a.ctExpiry || '', home_depot: a.site || '', odometer: parseFloat(a.odo) || 0, gcf_no: a.gcfNo || '' } }); n++; } catch (e) { bad.push(regOf(a) + ': ' + e.message); }
        }
        closeModal(); await loadAll(true);
        toast(bad.length ? `${n} added, ${bad.length} failed: ${bad[0]}`.slice(0, 140) : `${n} vehicles added to the fleet`);
      });
    };
  }

  /* ---------- TIMERS view ---------- */
  const regAsset = v => AR.assets().find(a => [a.plate, a.gcfNo, a.internalNo].some(x => normReg(x) && normReg(x) === normReg(v.reg)));
  const ctFromReg = v => { const a = regAsset(v); return a && a.ctExpiry ? a.ctExpiry : ''; };
  const bestCt = v => { const r = ctFromReg(v); return r && (!v.cof_expiry || r > v.cof_expiry) ? r : (v.cof_expiry || ''); };
  const ctBehind = () => D.vehicles.filter(v => ctFromReg(v) && ctFromReg(v) > (v.cof_expiry || ''));
  function syncCt() {
    const list = ctBehind(); if (!list.length) return toast('Nothing to update');
    act(async () => {
      let n = 0, bad = [];
      for (const v of list) { try { await rpc('save_vehicle', { p: { id: v.id, reg: v.reg, licence_expiry: v.licence_expiry || '', insurance_expiry: v.insurance_expiry || '', cof_expiry: ctFromReg(v) } }); n++; } catch (e) { bad.push(v.reg + ': ' + e.message); } }
      await loadAll(true); toast(n + ' CT date' + (n === 1 ? '' : 's') + ' updated' + (bad.length ? ', ' + bad.length + ' failed: ' + bad[0] : ''));
    });
  }
  const gcfTodo = () => D.vehicles.filter(v => { const a = regAsset(v); return !v.gcf_no && a && a.gcfNo; });
  const gcfNone = () => D.vehicles.filter(v => !v.gcf_no && !(regAsset(v) && regAsset(v).gcfNo));
  function linkGcf() {
    const list = gcfTodo(), none = gcfNone();
    const show = () => openModal(`<h3>Vehicles without a GCF number</h3><div class="muted">${none.length} vehicle${none.length === 1 ? '' : 's'} not linked to a register asset that has a GCF number. They show the reg only, which is correct for vehicles that have none. To add one, put the same reg on a register asset and give it a GCF number, then link again.</div><div class="implist">${none.map(v => `<div><b>${esc(v.reg)}</b> ${esc(v.model || '')} <span class="muted">${esc(v.vehicle_type || '')}</span></div>`).join('') || 'None'}</div><div class="row"><button class="btn" id="gcfOk">Close</button></div>`);
    if (!list.length) { if (none.length) { show(); $('#gcfOk').onclick = closeModal; } else toast('All vehicles already have their GCF numbers'); return; }
    act(async () => {
      let n = 0, bad = [];
      for (const v of list) { try { await rpc('save_vehicle', { p: { id: v.id, reg: v.reg, licence_expiry: v.licence_expiry || '', insurance_expiry: v.insurance_expiry || '', cof_expiry: v.cof_expiry || '', gcf_no: regAsset(v).gcfNo } }); n++; } catch (e) { bad.push(v.reg + ': ' + e.message); } }
      await loadAll(true); toast(n + ' GCF number' + (n === 1 ? '' : 's') + ' linked' + (bad.length ? ', ' + bad.length + ' failed: ' + bad[0] : ''));
      const left = gcfNone(); if (left.length) { none.length = 0; left.forEach(x => none.push(x)); show(); $('#gcfOk').onclick = closeModal; }
    });
  }
  function assetTimers() {
    const T = [];
    const mk = (o, c) => Object.assign(o, timerCls(o.date), c);
    D.vehicles.forEach(v => {
      const g = isTrailer(v) ? 'Trailer' : isLV(v) ? 'Light vehicle' : 'Truck', base = { g, key: 'v' + v.id, who: vlabel(v), sub: (v.vehicle_type || g), vid: v.id };
      typesFor(v).forEach(t => {
        if (NO_DATE.includes(t)) { const have = vdocsOf(v.id).some(x => x.doc_type === t && x.storage_path); T.push(Object.assign({}, base, { what: dn(t), date: '', nodate: true, have, k: 'nodate', cls: have ? 'ok' : 'mute', txt: have ? 'On file' : 'Not uploaded', d: null, kind: 'vdoc', id: v.id, type: t })); return; }
        if (t === 'Insurance') T.push(mk(Object.assign({}, base, { what: t, date: v.insurance_expiry, kind: 'veh', id: v.id, f: 'insurance_expiry' })));
        else if (t === 'Controle Technique') T.push(mk(Object.assign({}, base, { what: t, date: bestCt(v), fromReg: bestCt(v) !== (v.cof_expiry || ''), kind: 'veh', id: v.id, f: 'cof_expiry' })));
        else T.push(mk(Object.assign({}, base, { what: t, date: vdocExpiry(v.id, t), kind: 'vdoc', id: v.id, type: t })));
      });
      const ns = nextService(v); if (ns) T.push(mk(Object.assign({}, base, { what: 'Next service' + (ns.next_due_km ? ` (${ns.next_due_km} km)` : ''), date: ns.next_due_date, kind: 'event', id: ns.id })));
      if (v.licence_expiry) T.push(mk(Object.assign({}, base, { what: 'Road licence / tax', date: v.licence_expiry, kind: 'veh', id: v.id, f: 'licence_expiry' })));
    });
    D.drivers.forEach(d => {
      const base = { g: 'Driver', key: 'd' + d.id, who: d.name, sub: 'Driver' + (d.phone ? ' · ' + d.phone : ''), did: d.id };
      [['licence_expiry', 'Driving licence'], ['medical_expiry', 'Medical fitness']].forEach(([f, lab]) => T.push(mk(Object.assign({}, base, { what: lab, date: d[f], kind: 'drv', id: d.id, f }))));
    });
    D.training.forEach(t => { const d = drv(t.driver_id); if (!d) return; T.push(mk({ g: 'Driver', key: 'd' + d.id, who: d.name, sub: 'Driver' + (d.phone ? ' · ' + d.phone : ''), did: d.id, what: 'Training: ' + t.title + (t.interval_days ? ` (every ${t.interval_days} d)` : ''), date: t.next_due_date, kind: 'trn', id: t.id, t })); });
    D.docs.filter(x => x.entity_type !== 'vehicle').forEach(x => { const dd = x.entity_type === 'driver' ? drv(x.entity_id) : null; T.push(mk(dd ? { g: 'Driver', key: 'd' + dd.id, who: dd.name, sub: 'Driver', did: dd.id, what: x.title || x.doc_type, date: x.expiry_date, kind: 'doc', id: x.id } : { g: 'Other', key: 'o', who: 'Other documents', sub: '', what: (x.title || x.doc_type) + (x.entity_type ? ' (' + x.entity_type + ')' : ''), date: x.expiry_date, kind: 'doc', id: x.id })); });
    return T;
  }
  function timerItems() {
    return assetTimers().filter(t => !t.nodate).map(t => Object.assign({}, t, t.g === 'Truck' || t.g === 'Light vehicle' ? { g: 'Vehicle' } : {})).sort((a, b) => (a.d === null) - (b.d === null) || a.d - b.d);
  }
  const barPct = t => t.k === 'expired' ? 100 : t.k === 'none' || t.k === 'nodate' ? 0 : Math.max(4, Math.min(100, Math.round(t.d / 365 * 100)));
  const RANK = { expired: 0, soon: 1, none: 2, ok: 3, nodate: 4 };
  function renderTimers() {
    const el = $('#view-timers'), all = assetTimers(), dated = all.filter(t => !t.nodate);
    const cnt = k => dated.filter(t => t.k === k).length;
    const gm = new Map(); all.forEach(t => { if (!gm.has(t.key)) gm.set(t.key, { key: t.key, g: t.g, who: t.who, sub: t.sub, vid: t.vid, did: t.did, items: [] }); gm.get(t.key).items.push(t); });
    const groups = [...gm.values()].map(g => { const ds = g.items.filter(t => !t.nodate); g.n = { expired: 0, soon: 0, ok: 0, none: 0 }; ds.forEach(t => g.n[t.k]++); g.worst = ds.length ? ds.slice().sort((a, b) => RANK[a.k] - RANK[b.k])[0].k : 'ok'; g.dated = ds.length; return g; })
      .sort((a, b) => RANK[a.worst] - RANK[b.worst] || a.who.localeCompare(b.who));
    const f = tFilter, q = (tQuery || '').toLowerCase();
    const shown = groups.filter(g => (f === 'All' || (f === 'Due' ? g.n.expired + g.n.soon > 0 : f === 'Not set' ? g.n.none > 0 : g.g === f)) && (!q || g.who.toLowerCase().includes(q)));
    const gcls = k => k === 'expired' ? 'bad' : k === 'soon' ? 'warn' : k === 'none' ? 'mute' : 'ok';
    const gsum = g => [g.n.expired ? g.n.expired + ' expired' : '', g.n.soon ? g.n.soon + ' due' : '', g.n.none ? g.n.none + ' no date' : '', g.n.ok ? g.n.ok + ' valid' : ''].filter(Boolean).join(' · ');
    el.innerHTML = `
      <div class="sheet-head"><h2>Timers</h2><button class="btn" id="tRef">${loading ? 'Loading...' : 'Refresh'}</button></div>
      ${gate()}
      <div class="sumgrid tm"><div><b class="t-bad">${cnt('expired')}</b><span>Expired</span></div><div><b class="t-warn">${cnt('soon')}</b><span>Due 30 d</span></div><div><b class="t-ok">${cnt('ok')}</b><span>Valid</span></div><div><b>${cnt('none')}</b><span>No date</span></div></div>
      ${ctBehind().length ? `<div class="banner"><span><b>${ctBehind().length}</b> CT date${ctBehind().length === 1 ? '' : 's'} in the register ${ctBehind().length === 1 ? 'is' : 'are'} newer than the fleet records.</span><button class="link" id="ctSync">Update fleet</button></div>` : ''}
      <input id="tq" type="search" placeholder="Search reg number or name" value="${esc(tQuery || '')}" autocomplete="off">
      <div class="chips">${['All', 'Due', 'Truck', 'Light vehicle', 'Trailer', 'Driver', 'Not set'].map(c => `<button class="chip ${f === c ? 'on' : ''}" data-f="${c}">${c === 'Due' ? 'Due or expired' : c}</button>`).join('')}</div>
      <div class="row"><button class="btn" id="addTrn">Add training</button><button class="btn" id="addD">Add driver</button><button class="btn" id="addDL">Add drivers (list)</button><button class="btn" id="vDocsT">Documents</button><button class="btn" id="gcfLink">GCF numbers${gcfTodo().length ? ' (' + gcfTodo().length + ' to link)' : ''}</button></div>
      <div class="agrp-wrap">${shown.map(g => { const open = tOpen.has(g.key), pct = g.dated ? Math.round(g.n.ok / g.dated * 100) : 0; return `<div class="agrp ${gcls(g.worst)}"><button class="ahead" data-g="${g.key}"><div class="at"><b>${esc(g.who)}</b><span class="muted">${esc(g.g)}${g.sub && g.sub !== g.g ? ' · ' + esc(g.sub) : ''}</span></div><div class="as"><span class="muted">${esc(gsum(g)) || 'no dates'}</span><div class="bar ${gcls(g.worst)}"><i style="width:${pct}%"></i></div></div><span class="chev">${open ? '▾' : '▸'}</span></button>
        ${open ? `<div class="abody">${g.items.map(t => { const idx = all.indexOf(t); return `<div class="trow"><div class="tl"><span>${esc(t.what)}</span><span class="tdt ${t.nodate ? '' : 't-' + t.cls}">${t.date ? esc(fmtDate(t.date)) + ' · ' : ''}${esc(t.txt)}${t.fromReg ? ' · from register' : ''}</span></div>${t.nodate ? '' : `<div class="bar ${t.cls}"><i style="width:${barPct(t)}%"></i></div>`}<button class="link" data-e="${idx}">${t.kind === 'trn' ? 'Update' : t.nodate ? (t.have ? 'Replace' : 'Upload') : 'Set date'}</button></div>`; }).join('')}
          <div class="row">${g.vid ? `<button class="btn" data-vdoc="${g.vid}">Files</button>` : ''}${g.did ? `<button class="btn" data-dedit="${g.did}">Edit driver</button>` : ''}</div></div>` : ''}</div>`; }).join('') || '<div class="muted">Nothing matches. Add vehicles from the register in Trips, or clear the filter.</div>'}</div>`;
    $('#tRef').onclick = () => loadAll(false);
    if ($('#retry')) $('#retry').onclick = () => loadAll(false);
    const qi = $('#tq'); qi.oninput = () => { tQuery = qi.value; const pos = qi.selectionStart; renderTimers(); const n = $('#tq'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-f]', el).forEach(b => b.onclick = () => { tFilter = b.dataset.f; renderTimers(); });
    $$('[data-g]', el).forEach(b => b.onclick = () => { const k = b.dataset.g; if (tOpen.has(k)) tOpen.delete(k); else tOpen.add(k); renderTimers(); });
    if ($('#ctSync')) $('#ctSync').onclick = syncCt;
    $('#gcfLink').onclick = linkGcf;
    $('#addD').onclick = () => driverModal(null, renderTimers);
    $('#addDL').onclick = () => bulkDrivers();
    $('#addTrn').onclick = addTraining; $('#vDocsT').onclick = () => vehList('');
    $$('[data-e]', el).forEach(b => b.onclick = () => editTimer(all[+b.dataset.e]));
    $$('[data-vdoc]', el).forEach(b => b.onclick = () => vehDocs(+b.dataset.vdoc));
    $$('[data-dedit]', el).forEach(b => b.onclick = () => driverModal(drv(+b.dataset.dedit), renderTimers));
  }
  function editTimer(t) {
    if (t.kind === 'event') { const e = evs().find(x => x.id === t.id); if (e) evModal(e); return; }
    if (t.kind === 'vdoc') return addVehDoc(veh(t.id), t.type, closeModal);
    if (t.kind === 'trn') {
      const tr = t.t;
      openModal(`<h3>${esc(t.what)}</h3><div class="muted">${esc(t.who)}</div>
        <label>Last trained<input type="date" id="tl" value="${esc(tr.last_date || '')}"></label><label>Repeat every (days)<input type="number" step="any" id="ti" value="${esc(tr.interval_days || 365)}"></label>
        <div class="row"><button class="btn primary" id="tToday">Trained today</button><button class="btn" id="tSave">Save dates</button><button class="btn danger" id="tDel">Delete</button><button class="btn" id="tNo">Cancel</button></div>`);
      const save = last => { const iv = +$('#ti').value || 365; act(async () => { await api('PATCH', 'driver_training?id=eq.' + tr.id, { last_date: last, interval_days: iv, next_due_date: last ? addDays(last, iv) : null }); closeModal(); await loadAll(true); }, 'Saved'); };
      $('#tToday').onclick = () => save(todayISO()); $('#tSave').onclick = () => save($('#tl').value); $('#tNo').onclick = closeModal;
      $('#tDel').onclick = () => { if (!confirm('Delete this training record?')) return; act(async () => { await api('DELETE', 'driver_training?id=eq.' + tr.id); closeModal(); await loadAll(true); }, 'Deleted'); };
      return;
    }
    if (t.kind === 'doc') {
      openModal(`<h3>${esc(t.what)}</h3><div class="muted">${esc(t.who)}</div><label>Expiry date<input type="date" id="mi" value="${esc(t.date || '')}"></label>
        <div class="row"><button class="btn primary" id="mok">Save date</button><button class="btn danger" id="mdel">Delete document</button><button class="btn" id="mno">Cancel</button></div>`);
      $('#mno').onclick = closeModal;
      $('#mok').onclick = () => act(async () => { await api('PATCH', 'documents?id=eq.' + t.id, { expiry_date: $('#mi').value || null }); closeModal(); await loadAll(true); }, 'Saved');
      $('#mdel').onclick = () => { if (!confirm('Delete this document entry from the database?')) return; act(async () => { await api('DELETE', 'documents?id=eq.' + t.id); closeModal(); await loadAll(true); }, 'Deleted'); };
      return;
    }
    askText(t.what, t.who + ' · expiry date', 'Save date', v => act(async () => {
      if (t.kind === 'veh') { const x = veh(t.id); const p = { id: x.id, reg: x.reg, licence_expiry: x.licence_expiry || '', insurance_expiry: x.insurance_expiry || '', cof_expiry: x.cof_expiry || '' }; p[t.f] = v; await rpc('save_vehicle', { p }); }
      else { const x = drv(t.id); await rpc('save_driver', { p: { id: x.id, name: x.name, licence_expiry: x.licence_expiry || '', medical_expiry: x.medical_expiry || '', [t.f]: v } }); }
      await loadAll(true);
    }, 'Saved'), { type: 'date', value: t.date || '', clear: true, allowEmpty: true });
  }
  function addTraining() {
    if (!D.drivers.length) return toast('Add a driver first');
    openModal(`<h3>Add training timer</h3><label>Driver<select id="nd">${D.drivers.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>
      <label>Training<input id="nt" placeholder="Defensive driving, Site induction, First aid"></label><label>Repeat every (days)<input type="number" id="ni" value="365"></label><label>Last trained<input type="date" id="nl" value="${todayISO()}"></label>
      <div class="row"><button class="btn primary" id="nok">Add</button><button class="btn" id="nno">Cancel</button></div>`);
    $('#nno').onclick = closeModal;
    $('#nok').onclick = () => { const title = $('#nt').value.trim(); if (!title) return toast('Enter the training name'); const iv = +$('#ni').value || 365, last = $('#nl').value; act(async () => { await api('POST', 'driver_training', { driver_id: +$('#nd').value, title, interval_days: iv, last_date: last || null, next_due_date: last ? addDays(last, iv) : null }); closeModal(); await loadAll(true); }, 'Training added'); };
  }
  function addDocTimer() {
    const subs = [...D.vehicles.map(v => ['vehicle', v.id, vlabel(v)]), ...D.drivers.map(d => ['driver', d.id, d.name])];
    if (!subs.length) return toast('Add vehicles or drivers first');
    openModal(`<h3>Add document timer</h3><label>Belongs to<select id="ns">${subs.map((s, i) => `<option value="${i}">${esc(s[2])} (${s[0]})</option>`).join('')}</select></label>
      <label>Document<input id="nt" placeholder="Permit, Road tax, Insurance disc"></label><label>Expiry date<input type="date" id="ne"></label>
      <div class="row"><button class="btn primary" id="nok">Add</button><button class="btn" id="nno">Cancel</button></div>`);
    $('#nno').onclick = closeModal;
    $('#nok').onclick = () => { const title = $('#nt').value.trim(), exp = $('#ne').value; if (!title || !exp) return toast('Enter the document and its expiry date'); const s = subs[+$('#ns').value]; act(async () => { await api('POST', 'documents', { title, doc_type: 'Other', entity_type: s[0], entity_id: s[1], expiry_date: exp, filename: title, mime: '', size_bytes: 0, notes: '', source: 'PWA', uploaded_at: stamp() }); closeModal(); await loadAll(true); }, 'Document timer added'); };
  }


  /* ---------- trip notes, cash and expenses (detail) ---------- */
  function notesHTML(d) {
    const ns = (D.tnotes || []).filter(n => n.dispatch_id === d.id);
    return `<div class="fc"><h4>Trip notes</h4>${ns.length ? ns.map(n => `<div class="note"><div>${esc(n.note)}</div><div class="muted">${esc(n.created_by || '')} ${esc((n.created_at || '').slice(5, 16))} <button class="link" data-dn="${n.id}">Delete</button></div></div>`).join('') : '<div class="muted">No notes yet.</div>'}<button class="btn" id="addNote">Add note</button></div>`;
  }
  function reconHTML(d) {
    const r = reconOf(d), lock = r.declared;
    const flag = r.st === 'none' ? '' : `<div class="rc-flag ${r.st}">${esc(r.txt)}${r.noPopN ? ` · ${r.noPopN} expense${r.noPopN > 1 ? 's' : ''} without POP (${money(r.noPop)})` : ''}</div>`;
    return `<div class="fc"><h4>Cash and expenses reconciliation</h4>${flag}
      <div class="grp-h"><b>Cash given to driver</b>${lock ? '' : '<button class="link" id="addCash">+ Cash given</button>'}</div>
      ${r.cash.length ? r.cash.map(c => `<div class="chkrow"><div>${money(c.amount)}<div class="muted">${esc((c.given_at || '').slice(0, 16))} ${esc(c.given_by || '')}${c.note ? ' · ' + esc(c.note) : ''}</div></div>${lock ? '' : `<button class="link" data-dc="${c.id}">Delete</button>`}</div>`).join('') : '<div class="muted">No cash recorded.</div>'}
      <div class="grp-h"><b>Expenses</b>${lock ? '' : '<button class="link" id="addExp">+ Expense</button>'}</div>
      ${r.exps.length ? r.exps.map(e => `<div class="chkrow"><div>${esc(e.category)}${e.description ? ' · ' + esc(e.description) : ''}<div class="muted">${esc(fmtDate(e.exp_date))}${e.pop_ref ? ' · POP ' + esc(e.pop_ref) : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="exr"><b>${money(e.amount)}</b> ${e.has_pop ? chip('POP', 'ok') : chip('No POP', 'bad')}${lock ? '' : `<button class="link" data-de="${e.id}">Delete</button>`}</div></div>`).join('') : '<div class="muted">No expenses recorded.</div>'}
      <table class="mini rc"><tbody>
        <tr><td>Cash given</td><td>${money(r.given)}</td></tr>
        <tr><td>Expenses with POP</td><td>${money(r.withPop)}</td></tr>
        <tr><td>Expenses without POP</td><td>${money(r.noPop)}</td></tr>
        <tr><td>Total expenses</td><td>${money(r.spent)}</td></tr>
        <tr><td>Cash returned by driver</td><td>${lock ? money(r.returned) : `<input id="rcRet" type="number" step="any" inputmode="decimal" value="${r.returned || ''}" placeholder="0.00">`}</td></tr>
        <tr class="var"><td><b>Variance</b> <span class="muted">${r.declared ? '' : 'until declared'}</span></td><td><b class="${Math.abs(r.variance) > 0.004 ? 't-bad' : 't-ok'}">${money(r.variance)}</b></td></tr></tbody></table>
      <div class="muted">Variance = cash given minus expenses minus cash returned. Positive: driver still holds cash. Negative: driver spent own money.</div>
      ${lock ? `<div class="muted">Declared by ${esc(r.rc.declared_by || '')} ${esc((r.rc.declared_at || '').slice(0, 16))}${r.rc.declared_note ? ': ' + esc(r.rc.declared_note) : ''}</div><button class="btn" id="reopen">Reopen recon</button>` : `<button class="btn primary" id="declare" ${r.any ? '' : 'disabled'}>Declare recon</button>`}
    </div>`;
  }
  function bindMoney(el, d) {
    const reload = msg => act(async () => { await loadAll(true); }, msg);
    const run = (fn, msg) => act(async () => { await fn(); await loadAll(true); }, msg);
    $('#addNote').onclick = () => askText('Trip note', d.ref, 'Save note', v => run(() => api('POST', 'trip_notes', { dispatch_id: d.id, note: v, created_by: who(), created_at: stamp() }), 'Note saved'));
    $$('[data-dn]', el).forEach(b => b.onclick = () => { if (confirm('Delete this note?')) run(() => api('DELETE', 'trip_notes?id=eq.' + b.dataset.dn), 'Note deleted'); });
    if ($('#addCash')) $('#addCash').onclick = () => {
      openModal(`<h3>Cash given to driver</h3><label>Amount<input id="ca" type="number" step="any" inputmode="decimal"></label><label>Note<input id="cn" placeholder="e.g. fuel advance, border fees"></label><div class="row"><button class="btn primary" id="cok">Save</button><button class="btn" id="cno">Cancel</button></div>`);
      $('#cno').onclick = closeModal;
      $('#cok').onclick = () => { const a = +$('#ca').value; if (!(a > 0)) return toast('Enter the amount'); const n = $('#cn').value.trim(); closeModal(); run(() => api('POST', 'trip_cash', { dispatch_id: d.id, amount: a, given_at: stamp(), given_by: who(), note: n }), 'Cash recorded'); };
    };
    $$('[data-dc]', el).forEach(b => b.onclick = () => { if (confirm('Delete this cash entry?')) run(() => api('DELETE', 'trip_cash?id=eq.' + b.dataset.dc), 'Deleted'); });
    if ($('#addExp')) $('#addExp').onclick = () => {
      openModal(`<h3>Add expense</h3><label>Date<input id="ed" type="date" value="${todayISO()}"></label><label>Category<select id="ec">${EXP_CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label>Description<input id="eds" placeholder="e.g. 300 L diesel, Kasumbalesa"></label><label>Amount<input id="ea" type="number" step="any" inputmode="decimal"></label><label class="chk"><input type="checkbox" id="ep"> Proof of payment (receipt) available</label><label>POP / receipt number<input id="er"></label><label>Note<input id="en"></label><div class="row"><button class="btn primary" id="eok">Save</button><button class="btn" id="eno">Cancel</button></div>`);
      $('#eno').onclick = closeModal;
      $('#eok').onclick = () => { const a = +$('#ea').value; if (!(a > 0)) return toast('Enter the amount'); const rec = { dispatch_id: d.id, exp_date: $('#ed').value || todayISO(), category: $('#ec').value, description: $('#eds').value.trim(), amount: a, has_pop: $('#ep').checked, pop_ref: $('#er').value.trim(), note: $('#en').value.trim(), created_by: who(), created_at: stamp() }; closeModal(); run(() => api('POST', 'trip_expenses', rec), 'Expense recorded'); };
    };
    $$('[data-de]', el).forEach(b => b.onclick = () => { if (confirm('Delete this expense?')) run(() => api('DELETE', 'trip_expenses?id=eq.' + b.dataset.de), 'Deleted'); });
    const saveRet = async () => { const r = reconOf(d), v = +($('#rcRet') || {}).value || 0; if (r.rc) await api('PATCH', 'trip_recon?dispatch_id=eq.' + d.id, { cash_returned: v }); else await api('POST', 'trip_recon', { dispatch_id: d.id, status: 'Open', cash_returned: v }); };
    if ($('#rcRet')) $('#rcRet').onchange = () => run(saveRet, 'Saved');
    if ($('#declare')) $('#declare').onclick = () => {
      const r = reconOf(d), ret = +($('#rcRet') || {}).value || 0, vr = Math.round((r.given - r.spent - ret) * 100) / 100;
      openModal(`<h3>Declare recon, ${esc(d.ref)}</h3><div class="muted">Cash given ${money(r.given)}, expenses ${money(r.spent)}, returned ${money(ret)}.</div><div class="rc-flag ${Math.abs(vr) > 0.004 ? 'var' : 'ok'}">Variance ${money(vr)}${r.noPopN ? ` · ${r.noPopN} expense(s) without POP` : ''}</div><label>Note (explain any variance)<textarea id="dn" rows="3"></textarea></label><div class="row"><button class="btn primary" id="dok">Declare</button><button class="btn" id="dno">Cancel</button></div>`);
      $('#dno').onclick = closeModal;
      $('#dok').onclick = () => { const n = $('#dn').value.trim(); if (Math.abs(vr) > 0.004 && !n) return toast('Explain the variance in the note'); closeModal(); run(async () => { const body = { status: 'Declared', cash_returned: ret, declared_by: who(), declared_at: stamp(), declared_note: n }; if (r.rc) await api('PATCH', 'trip_recon?dispatch_id=eq.' + d.id, body); else await api('POST', 'trip_recon', Object.assign({ dispatch_id: d.id }, body)); }, 'Recon declared'); };
    };
    if ($('#reopen')) $('#reopen').onclick = () => { if (confirm('Reopen this recon? The variance will show as open again.')) run(() => api('PATCH', 'trip_recon?dispatch_id=eq.' + d.id, { status: 'Open', declared_by: null, declared_at: null, declared_note: null }), 'Recon reopened'); };
    void reload;
  }
  function tripReport(d) {
    if (!window.XLSX) return toast('Excel library not loaded');
    const v = veh(d.vehicle_id), dr = drv(d.driver_id), tr = trailersOf(d.id), r = reconOf(d), wb = XLSX.utils.book_new();
    const sheet = (name, rows, widths) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = widths.map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    sheet('Trip summary', [['Trip ref', d.ref], ['Status', d.status], ['Date', fmtDate(d.date)], ['Dispatch time', d.started_at || ''], ['Driver', dr ? dr.name : ''], ['Horse', v ? vreg(v) : ''], ['Trailers', tr.map(t => t.reg).join(' + ')], ['From', d.origin], ['To', d.destination], ['Customer', d.customer], ['Distance km', d.distance_km], ['Tonnes', d.tonnage], ['Trip notes', d.notes || ''], [], ['RECONCILIATION', r.txt], ['Cash given', r.given], ['Expenses with POP', r.withPop], ['Expenses without POP', r.noPop], ['Total expenses', r.spent], ['Cash returned', r.returned], ['Variance', r.variance], ['Declared', r.declared ? 'Yes, by ' + (r.rc.declared_by || '') + ' ' + (r.rc.declared_at || '') : 'No, variance open'], ['Declaration note', r.rc ? r.rc.declared_note || '' : '']], [24, 50]);
    sheet('Load', [['Product', 'Description', 'Qty', 'Unit', 'Weight t']].concat(linesOf(d.id).map(l => [l.product, l.description, l.quantity, l.unit, l.weight_t])), [24, 30, 8, 8, 10]);
    sheet('Cash given', [['Date', 'Amount', 'Given by', 'Note']].concat(r.cash.map(c => [c.given_at, c.amount, c.given_by, c.note])), [20, 12, 16, 40]);
    sheet('Expenses', [['Date', 'Category', 'Description', 'Amount', 'POP', 'POP number', 'Note']].concat(r.exps.map(e => [fmtDate(e.exp_date), e.category, e.description, e.amount, e.has_pop ? 'With POP' : 'NO POP', e.pop_ref, e.note])), [13, 24, 36, 12, 10, 16, 30]);
    sheet('Trip notes', [['When', 'By', 'Note']].concat((D.tnotes || []).filter(n => n.dispatch_id === d.id).map(n => [n.created_at, n.created_by, n.note])), [20, 16, 70]);
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    AR.download('Trip-' + String(d.ref).replace(/[^A-Za-z0-9_-]/g, '_') + '.xlsx', new Blob([out], { type: 'application/octet-stream' }));
  }


  /* ---------- vehicle documents (upload, view, delete) ---------- */
  const DOC_TYPES = ['Registration (carte grise)', 'Transport route authorization', "Demande d'immatriculation", 'Insurance', 'Controle Technique', 'Carte de stationnement', 'Vignette (impôt + TSCR)', 'Other'];
  const NO_DATE = ['Registration (carte grise)', "Demande d'immatriculation", 'Other'];
  const dn = t => t === 'Registration (carte grise)' ? 'Carte rose (Immatriculation)' : t === "Demande d'immatriculation" ? 'Carte rose (Immatriculation)' : t === 'Transport route authorization' ? 'Route authorization' : t === 'Carte de stationnement' ? 'Stationnement (Parking)' : t === 'Vignette (impôt + TSCR)' ? 'Vignette' : t;
  const isLV = v => /pickup|ldv|light/i.test(v.vehicle_type || '');
  const typesFor = v => DOC_TYPES.filter(t => t === "Demande d'immatriculation" ? false : t === 'Carte de stationnement' ? !isLV(v) : true);
  const vdocsOf = id => (D.vdocs || []).filter(x => x.entity_id === id);
  const vdocExpiry = (id, type) => (vdocsOf(id).filter(x => x.doc_type === type && x.expiry_date).map(x => x.expiry_date).sort().pop()) || '';
  async function storage(method, path, body, ctype) {
    await AR.ensureToken(); const t = AR.auth();
    const h = { apikey: AR.SB_KEY, Authorization: 'Bearer ' + t.access }; if (ctype) h['Content-Type'] = ctype;
    const r = await fetch(AR.SB_URL + '/storage/v1/' + path, { method, headers: h, body });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.message || j.error || ('Storage error ' + r.status)); }
    return r.json().catch(() => ({}));
  }
  async function shrink(file) {
    if (!/^image\//.test(file.type)) return file;
    try {
      const bmp = await createImageBitmap(file), sc = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
      return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch (e) { return file; }
  }
  function vehList(q) {
    const list = D.vehicles.filter(v => !q || (v.reg + ' ' + (v.model || '')).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.reg.localeCompare(b.reg));
    openModal(`<h3>Vehicle documents</h3><input id="vq" type="search" placeholder="Search reg number" value="${esc(q)}" autocomplete="off">
      ${list.length ? list.map(v => { const n = vdocsOf(v.id).length; return `<button class="btn" data-vd="${v.id}"><b>${esc(vreg(v))}</b> ${esc(v.model || '')}<br><span class="muted">${esc(v.vehicle_type || '')} · ${n} file${n === 1 ? '' : 's'} uploaded</span></button>`; }).join('') : '<div class="muted">No vehicles. Use Add vehicles from register in Trips first.</div>'}
      <div class="row"><button class="btn" id="vdx">Close</button></div>`);
    $('#vdx').onclick = closeModal;
    const qi = $('#vq'); qi.oninput = () => { const pos = qi.selectionStart; vehList(qi.value); const n = $('#vq'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-vd]', modal()).forEach(b => b.onclick = () => vehDocs(+b.dataset.vd));
  }
  function vehDocs(id) {
    const v = veh(id); if (!v) return vehList('');
    const rows = typesFor(v).map(t => {
      const files = vdocsOf(id).filter(x => x.doc_type === t), exp = vdocExpiry(id, t) || (t === 'Insurance' ? v.insurance_expiry : t === 'Controle Technique' ? v.cof_expiry : '');
      const tc = exp ? timerCls(exp) : null;
      return `<div class="plgrp"><div class="plrow dh"><b>${esc(dn(t))}</b><span class="dr">${NO_DATE.includes(t) ? '' : (tc ? `<span class="pill ${tc.cls}">${esc(fmtDate(exp))} · ${esc(tc.txt)}</span>` : '<span class="pill bad">No date</span>')}<button class="btn" data-add="${esc(t)}">+</button></span></div>
        ${files.map(f => `<div class="plrow"><span>${esc(f.filename || 'Date only')}<br><span class="muted">${esc((f.uploaded_at || '').slice(0, 10))}${f.expiry_date ? ' · exp ' + esc(fmtDate(f.expiry_date)) : ''}${f.notes ? ' · ' + esc(f.notes) : ''}</span></span><span>${f.storage_path ? `<button class="link" data-view="${f.id}">View</button> ` : ''}<button class="link" data-del="${f.id}">Delete</button></span></div>`).join('')}</div>`;
    }).join('');
    openModal(`<h3>${esc(vreg(v))} documents</h3><div class="muted">${esc(v.model || '')} · ${esc(v.vehicle_type || '')}</div>${rows}<div class="row"><button class="btn" id="vdb">Back to vehicles</button><button class="btn" id="vdx">Close</button></div>`);
    $('#vdb').onclick = () => vehList(''); $('#vdx').onclick = closeModal;
    $$('[data-add]', modal()).forEach(b => b.onclick = () => addVehDoc(v, b.dataset.add));
    $$('[data-view]', modal()).forEach(b => b.onclick = () => act(async () => {
      const f = D.vdocs.find(x => x.id === +b.dataset.view); const r = await storage('POST', 'object/sign/fleet-uploads/' + f.storage_path, JSON.stringify({ expiresIn: 300 }), 'application/json');
      const url = AR.SB_URL + '/storage/v1' + r.signedURL; window.open(url, '_blank');
    }));
    $$('[data-del]', modal()).forEach(b => b.onclick = () => { const f = D.vdocs.find(x => x.id === +b.dataset.del); if (!confirm('Delete ' + (f.filename || 'this entry') + '?')) return; act(async () => {
      if (f.storage_path) { try { await storage('DELETE', 'object/fleet-uploads/' + f.storage_path); } catch (e) { /* file may already be gone */ } }
      await api('DELETE', 'documents?id=eq.' + f.id); await loadAll(true); vehDocs(id);
    }, 'Deleted'); });
  }
  function addVehDoc(v, type, back) {
    const done = () => (back ? back() : vehDocs(v.id));
    const dated = !NO_DATE.includes(type);
    openModal(`<h3>${esc(type)}</h3><div class="muted">${esc(vreg(v))}</div>
      <label>Photo or PDF${dated ? ' (optional)' : ''}<input type="file" id="df" accept="image/*,application/pdf"></label>
      ${dated ? `<label>Expiry date<input type="date" id="dx" value="${esc(vdocExpiry(v.id, type) || '')}"></label>` : ''}
      <label>Note<input id="dn" placeholder="optional"></label>
      <div class="row"><button class="btn primary" id="dok">Upload</button><button class="btn" id="dno">Cancel</button></div>`);
    $('#dno').onclick = done;
    $('#dok').onclick = () => {
      const f0 = $('#df').files[0], exp = dated ? $('#dx').value : '';
      if (!f0 && !dated) return toast('Choose a photo or PDF'); if (dated && !exp) return toast('Enter the expiry date shown on the document');
      if (f0 && f0.size > 15 * 1024 * 1024) return toast('File is too large (15 MB maximum)');
      const note = $('#dn').value.trim(); $('#dok').disabled = true; $('#dok').textContent = 'Uploading...';
      act(async () => {
        const f = f0 ? await shrink(f0) : null, ext = f ? (f.name.match(/\.(\w+)$/) || [0, 'bin'])[1].toLowerCase() : '', path = f ? `vehicles/${v.id}/${Date.now()}.${ext}` : null;
        if (f) await storage('POST', 'object/fleet-uploads/' + path, f, f.type || 'application/octet-stream');
        try { await api('POST', 'documents', { title: type, doc_type: type, entity_type: 'vehicle', entity_id: v.id, filename: f ? type + ' ' + v.reg + '.' + ext : '', mime: f ? f.type || '' : '', size_bytes: f ? f.size : 0, expiry_date: exp || null, notes: note, source: 'PWA', uploaded_by: who(), uploaded_at: stamp(), storage_path: path }); }
        catch (e) { if (path) { try { await storage('DELETE', 'object/fleet-uploads/' + path); } catch (x) { /* ignore */ } } throw e; }
        if (exp && (type === 'Insurance' || type === 'Controle Technique')) await rpc('save_vehicle', { p: { id: v.id, reg: v.reg, licence_expiry: v.licence_expiry || '', insurance_expiry: type === 'Insurance' ? exp : (v.insurance_expiry || ''), cof_expiry: type === 'Controle Technique' ? exp : (v.cof_expiry || '') } });
        await loadAll(true); done();
      }, 'Uploaded');
    };
  }

  /* ---------- report extras ---------- */
  function weekTrips() { const end = addDays(week, 6); return D.dispatches.filter(d => d.date >= week && d.date <= end).sort((a, b) => a.date.localeCompare(b.date) || (a.started_at || '').localeCompare(b.started_at || '')); }
  const tripRow = d => { const v = veh(d.vehicle_id), dr = drv(d.driver_id), tr = trailersOf(d.id), r = readiness(d); return { d, v, dr, tr, r, load: linesOf(d.id).map(l => `${l.quantity ? l.quantity + ' ' + (l.unit || '') + ' ' : ''}${l.product}`).join(', ') || d.product_line || '' }; };
  const ready = x => x.d.status === 'Completed' ? 'Completed' : x.d.status === 'In transit' ? 'Dispatched' : x.r.ready ? 'Ready' : 'NOT READY';
  function hasData() { return !!D.at; }
  const rcFlag = d => { const r = reconOf(d); return r.st === 'none' ? '' : `<br><span class="t-${r.st === 'ok' ? 'ok' : r.st === 'open' ? 'warn' : 'bad'}">${esc(r.txt)}${r.noPopN ? ', ' + r.noPopN + ' without POP' : ''}</span>`; };
  function reconReportHTML(rows) {
    const withR = rows.map(x => ({ x, r: reconOf(x.d) })).filter(y => y.r.any);
    if (!withR.length) return '<h4>Trip cash and expense reconciliation</h4><p class="muted">No cash or expenses recorded for this week.</p>';
    const exps = withR.flatMap(y => y.r.exps.map(e => ({ ref: y.x.d.ref, e })));
    const notes = rows.flatMap(x => (D.tnotes || []).filter(n => n.dispatch_id === x.d.id).map(n => ({ ref: x.d.ref, n })));
    return `<h4>Trip cash and expense reconciliation</h4>
      <table><thead><tr><th>Trip</th><th>Driver</th><th>Route</th><th>Cash given</th><th>Expenses with POP</th><th>Expenses no POP</th><th>Returned</th><th>Variance</th><th>Recon</th></tr></thead><tbody>${withR.map(({ x, r }) => `<tr><td>${esc(x.d.ref)}</td><td>${esc(x.dr ? x.dr.name : '')}</td><td>${esc(x.d.origin)} &rarr; ${esc(x.d.destination)}</td><td>${money(r.given)}</td><td>${money(r.withPop)}</td><td>${r.noPop ? `<span class="t-bad">${money(r.noPop)}</span>` : '0.00'}</td><td>${money(r.returned)}</td><td><b class="${Math.abs(r.variance) > 0.004 ? 't-bad' : 't-ok'}">${money(r.variance)}</b></td><td><span class="t-${r.st === 'ok' ? 'ok' : r.st === 'open' ? 'warn' : 'bad'}">${esc(r.txt)}</span></td></tr>`).join('')}</tbody></table>
      <h4>Trip expenses</h4>
      <table><thead><tr><th>Trip</th><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>POP</th></tr></thead><tbody>${exps.map(({ ref, e }) => `<tr><td>${esc(ref)}</td><td>${esc(fmtDate(e.exp_date))}</td><td>${esc(e.category)}</td><td>${esc(e.description || '')}</td><td>${money(e.amount)}</td><td>${e.has_pop ? 'Yes' + (e.pop_ref ? ' ' + esc(e.pop_ref) : '') : '<span class="t-bad">NO POP</span>'}</td></tr>`).join('')}</tbody></table>
      ${notes.length ? `<h4>Trip notes</h4><table><thead><tr><th>Trip</th><th>When</th><th>Note</th></tr></thead><tbody>${notes.map(({ ref, n }) => `<tr><td>${esc(ref)}</td><td>${esc((n.created_at || '').slice(0, 16))}</td><td>${esc(n.note)}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }
  function extraHTML(sc) {
    if (!hasData()) return '';
    sc = sc || new Set(['dispatch', 'recon', 'timers']);
    const end = addDays(week, 6), rows = weekTrips().map(tripRow), T = timerItems(), due = T.filter(t => ['expired', 'soon'].includes(t.k));
    const fails = [];
    D.checks.filter(c => c.status === 'Fail').forEach(c => { const d = D.dispatches.find(x => x.id === c.dispatch_id); if (d) fails.push([d.ref, 'Vehicle', c.item, c.notes]); });
    D.dchecks.filter(c => c.status === 'Fail').forEach(c => { const d = D.dispatches.find(x => x.id === c.dispatch_id); if (d) fails.push([d.ref, c.subject_type + ' ' + c.subject_label, c.item, c.notes]); });
    const cls = t => t === 'expired' ? 'bad' : t === 'soon' ? 'warn' : t === 'ok' ? 'ok' : 'mute';
    const P_DISPATCH = `
      <h4>Weekly dispatch schedule: ${esc(fmtDate(week))} to ${esc(fmtDate(end))}</h4>
      ${rows.length ? `<table><thead><tr><th>Day</th><th>Ref</th><th>Horse + trailers</th><th>Driver</th><th>Route</th><th>Load</th><th>Status</th></tr></thead><tbody>${rows.map(x => `<tr><td>${DAYN[(new Date(x.d.date + 'T00:00:00').getDay() + 6) % 7].slice(0, 3)} ${esc(fmtDate(x.d.date))}</td><td>${esc(x.d.ref)}</td><td>${esc(x.v ? x.v.reg : '?')}${x.tr.length ? ' + ' + esc(x.tr.map(t => vreg(t)).join(' + ')) : ''}</td><td>${esc(x.dr ? x.dr.name : '')}</td><td>${esc(x.d.origin)} &rarr; ${esc(x.d.destination)}</td><td>${esc(x.load)}</td><td>${esc(x.d.status === 'Planned' ? ready(x) : x.d.status + (x.d.started_at ? ' ' + x.d.started_at.slice(11, 16) : ''))}${rcFlag(x.d)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No dispatches planned this week.</p>'}
            <h4>Pre-dispatch checks (vehicle and documents)</h4>
      ${rows.filter(x => x.d.status !== 'Completed').length ? `<table><thead><tr><th>Ref</th><th>Vehicle checks</th><th>Document checks</th><th>Driver countersign</th><th>Result</th><th>Still needed</th></tr></thead><tbody>${rows.filter(x => x.d.status !== 'Completed').map(x => `<tr><td>${esc(x.d.ref)}</td><td>${x.r.vOk}/21${x.r.vFail ? ' (' + x.r.vFail + ' fail)' : ''}</td><td>${x.r.dTot ? x.r.dOk + '/' + x.r.dTot : 'Not started'}</td><td>${x.r.signed ? 'Yes' : 'No'}</td><td><span class="t-${x.d.status === 'In transit' || x.r.ready ? 'ok' : 'bad'}">${esc(ready(x))}</span></td><td>${esc(x.d.status === 'In transit' ? '' : x.r.missing.join(', '))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No open dispatches this week.</p>'}
      ${fails.length ? `<h4>Failed checks</h4><table><thead><tr><th>Trip</th><th>Subject</th><th>Item</th><th>Note</th></tr></thead><tbody>${fails.map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
      `;
    const P_TIMERS = `
      <h4>Timers: expired and due within 30 days</h4>
      ${due.length ? `<table><thead><tr><th>Type</th><th>Subject</th><th>Item</th><th>Expiry</th><th>Status</th></tr></thead><tbody>${due.map(t => `<tr><td>${esc(t.g)}</td><td>${esc(t.who)}</td><td>${esc(t.what)}</td><td>${esc(fmtDate(t.date))}</td><td><span class="t-${cls(t.k)}">${esc(t.txt)}</span></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nothing expired or due within 30 days.</p>'}
      `;
    return (sc.has('dispatch') ? P_DISPATCH : '') + (sc.has('recon') ? reconReportHTML(rows) : '') + (sc.has('timers') ? P_TIMERS : '') + `<div class="foot">Fleet data as at ${esc(new Date(D.at).toLocaleString())}.</div>`;
  }
  function extraText(sc) {
    if (!hasData()) return '';
    sc = sc || new Set(['dispatch', 'recon', 'timers']);
    const L = [''], rows = weekTrips().map(tripRow);
    if (sc.has('dispatch')) { L.push(`*Weekly dispatch schedule ${fmtDate(week)} to ${fmtDate(addDays(week, 6))}*`);
    if (!rows.length) L.push('No dispatches planned.');
    rows.forEach(x => L.push(`${fmtDate(x.d.date)} ${x.d.ref}: ${vreg(x.v)}${x.tr.length ? '+' + x.tr.map(t => vreg(t)).join('+') : ''}, ${x.dr ? x.dr.name : '?'}, ${x.d.origin} to ${x.d.destination}, ${x.load}. ${x.d.status === 'Planned' ? ready(x) + (x.r.ready ? '' : ' (' + x.r.missing.join(', ') + ')') : x.d.status}`)); }
    const rcs = rows.map(x => ({ x, r: reconOf(x.d) })).filter(y => y.r.any);
    if (sc.has('recon') && rcs.length) { L.push('', '*Trip recon*'); rcs.forEach(({ x, r }) => L.push(`${x.d.ref}: cash ${money(r.given)}, expenses ${money(r.spent)} (no POP ${money(r.noPop)}), returned ${money(r.returned)}, variance ${money(r.variance)}. ${r.txt}`)); }
    const due = timerItems().filter(t => ['expired', 'soon'].includes(t.k));
    if (sc.has('timers')) { L.push('', '*Timers due*'); if (!due.length) L.push('None within 30 days.');
    due.forEach(t => L.push(`- ${t.g} ${t.who}: ${t.what}, ${fmtDate(t.date)} (${t.txt})`)); }
    return L.join('\n');
  }
  function extraSheets(wb, sc) {
    if (!hasData() || !window.XLSX) return;
    sc = sc || new Set(['dispatch', 'recon', 'timers']);
    const add = (name, rows, widths) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'Nothing recorded' }]); ws['!cols'] = (widths || Object.keys(rows[0] || { a: 1 }).map(() => 18)).map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    const rows = weekTrips().map(tripRow);
    if (sc.has('dispatch')) add('Weekly schedule', rows.map(x => ({ 'Week': fmtDate(week) + ' to ' + fmtDate(addDays(week, 6)), 'Day': DAYN[(new Date(x.d.date + 'T00:00:00').getDay() + 6) % 7], 'Date': fmtDate(x.d.date), 'Trip ref': x.d.ref, 'Status': x.d.status, 'Dispatch time': x.d.started_at || '', 'Horse': x.v ? x.v.reg : '', 'Trailers': x.tr.map(t => vreg(t)).join(' + '), 'Driver': x.dr ? x.dr.name : '', 'From': x.d.origin, 'To': x.d.destination, 'Customer': x.d.customer, 'Load': x.load, 'Tonnes': x.d.tonnage, 'Distance km': x.d.distance_km, 'Cash given': reconOf(x.d).given || '', 'Expenses': reconOf(x.d).spent || '', 'Variance': reconOf(x.d).any ? reconOf(x.d).variance : '', 'Recon flag': reconOf(x.d).any ? reconOf(x.d).txt + (reconOf(x.d).noPopN ? ', ' + reconOf(x.d).noPopN + ' without POP' : '') : '' })), [24, 12, 13, 16, 12, 18, 14, 22, 20, 16, 18, 18, 36, 9, 11, 12, 12, 12, 40]);
    if (sc.has('dispatch')) add('Pre-dispatch checks', rows.map(x => ({ 'Trip ref': x.d.ref, 'Date': fmtDate(x.d.date), 'Horse': x.v ? x.v.reg : '', 'Trailers': x.tr.map(t => vreg(t)).join(' + '), 'Driver': x.dr ? x.dr.name : '', 'Vehicle checks passed': x.d.status === 'Completed' ? '' : x.r.vOk + '/21', 'Vehicle fails': x.r.vFail, 'Document checks passed': x.r.dTot ? x.r.dOk + '/' + x.r.dTot : (x.d.status === 'Completed' ? '' : 'Not started'), 'Driver countersigned': x.d.status === 'Completed' ? '' : x.r.signed ? 'Yes' : 'No', 'Result': ready(x), 'Still needed': x.d.status === 'Planned' ? x.r.missing.join(', ') : '' })), [16, 13, 14, 22, 20, 14, 10, 14, 12, 12, 44]);
    const items = [];
    const inWeek = new Set(weekTrips().map(d => d.id));
    D.checks.filter(c => inWeek.has(c.dispatch_id)).forEach(c => items.push({ 'Trip ref': (D.dispatches.find(d => d.id === c.dispatch_id) || {}).ref, 'Check type': 'Vehicle: ' + c.category, 'Subject': '', 'Item': c.item, 'Result': c.status, 'Expiry': '', 'Note': c.notes, 'Checked by': c.checked_by, 'Checked at': c.checked_at }));
    D.dchecks.filter(c => inWeek.has(c.dispatch_id)).forEach(c => items.push({ 'Trip ref': (D.dispatches.find(d => d.id === c.dispatch_id) || {}).ref, 'Check type': 'Document', 'Subject': c.subject_type + ' ' + c.subject_label, 'Item': c.item, 'Result': c.status, 'Expiry': c.expiry_date ? fmtDate(c.expiry_date) : '', 'Note': c.notes, 'Checked by': c.checked_by, 'Checked at': c.checked_at }));
    if (sc.has('dispatch')) add('Check results', items, [16, 26, 28, 40, 12, 13, 30, 18, 18]);
    const rr = rows.map(x => ({ x, r: reconOf(x.d) })).filter(y => y.r.any);
    if (sc.has('recon')) add('Trip recon', rr.map(({ x, r }) => ({ 'Trip ref': x.d.ref, 'Date': fmtDate(x.d.date), 'Driver': x.dr ? x.dr.name : '', 'Horse': x.v ? vreg(x.v) : '', 'From': x.d.origin, 'To': x.d.destination, 'Cash given': r.given, 'Expenses with POP': r.withPop, 'Expenses without POP': r.noPop, 'Total expenses': r.spent, 'Cash returned': r.returned, 'Variance': r.variance, 'Status': r.txt, 'Declared by': r.rc ? r.rc.declared_by || '' : '', 'Declared at': r.rc ? r.rc.declared_at || '' : '', 'Declaration note': r.rc ? r.rc.declared_note || '' : '' })), [16, 13, 20, 14, 16, 16, 12, 14, 14, 13, 12, 11, 34, 14, 18, 40]);
    if (sc.has('recon')) add('Trip expenses', rr.flatMap(({ x, r }) => r.exps.map(e => ({ 'Trip ref': x.d.ref, 'Driver': x.dr ? x.dr.name : '', 'Date': fmtDate(e.exp_date), 'Category': e.category, 'Description': e.description, 'Amount': e.amount, 'POP': e.has_pop ? 'With POP' : 'NO POP', 'POP number': e.pop_ref, 'Note': e.note, 'Captured by': e.created_by }))), [16, 20, 13, 24, 36, 12, 10, 16, 30, 16]);
    if (sc.has('recon')) add('Trip notes', rows.flatMap(x => (D.tnotes || []).filter(n => n.dispatch_id === x.d.id).map(n => ({ 'Trip ref': x.d.ref, 'When': n.created_at, 'By': n.created_by, 'Note': n.note }))), [16, 20, 16, 70]);
    if (sc.has('timers')) add('Timers', timerItems().map(t => ({ 'Type': t.g, 'Subject': t.who, 'Item': t.what, 'Expiry date': t.date ? fmtDate(t.date) : '', 'Days left': t.d === null ? '' : t.d, 'Status': t.k === 'expired' ? 'EXPIRED' : t.k === 'soon' ? 'Due within 30 days' : t.k === 'ok' ? 'Valid' : 'No date set' })), [12, 30, 36, 14, 10, 20]);
  }

  /* ---------- LOG: incidents, servicing, repairs and recoveries per asset ---------- */
  const KINDS = ['Incident', 'Service', 'Repair', 'Recovery'];
  const KCLS = { Incident: 'bad', Service: 'info', Repair: 'warn', Recovery: 'mute' };
  const lui = { kind: 'All', st: 'All', q: '' };
  const role = () => (AR.role ? AR.role() : '');
  const canLog = () => ['admin', 'office'].includes(role());
  const evs = () => D.events || [];
  const dayDiff = (a, b) => Math.max(0, Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5));
  const evDays = e => dayDiff(e.event_date, e.status === 'Done' ? (e.closed_date || e.event_date) : todayISO());
  const evMatches = (e, v) => normReg(e.reg) && normReg(e.reg) === normReg(v.reg);
  function nextService(v) {
    const l = evs().filter(e => e.kind === 'Service' && e.next_due_date && evMatches(e, v)).sort((a, b) => (b.event_date + b.id).localeCompare(a.event_date + a.id));
    return l[0] || null;
  }
  const assetNext = a => evs().filter(e => e.kind === 'Service' && e.next_due_date && e.asset_id === a.id).sort((x, y) => (y.event_date + y.id).localeCompare(x.event_date + x.id))[0] || null;
  function logStats() {
    const t = todayISO(), from = addDays(t, -30), E = evs(), recent = E.filter(e => e.event_date >= from);
    const lost = E.filter(e => ['Repair', 'Recovery'].includes(e.kind) && (e.event_date >= from || e.status !== 'Done'));
    return { open: E.filter(e => e.status !== 'Done').length, inc: recent.filter(e => e.kind === 'Incident').length, cost: recent.reduce((n, e) => n + (+e.cost || 0), 0), down: lost.reduce((n, e) => n + evDays(e), 0), total: E.length };
  }
  const evStatusCls = e => e.status === 'Done' ? 'ok' : e.status === 'In progress' ? 'warn' : 'bad';
  function renderLog() {
    const el = $('#view-log'); if (!el) return;
    const s = logStats(), q = lui.q.trim().toLowerCase(), r = role();
    const list = evs().filter(e => (lui.kind === 'All' || e.kind === lui.kind) && (lui.st === 'All' || (lui.st === 'Open' ? e.status !== 'Done' : e.status === 'Done')) && (!q || [e.asset_label, e.reg, e.title, e.details, e.supplier, e.driver, e.location].some(x => String(x || '').toLowerCase().includes(q))));
    const addKinds = canLog() ? KINDS : r === 'dispatcher' ? ['Incident'] : [];
    el.innerHTML = `<div class="sheet-head"><h2>Incidents, servicing and repairs</h2><span class="muted">${loading ? 'Loading...' : ''}</span></div>
      ${err ? `<div class="banner t-bad">${esc(err)}</div>` : ''}
      <div class="tiles dash"><div class="tile ${s.open ? 'warnt' : ''}"><b>${s.open}</b><span>Open items</span></div><div class="tile"><b>${s.inc}</b><span>Incidents, 30 days</span></div><div class="tile"><b>${money(s.cost)}</b><span>Cost, 30 days</span></div><div class="tile"><b>${s.down}</b><span>Repair downtime days, 30 d</span></div></div>
      <div class="row">${addKinds.map(k => `<button class="btn ${k === 'Incident' ? 'primary' : ''}" data-evnew="${k}">+ ${k}</button>`).join('')}<button class="btn" id="evRef">Refresh</button></div>
      <div class="toolbar"><input id="evq" type="search" placeholder="Search asset, plate, title, supplier" value="${esc(lui.q)}" autocomplete="off"></div>
      <div class="chips">${['All', ...KINDS].map(k => `<button class="chip ${lui.kind === k ? 'on' : ''}" data-evk="${k}">${k}</button>`).join('')}${[['All', 'Any status'], ['Open', 'Open'], ['Done', 'Done']].map(([v, l]) => `<button class="chip ${lui.st === v ? 'on' : ''}" data-evs="${v}">${l}</button>`).join('')}</div>
      <div class="docs-list">${list.length ? list.map(e => {
        const ns = e.kind === 'Service' && e.next_due_date ? timerCls(e.next_due_date) : null;
        return `<button class="evc k-${KCLS[e.kind]}" data-ev="${e.id}"><span class="evh"><span class="pill ${KCLS[e.kind]}">${e.kind}</span><b>${esc(e.asset_label || e.reg)}</b><span class="muted">${esc(fmtDate(e.event_date))}</span></span>
          <span class="evt">${esc(e.title)}</span>${e.details ? `<span class="muted evd">${esc(e.details)}</span>` : ''}
          <span class="badges">${chip(e.status + (e.status === 'Done' ? '' : ' · ' + evDays(e) + ' d'), evStatusCls(e))}${e.severity ? chip(e.severity, e.severity === 'Minor' ? 'mute' : 'bad') : ''}${e.injuries ? chip('Injuries', 'bad') : ''}${e.authority ? chip('Authorities', 'warn') : ''}${+e.cost ? chip(money(e.cost), 'mute') : ''}${ns ? chip('Next ' + fmtDate(e.next_due_date) + ' · ' + ns.txt, ns.cls) : ''}</span></button>`;
      }).join('') : `<div class="empty">${evs().length ? 'No entries match.' : 'Nothing logged yet. Tap + Incident, + Service, + Repair or + Recovery.'}</div>`}</div>`;
    const qi = $('#evq'); qi.oninput = () => { lui.q = qi.value; const pos = qi.selectionStart; renderLog(); const n = $('#evq'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-evk]', el).forEach(b => b.onclick = () => { lui.kind = b.dataset.evk; renderLog(); });
    $$('[data-evs]', el).forEach(b => b.onclick = () => { lui.st = b.dataset.evs; renderLog(); });
    $$('[data-evnew]', el).forEach(b => b.onclick = () => evModal(null, b.dataset.evnew));
    $$('[data-ev]', el).forEach(b => b.onclick = () => evModal(evs().find(x => x.id === +b.dataset.ev)));
    $('#evRef').onclick = () => loadAll();
  }
  function evModal(e, kind0) {
    const ex = !!e, isNew = !ex, rw = canLog(), lockKind = !rw;
    const ro = ex && !rw, canSave = !ro && (rw || (isNew && role() === 'dispatcher'));
    const f = e || { kind: kind0 || 'Incident', asset_id: '', event_date: todayISO(), title: '', details: '', status: 'Open', severity: '', injuries: false, authority: false, location: '', driver: '', supplier: '', odometer: '', cost: '', action: '', next_due_date: '', next_due_km: '' };
    const assets = AR.assets().slice().sort((a, b) => AR.assetLabel(a).localeCompare(AR.assetLabel(b), undefined, { numeric: true }));
    const lab = a => AR.assetLabel(a) + (a.plate ? ' · ' + a.plate : '');
    const sel = (id, opts, cur) => `<select id="${id}" ${ro || (lockKind && id === 'ek') ? 'disabled' : ''}>${opts.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    const inp = (id, type, v, extra) => `<input id="${id}" type="${type}" ${extra || ''} value="${esc(v ?? '')}" ${ro ? 'disabled' : ''}>`;
    openModal(`<h3>${ex ? 'Log entry' : 'New log entry'}</h3>
      <div class="grid tf">
        <label>Type${sel('ek', KINDS, f.kind)}</label>
        <label>Date${inp('ed', 'date', f.event_date)}</label>
        <label class="w2">Asset<select id="ea" ${ro ? 'disabled' : ''}><option value="">Select asset...</option>${assets.map(a => `<option value="${esc(a.id)}" ${a.id === f.asset_id ? 'selected' : ''}>${esc(lab(a))}</option>`).join('')}</select></label>
        <label class="wall">What happened or what was done${inp('et', 'text', f.title, 'placeholder="e.g. Rear tyre burst on Kasenga road"')}</label>
        <label>Status${sel('es', ['Open', 'In progress', 'Done'], f.status)}</label>
        <label data-for="Incident">Severity${sel('esv', ['', 'Minor', 'Major', 'Critical'], f.severity)}</label>
        <label data-for="Incident Recovery">Location${inp('el', 'text', f.location)}</label>
        <label data-for="Incident">Driver${inp('edr', 'text', f.driver)}</label>
        <label data-for="Service Repair Recovery">Supplier, mechanic or recovered by${inp('esu', 'text', f.supplier)}</label>
        <label data-for="Service Repair">Odometer or hours${inp('eo', 'number', f.odometer, 'step="any" inputmode="decimal"')}</label>
        <label>Cost${inp('ec', 'number', f.cost, 'step="any" inputmode="decimal"')}</label>
        <label data-for="Service">Next service date${inp('en', 'date', f.next_due_date)}</label>
        <label data-for="Service">Next service at (km or hours)${inp('enk', 'number', f.next_due_km, 'step="any" inputmode="decimal"')}</label>
        <label class="check" data-for="Incident"><input id="ei" type="checkbox" ${f.injuries ? 'checked' : ''} ${ro ? 'disabled' : ''}> Injuries</label>
        <label class="check" data-for="Incident"><input id="eau" type="checkbox" ${f.authority ? 'checked' : ''} ${ro ? 'disabled' : ''}> Police or authorities involved</label>
        <label class="wall">Details<textarea id="edt" rows="2" ${ro ? 'disabled' : ''}>${esc(f.details)}</textarea></label>
        <label class="wall" data-for="Incident Repair">Cause and corrective or preventive action<textarea id="eac" rows="2" ${ro ? 'disabled' : ''}>${esc(f.action)}</textarea></label>
      </div>
      <div class="row">${canSave ? '<button class="btn primary" id="evok">Save</button>' : ''}${ex && rw && f.status !== 'Done' ? '<button class="btn" id="evdone">Mark done</button>' : ''}${ex && rw ? '<button class="btn danger" id="evdel">Delete</button>' : ''}<button class="btn" id="evno">${ro ? 'Close' : 'Cancel'}</button></div>`);
    const applyKind = () => { const k = $('#ek').value; $$('[data-for]', modal()).forEach(x => { x.hidden = !x.dataset.for.split(' ').includes(k); }); };
    $('#ek').onchange = applyKind; applyKind();
    $('#evno').onclick = closeModal;
    const save = done => {
      const a = assets.find(x => x.id === $('#ea').value), title = $('#et').value.trim(), kind = $('#ek').value;
      if (!a) return toast('Choose the asset'); if (!title) return toast('Describe what happened or was done'); if (!$('#ed').value) return toast('Enter the date');
      let status = done ? 'Done' : $('#es').value;
      const num = id => { const v = $('#' + id).value; return v === '' ? null : +v; };
      const payload = { kind, asset_id: a.id, reg: a.plate || a.gcfNo || a.internalNo || '', asset_label: lab(a), event_date: $('#ed').value, title, details: $('#edt').value.trim(), status,
        severity: kind === 'Incident' ? $('#esv').value : '', injuries: kind === 'Incident' && $('#ei').checked, authority: kind === 'Incident' && $('#eau').checked,
        location: ['Incident', 'Recovery'].includes(kind) ? $('#el').value.trim() : '', driver: kind === 'Incident' ? $('#edr').value.trim() : '', supplier: kind === 'Incident' ? '' : $('#esu').value.trim(),
        odometer: ['Service', 'Repair'].includes(kind) ? num('eo') : null, cost: Math.max(0, num('ec') || 0), action: ['Incident', 'Repair'].includes(kind) ? $('#eac').value.trim() : '',
        closed_date: status === 'Done' ? ((e && e.closed_date) || todayISO()) : null, next_due_date: kind === 'Service' ? ($('#en').value || null) : null, next_due_km: kind === 'Service' ? num('enk') : null };
      act(async () => { if (ex) await api('PATCH', 'asset_events?id=eq.' + e.id, payload); else await api('POST', 'asset_events', payload); closeModal(); await loadAll(true); }, 'Saved');
    };
    if ($('#evok')) $('#evok').onclick = () => save(false);
    if ($('#evdone')) $('#evdone').onclick = () => save(true);
    if ($('#evdel')) $('#evdel').onclick = () => { if (!confirm('Delete this log entry? This cannot be undone.')) return; act(async () => { await api('DELETE', 'asset_events?id=eq.' + e.id); closeModal(); await loadAll(true); }, 'Deleted'); };
  }
  function perAsset() {
    const m = new Map();
    evs().forEach(e => { const r = m.get(e.asset_id) || { label: e.asset_label || e.reg, inc: 0, svc: 0, rep: 0, rec: 0, open: 0, cost: 0, down: 0, last: '', next: null }; if (e.kind === 'Incident') r.inc++; else if (e.kind === 'Service') { r.svc++; if (!r.last || e.event_date > r.last) r.last = e.event_date; } else if (e.kind === 'Repair') r.rep++; else r.rec++; if (e.status !== 'Done') r.open++; r.cost += +e.cost || 0; if (['Repair', 'Recovery'].includes(e.kind)) r.down += evDays(e); m.set(e.asset_id, r); });
    AR.assets().forEach(a => { const r = m.get(a.id); if (r) { const n = assetNext(a); r.next = n ? n.next_due_date : null; } });
    return [...m.values()].sort((a, b) => b.open - a.open || b.cost - a.cost);
  }
  function logReportHTML() {
    const E = evs(), s = logStats();
    if (!E.length) return '<h4>Incidents, servicing and repairs</h4><p class="muted">No entries logged yet.</p>';
    const pa = perAsset();
    return `<h4>Incidents, servicing and repairs</h4>
      <div class="sumgrid"><div><b>${s.open}</b><span>Open items</span></div><div><b>${s.inc}</b><span>Incidents, 30 days</span></div><div><b>${E.filter(e => e.kind === 'Service').length}</b><span>Services logged</span></div><div><b>${money(s.cost)}</b><span>Cost, 30 days</span></div><div><b>${s.down}</b><span>Repair downtime days</span></div></div>
      <h5>Per asset</h5><table><thead><tr><th>Asset</th><th>Incidents</th><th>Services</th><th>Repairs</th><th>Open</th><th>Cost</th><th>Downtime d</th><th>Last service</th><th>Next service</th></tr></thead><tbody>
      ${pa.map(r => `<tr><td>${esc(r.label)}</td><td>${r.inc}</td><td>${r.svc}</td><td>${r.rep + r.rec}</td><td>${r.open ? `<b class="t-bad">${r.open}</b>` : 0}</td><td>${money(r.cost)}</td><td>${r.down}</td><td>${r.last ? esc(fmtDate(r.last)) : ''}</td><td>${r.next ? esc(fmtDate(r.next)) : ''}</td></tr>`).join('')}</tbody></table>
      <h5>Entries</h5><table><thead><tr><th>Date</th><th>Type</th><th>Asset</th><th>Entry</th><th>Status</th><th>Severity</th><th>Supplier</th><th>Cost</th><th>Days</th></tr></thead><tbody>
      ${E.slice(0, 300).map(e => `<tr><td>${esc(fmtDate(e.event_date))}</td><td>${e.kind}</td><td>${esc(e.asset_label || e.reg)}</td><td>${esc(e.title)}${e.action ? `<br><span class="muted">Action: ${esc(e.action)}</span>` : ''}</td><td><span class="t-${evStatusCls(e)}">${e.status}</span></td><td>${esc(e.severity)}</td><td>${esc(e.supplier)}</td><td>${+e.cost ? money(e.cost) : ''}</td><td>${evDays(e)}</td></tr>`).join('')}</tbody></table>`;
  }
  function logText() {
    const E = evs(), s = logStats(), op = E.filter(e => e.status !== 'Done');
    const L = ['', `*Incidents, servicing and repairs:* Open ${s.open} | Incidents 30 d ${s.inc} | Cost 30 d ${money(s.cost)} | Repair downtime ${s.down} d`];
    op.slice(0, 20).forEach(e => L.push(`- ${e.asset_label || e.reg}: ${e.kind} - ${e.title} (${e.status}, ${evDays(e)} d)`));
    return L.join('\n');
  }
  function logSheets(wb) {
    const E = evs(), put = (name, rows, w) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'Nothing logged yet' }]); ws['!cols'] = w.map(x => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, name); };
    put('Maintenance log', E.map(e => ({ 'Date': fmtDate(e.event_date), 'Type': e.kind, 'Asset': e.asset_label || e.reg, 'Plate': e.reg, 'Entry': e.title, 'Details': e.details, 'Status': e.status, 'Severity': e.severity, 'Injuries': e.injuries ? 'Yes' : 'No', 'Authorities involved': e.authority ? 'Yes' : 'No', 'Location': e.location, 'Driver': e.driver, 'Supplier': e.supplier, 'Odometer': e.odometer ?? '', 'Cost': +e.cost || 0, 'Days open or downtime': evDays(e), 'Closed': e.closed_date ? fmtDate(e.closed_date) : '', 'Corrective action': e.action, 'Next service date': e.next_due_date ? fmtDate(e.next_due_date) : '', 'Next service km': e.next_due_km ?? '' })), [12, 10, 26, 14, 36, 36, 12, 10, 9, 12, 18, 16, 18, 10, 11, 12, 12, 36, 14, 12]);
    put('Asset history', perAsset().map(r => ({ 'Asset': r.label, 'Incidents': r.inc, 'Services': r.svc, 'Repairs': r.rep, 'Recoveries': r.rec, 'Open items': r.open, 'Total cost': r.cost, 'Downtime days': r.down, 'Last service': r.last ? fmtDate(r.last) : '', 'Next service': r.next ? fmtDate(r.next) : '' })), [28, 10, 10, 10, 11, 11, 12, 13, 13, 13]);
  }

  /* ---------- DRIVER COMPLIANCE ---------- */
  function driverRows() {
    return D.drivers.map(d => {
      const items = [['Driving licence', d.licence_expiry], ['Medical fitness', d.medical_expiry]].map(([w, date]) => Object.assign({ what: w, date }, timerCls(date)));
      D.training.filter(t => t.driver_id === d.id).forEach(t => items.push(Object.assign({ what: 'Training: ' + t.title, date: t.next_due_date }, timerCls(t.next_due_date))));
      const bad = items.filter(i => i.k === 'expired'), none = items.filter(i => i.k === 'none'), soon = items.filter(i => i.k === 'soon');
      const status = bad.length ? 'Non-compliant' : none.length ? 'Unverified' : soon.length ? 'Due soon' : 'Compliant';
      const why = [...bad.map(i => `${i.what} expired ${fmtDate(i.date)}`), ...none.map(i => `${i.what} no date`), ...soon.map(i => `${i.what} due ${fmtDate(i.date)}`)];
      return { d, items, status, why, cls: status === 'Compliant' ? 'ok' : status === 'Due soon' ? 'warn' : 'bad' };
    }).sort((a, b) => ['Non-compliant', 'Unverified', 'Due soon', 'Compliant'].indexOf(a.status) - ['Non-compliant', 'Unverified', 'Due soon', 'Compliant'].indexOf(b.status) || a.d.name.localeCompare(b.d.name));
  }
  function driversHTML() {
    const R = driverRows(), n = k => R.filter(r => r.status === k).length;
    if (!R.length) return '<h4>Driver compliance</h4><p class="muted">No drivers entered yet. In Timers, tap Add drivers (list).</p>';
    return `<h4>Driver compliance</h4>
      <div class="sumgrid"><div><b>${R.length}</b><span>Drivers</span></div><div><b>${n('Compliant')}</b><span>Compliant</span></div><div><b>${n('Due soon')}</b><span>Due within 30 days</span></div><div><b>${n('Non-compliant')}</b><span>Non-compliant</span></div><div><b>${n('Unverified')}</b><span>Dates missing</span></div></div>
      <table><thead><tr><th>Driver</th><th>Phone</th><th>Licence no / class</th><th>Licence expiry</th><th>Medical expiry</th><th>Status</th><th>Reasons</th></tr></thead><tbody>
      ${R.map(({ d, status, why, cls }) => `<tr><td>${esc(d.name)}</td><td>${esc(d.phone || '')}</td><td>${esc([d.licence_no, d.licence_class].filter(Boolean).join(' / '))}</td><td>${d.licence_expiry ? esc(fmtDate(d.licence_expiry)) : ''}</td><td>${d.medical_expiry ? esc(fmtDate(d.medical_expiry)) : ''}</td><td><b class="t-${cls}">${status}</b></td><td>${esc(why.join('; '))}</td></tr>`).join('')}</tbody></table>`;
  }
  function driversText() {
    const R = driverRows(), bad = R.filter(r => r.status !== 'Compliant');
    const L = ['', `*Driver compliance:* ${R.length} drivers | Compliant ${R.length - bad.length} | Attention ${bad.length}`];
    bad.forEach(r => L.push(`- ${r.d.name}${r.d.phone ? ' ' + r.d.phone : ''}: ${r.status} - ${r.why.join('; ')}`));
    return L.join('\n');
  }
  function driversSheets(wb) {
    const R = driverRows(), ws = XLSX.utils.json_to_sheet(R.length ? R.map(({ d, status, why }) => ({ 'Driver': d.name, 'Phone': d.phone || '', 'Licence no': d.licence_no || '', 'Licence class': d.licence_class || '', 'Licence expiry': d.licence_expiry ? fmtDate(d.licence_expiry) : '', 'Medical expiry': d.medical_expiry ? fmtDate(d.medical_expiry) : '', 'Status': status, 'Reasons': why.join('; ') })) : [{ Note: 'No drivers entered' }]);
    ws['!cols'] = [22, 14, 14, 10, 14, 14, 15, 60].map(x => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, 'Driver compliance');
  }
  function bulkDrivers() {
    openModal(`<h3>Add drivers (list)</h3><p class="muted">One driver per line: name, phone, licence expiry, medical expiry. Dates as 2027-03-31 or 31/03/2027. Only the name is required.</p>
      <textarea id="bdl" rows="9" placeholder="Jean Kabila, 0970000000, 31/03/2027, 15/06/2027"></textarea>
      <div class="row"><button class="btn primary" id="bdok">Add drivers</button><button class="btn" id="bdno">Cancel</button></div>`);
    $('#bdno').onclick = closeModal;
    const dt = x => { x = String(x || '').trim(); if (!x) return ''; let m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) return x; m = x.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
    $('#bdok').onclick = () => {
      const lines = $('#bdl').value.split('\n').map(l => l.trim()).filter(Boolean); if (!lines.length) return toast('Paste at least one driver');
      act(async () => {
        let n = 0, skip = 0; const have = new Set(D.drivers.map(d => d.name.toLowerCase()));
        for (const l of lines) { const [name, phone, lic, med] = l.split(',').map(x => x.trim()); if (!name || have.has(name.toLowerCase())) { skip++; continue; } have.add(name.toLowerCase()); await rpc('save_driver', { p: { id: null, name, phone: phone || '', licence_expiry: dt(lic), medical_expiry: dt(med) } }); n++; }
        closeModal(); await loadAll(true); toast(`${n} driver${n === 1 ? '' : 's'} added${skip ? `, ${skip} skipped (blank or already there)` : ''}`);
      });
    };
  }
  AR.bulkDrivers = bulkDrivers;

  const vehOfAsset = a => D.vehicles.find(v => [a.plate, a.gcfNo, a.internalNo].some(x => normReg(x) && normReg(x) === normReg(v.reg)));
  AR.docDate = (a, type) => {
    const v = vehOfAsset(a);
    if (type === 'Controle Technique') return (v ? bestCt(v) : '') && (!a.ctExpiry || (v && bestCt(v) > a.ctExpiry)) ? bestCt(v) : (a.ctExpiry || '');
    if (!v) return '';
    return vdocExpiry(v.id, type) || (type === 'Insurance' ? v.insurance_expiry || '' : '');
  };
  AR.openTimers = a => {
    const v = vehOfAsset(a);
    if (!v) return toast('This asset is not in the fleet yet. In Timers, tap Add vehicles from register.');
    tQuery = ''; tFilter = 'All'; tOpen.add('v' + v.id); AR.go('timers');
  };
  const splice = (out, add) => { if (!add) return out; const i = out.lastIndexOf('<div class="foot">'); return i < 0 ? out + add : out.slice(0, i) + add + out.slice(i); };
  AR.extra = {
    html: sc => { sc = sc || new Set(); return splice(extraHTML(sc), (sc.has('drivers') ? driversHTML() : '') + (sc.has('log') ? logReportHTML() : '')); },
    text: sc => { sc = sc || new Set(); return extraText(sc) + (sc.has('drivers') ? '\n' + driversText() : '') + (sc.has('log') ? '\n' + logText() : ''); },
    sheets: (wb, sc) => { extraSheets(wb, sc); sc = sc || new Set(); if (sc.has('drivers')) driversSheets(wb); if (sc.has('log')) logSheets(wb); }
  };

  /* ---------- wiring ---------- */
  AR.onView = view => {
    if (view === 'trips' || view === 'timers' || view === 'docs' || view === 'log') { if (view !== 'docs') { if (view === 'log' && typeof renderLog === 'function') renderLog(); else paint(); } if (AR.auth() && (!D.at || Date.now() - Date.parse(D.at) > 60000) && navigator.onLine) loadAll(true); }
  };
  AR.onAuth = () => { if (AR.auth()) loadAll(true); else { D = Object.assign({}, EMPTY); try { localStorage.removeItem(CK); } catch (e) { /* ignore */ } openId = null; editing = null; paint(); } };
  window.addEventListener('online', () => { if (AR.auth() && ($('#view-trips').hidden === false || $('#view-timers').hidden === false)) loadAll(true); });
})();
