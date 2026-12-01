/* Fleet operations: trips, pre-dispatch checks, document checks, timers.
   Talks to the Supabase "fleet" schema. Needs an office account (Data tab, Cloud sync). */
(function () {
  'use strict';
  const AR = window.AR;
  const { esc, fmtDate, todayISO, daysTo, toast, download } = AR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CK = 'fleetOps.v1';
  const EMPTY = { vehicles: [], drivers: [], dispatches: [], lines: [], coup: [], checks: [], dchecks: [], hand: [], training: [], docs: [], at: null };
  let D = Object.assign({}, EMPTY);
  try { D = Object.assign({}, EMPTY, JSON.parse(localStorage.getItem(CK)) || {}); } catch (e) { /* ignore */ }
  const ensured = new Set();
  let err = '', loading = false, openId = null, editing = null, week = mondayOf(todayISO()), tFilter = 'All';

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
        get('vehicles?select=id,reg,model,vehicle_type,capacity_t,licence_expiry,insurance_expiry,cof_expiry,status,home_depot&order=reg'),
        get('drivers?select=*&order=name'),
        get('dispatches?select=*&order=date.desc&limit=400'),
        get('driver_training?select=*&order=next_due_date'),
        get('documents?select=id,title,doc_type,entity_type,entity_id,filename,expiry_date,notes&expiry_date=not.is.null&order=expiry_date')]);
      const open = dispatches.filter(d => d.status !== 'Completed').map(d => d.id);
      const all = dispatches.map(d => d.id);
      const inO = open.length ? 'in.(' + open.join(',') + ')' : null, inA = all.length ? 'in.(' + all.join(',') + ')' : null;
      const none = Promise.resolve([]);
      const [lines, coup, checks, dchecks, hand] = await Promise.all([
        inA ? get('dispatch_lines?select=*&order=line_no&dispatch_id=' + inA) : none,
        inA ? get('dispatch_couplings?select=*&order=position&dispatch_id=' + inA) : none,
        inO ? get('dispatch_checks?select=*&dispatch_id=' + inO) : none,
        inO ? get('dispatch_doc_checks?select=*&dispatch_id=' + inO) : none,
        inO ? get('dispatch_handover?select=dispatch_id,acknowledged,acknowledged_at&dispatch_id=' + inO) : none]);
      D = { vehicles, drivers, dispatches, lines, coup, checks, dchecks, hand, training, docs, at: new Date().toISOString() };
      try { localStorage.setItem(CK, JSON.stringify(D)); } catch (e) { /* quota */ }
    } catch (e) { err = e.message || String(e); if (!quiet) toast(err.slice(0, 120)); }
    loading = false; paint(); AR.refreshReport();
  }

  /* ---------- lookups ---------- */
  const veh = id => D.vehicles.find(v => v.id === id);
  const drv = id => D.drivers.find(d => d.id === id);
  const vlabel = v => v ? (v.reg + (v.model ? ' ' + v.model : '')) : '?';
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
  function paint() { captureForm(); if (!$('#view-trips').hidden) renderTrips(); if (!$('#view-timers').hidden) renderTimers(); }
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
      <div class="row"><button class="btn primary" id="planBtn">Plan trip</button><button class="btn" id="refBtn">${loading ? 'Loading...' : 'Refresh'}</button><button class="btn" id="impBtn">Add vehicles from register</button></div>
      ${noFleet ? '<div class="fc"><b>No vehicles in the fleet yet.</b><p class="muted">Use "Add vehicles from register" to bring your trucks and trailers across, then plan a trip.</p></div>' : ''}
      ${DAYN.map((n, i) => {
        const day = addDays(week, i), list = wk.filter(d => d.date === day);
        return `<div class="day ${day === todayISO() ? 'today' : ''}"><div class="day-h"><b>${n}</b> <span class="muted">${fmtDate(day)}</span></div>${list.length ? list.map(tripCard).join('') : '<div class="muted day-empty">No dispatches planned</div>'}</div>`;
      }).join('')}`;
    $('#wPrev').onclick = () => { week = addDays(week, -7); renderTrips(); AR.refreshReport(); };
    $('#wNext').onclick = () => { week = addDays(week, 7); renderTrips(); AR.refreshReport(); };
    if ($('#wNow')) $('#wNow').onclick = () => { week = mondayOf(todayISO()); renderTrips(); AR.refreshReport(); };
    $('#planBtn').onclick = () => { editing = { new: true }; renderTrips(); window.scrollTo(0, 0); };
    $('#refBtn').onclick = () => loadAll(false);
    $('#impBtn').onclick = importFromRegister;
    if ($('#retry')) $('#retry').onclick = () => loadAll(false);
    $$('[data-trip]', el).forEach(b => b.onclick = () => { openId = +b.dataset.trip; renderTrips(); window.scrollTo(0, 0); });
  }
  function tripCard(d) {
    const v = veh(d.vehicle_id), dr = drv(d.driver_id), tr = trailersOf(d.id), ls = linesOf(d.id);
    const load = ls.length ? ls.map(l => `${l.quantity ? l.quantity + ' ' + l.unit + ' ' : ''}${l.product}`).join(', ') : (d.product_line || '');
    const done = d.status === 'Completed', transit = d.status === 'In transit';
    return `<button class="trip" data-trip="${d.id}">
      <div class="trip-h"><b>${esc(d.ref)}</b>${chip(d.status, done ? 'mute' : transit ? 'ok' : 'warn')}${transit && d.started_at ? `<span class="muted">left ${esc(d.started_at.slice(11, 16))}</span>` : ''}</div>
      <div>${esc(d.origin || '?')} &rarr; <b>${esc(d.destination || '?')}</b>${d.customer ? ' · ' + esc(d.customer) : ''}</div>
      <div class="muted">${esc(v ? v.reg : '?')}${tr.length ? ' + ' + tr.map(t => esc(t.reg)).join(' + ') : ''} · ${esc(dr ? dr.name : 'No driver')}</div>
      <div class="muted">${esc(load)}${d.tonnage ? ' · ' + d.tonnage + ' t' : ''}</div>
      ${done ? '' : `<div class="chips-row">${readyChips(d)}</div>`}</button>`;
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
      <div class="fc">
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
      ${planned ? `<div class="fc ready ${r.ready ? 'go' : ''}">
        <h4>Ready to dispatch?</h4>
        <ol class="steps"><li class="${r.vOk === 21 && !r.vFail ? 'done' : ''}">Vehicle prechecks ${r.vOk}/21</li><li class="${r.dTot && r.dOk === r.dTot ? 'done' : ''}">Document checks ${r.dTot ? r.dOk + '/' + r.dTot : 'not started'}</li><li class="${r.signed ? 'done' : ''}">Driver countersign</li></ol>
        ${r.ready ? '' : `<div class="muted">Still needed: ${esc(r.missing.join(', '))}</div>`}
        <label>Dispatch time<input type="datetime-local" id="tAt" value="${nowLocal()}"></label>
        <button class="btn primary" id="startBtn" ${r.ready ? '' : 'disabled'}>Start trip</button>
      </div>` : ''}
      <div class="fc"><h4>1. Vehicle prechecks (pass or fail)</h4>${checksHTML(d, ch, planned)}</div>
      <div class="fc"><h4>2. Document checks (horse, trailers, driver)</h4>${dc.length ? docChecksHTML(d, dc, planned) : (planned ? '<button class="btn primary" id="docStart">Start document checks</button>' : '<div class="muted">No document checks recorded.</div>')}</div>
      ${planned ? `<div class="fc"><h4>3. Driver countersign</h4><label class="chk"><input type="checkbox" id="sign" ${r.signed ? 'checked' : ''}> ${esc(dr ? dr.name : 'Driver')} confirms the vehicle was checked, documents are valid and the load was briefed.</label></div>` : ''}
      <div class="row">${planned ? '<button class="btn" id="editTrip">Edit trip</button>' : ''}<button class="btn danger" id="delTrip">Delete trip</button></div>`;
    $('#back').onclick = () => { openId = null; renderTrips(); };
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
        <div class="grid">
          <label>Trip ref<input data-t="ref" value="${esc(f.ref)}"></label>
          <label>Dispatch date<input type="date" data-t="date" value="${esc(f.date)}"></label>
          <label class="span2">Horse (truck)<select data-t="vehicle_id">${opt(horses(), f.vehicle_id, vlabel)}</select></label>
          ${[0, 1, 2].map(i => `<label class="span2">Trailer ${i + 1}${i ? ' (optional)' : ''}<select data-tr="${i}">${opt(trailers(), tr[i], vlabel)}</select></label>`).join('')}
          <label class="span2">Driver<select data-t="driver_id">${opt(D.drivers, f.driver_id, d => d.name)}</select></label>
          <label>Customer<input data-t="customer" value="${esc(f.customer || '')}"></label>
          <label>Distance (km)<input type="number" step="any" inputmode="decimal" data-t="distance_km" value="${esc(f.distance_km || '')}"></label>
          <label>From<input data-t="origin" value="${esc(f.origin || '')}"></label>
          <label>To<input data-t="destination" value="${esc(f.destination || '')}"></label>
          <label class="span2">Notes<textarea rows="2" data-t="notes">${esc(f.notes || '')}</textarea></label>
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
            try { await rpc('set_doc_check', { p_id: r.id, p_status: 'Pass', p_expiry: r.expiry_date || '', p_note: '', p_at: stamp() }); } catch (e) { bad++; }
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
    return `<div class="plgrp"><b>${esc(label)}</b> ${esc(vlabel(v))}${chipFor('Insurance', v.insurance_expiry)}${chipFor('Control technique (CT)', v.cof_expiry)}${chipFor('Road licence / tax', v.licence_expiry)}<div class="plrow"><span>Registration (carte grise)</span><span class="muted">check the paper copy</span></div></div>`;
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
          try { await rpc('save_vehicle', { p: { reg: regOf(a), model: a.description || '', vehicle_type: TYPE[a.cat] || 'Heavy duty', cof_expiry: a.ctExpiry || '', home_depot: a.site || '', odometer: parseFloat(a.odo) || 0 } }); n++; } catch (e) { bad.push(regOf(a) + ': ' + e.message); }
        }
        closeModal(); await loadAll(true);
        toast(bad.length ? `${n} added, ${bad.length} failed: ${bad[0]}`.slice(0, 140) : `${n} vehicles added to the fleet`);
      });
    };
  }

  /* ---------- TIMERS view ---------- */
  function timerItems() {
    const T = [];
    D.vehicles.forEach(v => [['licence_expiry', 'Licence / road tax'], ['insurance_expiry', 'Insurance'], ['cof_expiry', 'Control technique (CT)']].forEach(([f, lab]) => T.push({ g: isTrailer(v) ? 'Trailer' : 'Vehicle', who: vlabel(v), what: lab, date: v[f], kind: 'veh', id: v.id, f })));
    D.drivers.forEach(d => [['licence_expiry', 'Driving licence'], ['medical_expiry', 'Medical fitness']].forEach(([f, lab]) => T.push({ g: 'Driver', who: d.name, what: lab, date: d[f], kind: 'drv', id: d.id, f })));
    D.training.forEach(t => { const d = drv(t.driver_id); T.push({ g: 'Training', who: d ? d.name : '?', what: t.title + (t.interval_days ? ` (every ${t.interval_days} d)` : ''), date: t.next_due_date, kind: 'trn', id: t.id, t }); });
    D.docs.forEach(x => { const who = x.entity_type === 'vehicle' ? vlabel(veh(x.entity_id)) : x.entity_type === 'driver' ? (drv(x.entity_id) || {}).name : x.entity_type; T.push({ g: 'Document', who: who || '', what: x.title || x.doc_type, date: x.expiry_date, kind: 'doc', id: x.id }); });
    return T.map(t => Object.assign(t, timerCls(t.date))).sort((a, b) => (a.d === null) - (b.d === null) || a.d - b.d);
  }
  function renderTimers() {
    const el = $('#view-timers'), all = timerItems();
    const f = tFilter, shown = all.filter(t => f === 'All' || (f === 'Due' ? ['expired', 'soon'].includes(t.k) : f === 'Not set' ? t.k === 'none' : t.g === f || (f === 'Vehicle' && t.g === 'Trailer')));
    const cnt = k => all.filter(t => t.k === k).length;
    el.innerHTML = `
      <div class="sheet-head"><h2>Timers</h2><button class="btn" id="tRef">${loading ? 'Loading...' : 'Refresh'}</button></div>
      ${gate()}
      <div class="sumgrid tm"><div><b class="t-bad">${cnt('expired')}</b><span>Expired</span></div><div><b class="t-warn">${cnt('soon')}</b><span>Within 30 days</span></div><div><b class="t-ok">${cnt('ok')}</b><span>Valid</span></div><div><b>${cnt('none')}</b><span>No date</span></div></div>
      <div class="chips">${['All', 'Due', 'Vehicle', 'Driver', 'Training', 'Document', 'Not set'].map(c => `<button class="chip ${f === c ? 'on' : ''}" data-f="${c}">${c === 'Due' ? 'Due or expired' : c}</button>`).join('')}</div>
      <div class="row"><button class="btn" id="addTrn">Add training</button><button class="btn" id="addDoc">Add document timer</button><button class="btn" id="addD">Add driver</button></div>
      ${shown.map((t, i) => `<div class="timer ${t.cls}"><div><b>${esc(t.what)}</b><div class="muted">${esc(t.g)} · ${esc(t.who)}</div>${t.date ? `<div class="muted">${fmtDate(t.date)}</div>` : ''}</div><div class="tright"><span class="pill ${t.cls}">${esc(t.txt)}</span><button class="link" data-e="${all.indexOf(t)}">${t.kind === 'trn' ? 'Update' : 'Set date'}</button></div></div>`).join('') || '<div class="muted">Nothing to show.</div>'}`;
    $('#tRef').onclick = () => loadAll(false);
    if ($('#retry')) $('#retry').onclick = () => loadAll(false);
    $$('[data-f]', el).forEach(b => b.onclick = () => { tFilter = b.dataset.f; renderTimers(); });
    $('#addD').onclick = () => driverModal(null, renderTimers);
    $('#addTrn').onclick = addTraining; $('#addDoc').onclick = addDocTimer;
    $$('[data-e]', el).forEach(b => b.onclick = () => editTimer(all[+b.dataset.e]));
  }
  function editTimer(t) {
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

  /* ---------- report extras ---------- */
  function weekTrips() { const end = addDays(week, 6); return D.dispatches.filter(d => d.date >= week && d.date <= end).sort((a, b) => a.date.localeCompare(b.date) || (a.started_at || '').localeCompare(b.started_at || '')); }
  const tripRow = d => { const v = veh(d.vehicle_id), dr = drv(d.driver_id), tr = trailersOf(d.id), r = readiness(d); return { d, v, dr, tr, r, load: linesOf(d.id).map(l => `${l.quantity ? l.quantity + ' ' + (l.unit || '') + ' ' : ''}${l.product}`).join(', ') || d.product_line || '' }; };
  const ready = x => x.d.status === 'Completed' ? 'Completed' : x.d.status === 'In transit' ? 'Dispatched' : x.r.ready ? 'Ready' : 'NOT READY';
  function hasData() { return !!D.at; }
  function extraHTML() {
    if (!hasData()) return '';
    const end = addDays(week, 6), rows = weekTrips().map(tripRow), T = timerItems(), due = T.filter(t => ['expired', 'soon'].includes(t.k));
    const fails = [];
    D.checks.filter(c => c.status === 'Fail').forEach(c => { const d = D.dispatches.find(x => x.id === c.dispatch_id); if (d) fails.push([d.ref, 'Vehicle', c.item, c.notes]); });
    D.dchecks.filter(c => c.status === 'Fail').forEach(c => { const d = D.dispatches.find(x => x.id === c.dispatch_id); if (d) fails.push([d.ref, c.subject_type + ' ' + c.subject_label, c.item, c.notes]); });
    const cls = t => t === 'expired' ? 'bad' : t === 'soon' ? 'warn' : t === 'ok' ? 'ok' : 'mute';
    return `
      <h4>Weekly dispatch schedule: ${esc(fmtDate(week))} to ${esc(fmtDate(end))}</h4>
      ${rows.length ? `<table><thead><tr><th>Day</th><th>Ref</th><th>Horse + trailers</th><th>Driver</th><th>Route</th><th>Load</th><th>Status</th></tr></thead><tbody>${rows.map(x => `<tr><td>${DAYN[(new Date(x.d.date + 'T00:00:00').getDay() + 6) % 7].slice(0, 3)} ${esc(fmtDate(x.d.date))}</td><td>${esc(x.d.ref)}</td><td>${esc(x.v ? x.v.reg : '?')}${x.tr.length ? ' + ' + esc(x.tr.map(t => t.reg).join(' + ')) : ''}</td><td>${esc(x.dr ? x.dr.name : '')}</td><td>${esc(x.d.origin)} &rarr; ${esc(x.d.destination)}</td><td>${esc(x.load)}</td><td>${esc(x.d.status === 'Planned' ? ready(x) : x.d.status + (x.d.started_at ? ' ' + x.d.started_at.slice(11, 16) : ''))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No dispatches planned this week.</p>'}
      <h4>Pre-dispatch checks (vehicle and documents)</h4>
      ${rows.filter(x => x.d.status !== 'Completed').length ? `<table><thead><tr><th>Ref</th><th>Vehicle checks</th><th>Document checks</th><th>Driver countersign</th><th>Result</th><th>Still needed</th></tr></thead><tbody>${rows.filter(x => x.d.status !== 'Completed').map(x => `<tr><td>${esc(x.d.ref)}</td><td>${x.r.vOk}/21${x.r.vFail ? ' (' + x.r.vFail + ' fail)' : ''}</td><td>${x.r.dTot ? x.r.dOk + '/' + x.r.dTot : 'Not started'}</td><td>${x.r.signed ? 'Yes' : 'No'}</td><td><span class="t-${x.d.status === 'In transit' || x.r.ready ? 'ok' : 'bad'}">${esc(ready(x))}</span></td><td>${esc(x.d.status === 'In transit' ? '' : x.r.missing.join(', '))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No open dispatches this week.</p>'}
      ${fails.length ? `<h4>Failed checks</h4><table><thead><tr><th>Trip</th><th>Subject</th><th>Item</th><th>Note</th></tr></thead><tbody>${fails.map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
      <h4>Timers: expired and due within 30 days</h4>
      ${due.length ? `<table><thead><tr><th>Type</th><th>Subject</th><th>Item</th><th>Expiry</th><th>Status</th></tr></thead><tbody>${due.map(t => `<tr><td>${esc(t.g)}</td><td>${esc(t.who)}</td><td>${esc(t.what)}</td><td>${esc(fmtDate(t.date))}</td><td><span class="t-${cls(t.k)}">${esc(t.txt)}</span></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nothing expired or due within 30 days.</p>'}
      <div class="foot">Fleet data as at ${esc(new Date(D.at).toLocaleString())}.</div>`;
  }
  function extraText() {
    if (!hasData()) return '';
    const L = ['', `*Weekly dispatch schedule ${fmtDate(week)} to ${fmtDate(addDays(week, 6))}*`];
    const rows = weekTrips().map(tripRow);
    if (!rows.length) L.push('No dispatches planned.');
    rows.forEach(x => L.push(`${fmtDate(x.d.date)} ${x.d.ref}: ${x.v ? x.v.reg : '?'}${x.tr.length ? '+' + x.tr.map(t => t.reg).join('+') : ''}, ${x.dr ? x.dr.name : '?'}, ${x.d.origin} to ${x.d.destination}, ${x.load}. ${x.d.status === 'Planned' ? ready(x) + (x.r.ready ? '' : ' (' + x.r.missing.join(', ') + ')') : x.d.status}`));
    const due = timerItems().filter(t => ['expired', 'soon'].includes(t.k));
    L.push('', '*Timers due*'); if (!due.length) L.push('None within 30 days.');
    due.forEach(t => L.push(`- ${t.g} ${t.who}: ${t.what}, ${fmtDate(t.date)} (${t.txt})`));
    return L.join('\n');
  }
  function extraSheets(wb) {
    if (!hasData() || !window.XLSX) return;
    const add = (name, rows, widths) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'Nothing recorded' }]); ws['!cols'] = (widths || Object.keys(rows[0] || { a: 1 }).map(() => 18)).map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    const rows = weekTrips().map(tripRow);
    add('Weekly schedule', rows.map(x => ({ 'Week': fmtDate(week) + ' to ' + fmtDate(addDays(week, 6)), 'Day': DAYN[(new Date(x.d.date + 'T00:00:00').getDay() + 6) % 7], 'Date': fmtDate(x.d.date), 'Trip ref': x.d.ref, 'Status': x.d.status, 'Dispatch time': x.d.started_at || '', 'Horse': x.v ? x.v.reg : '', 'Trailers': x.tr.map(t => t.reg).join(' + '), 'Driver': x.dr ? x.dr.name : '', 'From': x.d.origin, 'To': x.d.destination, 'Customer': x.d.customer, 'Load': x.load, 'Tonnes': x.d.tonnage, 'Distance km': x.d.distance_km })), [24, 12, 13, 16, 12, 18, 14, 22, 20, 16, 18, 18, 36, 9, 11]);
    add('Pre-dispatch checks', rows.map(x => ({ 'Trip ref': x.d.ref, 'Date': fmtDate(x.d.date), 'Horse': x.v ? x.v.reg : '', 'Trailers': x.tr.map(t => t.reg).join(' + '), 'Driver': x.dr ? x.dr.name : '', 'Vehicle checks passed': x.d.status === 'Completed' ? '' : x.r.vOk + '/21', 'Vehicle fails': x.r.vFail, 'Document checks passed': x.r.dTot ? x.r.dOk + '/' + x.r.dTot : (x.d.status === 'Completed' ? '' : 'Not started'), 'Driver countersigned': x.d.status === 'Completed' ? '' : x.r.signed ? 'Yes' : 'No', 'Result': ready(x), 'Still needed': x.d.status === 'Planned' ? x.r.missing.join(', ') : '' })), [16, 13, 14, 22, 20, 14, 10, 14, 12, 12, 44]);
    const items = [];
    const inWeek = new Set(weekTrips().map(d => d.id));
    D.checks.filter(c => inWeek.has(c.dispatch_id)).forEach(c => items.push({ 'Trip ref': (D.dispatches.find(d => d.id === c.dispatch_id) || {}).ref, 'Check type': 'Vehicle: ' + c.category, 'Subject': '', 'Item': c.item, 'Result': c.status, 'Expiry': '', 'Note': c.notes, 'Checked by': c.checked_by, 'Checked at': c.checked_at }));
    D.dchecks.filter(c => inWeek.has(c.dispatch_id)).forEach(c => items.push({ 'Trip ref': (D.dispatches.find(d => d.id === c.dispatch_id) || {}).ref, 'Check type': 'Document', 'Subject': c.subject_type + ' ' + c.subject_label, 'Item': c.item, 'Result': c.status, 'Expiry': c.expiry_date ? fmtDate(c.expiry_date) : '', 'Note': c.notes, 'Checked by': c.checked_by, 'Checked at': c.checked_at }));
    add('Check results', items, [16, 26, 28, 40, 12, 13, 30, 18, 18]);
    add('Timers', timerItems().map(t => ({ 'Type': t.g, 'Subject': t.who, 'Item': t.what, 'Expiry date': t.date ? fmtDate(t.date) : '', 'Days left': t.d === null ? '' : t.d, 'Status': t.k === 'expired' ? 'EXPIRED' : t.k === 'soon' ? 'Due within 30 days' : t.k === 'ok' ? 'Valid' : 'No date set' })), [12, 30, 36, 14, 10, 20]);
  }
  AR.extra = { html: extraHTML, text: extraText, sheets: extraSheets };

  /* ---------- wiring ---------- */
  AR.onView = view => {
    if (view === 'trips' || view === 'timers') { paint(); if (AR.auth() && (!D.at || Date.now() - Date.parse(D.at) > 60000) && navigator.onLine) loadAll(true); }
  };
  AR.onAuth = () => { if (AR.auth()) loadAll(true); else { D = Object.assign({}, EMPTY); try { localStorage.removeItem(CK); } catch (e) { /* ignore */ } openId = null; editing = null; paint(); } };
  window.addEventListener('online', () => { if (AR.auth() && ($('#view-trips').hidden === false || $('#view-timers').hidden === false)) loadAll(true); });
})();
