/* Day plan: who takes which vehicle (day and night shift), who is off or sick, trips, vehicle fitness,
   daily vehicle checks and the fault log. Print or Excel per day.
   Talks to the Supabase "fleet" schema (run phase2_dayplan.sql once). Needs an office account. */
(function () {
  'use strict';
  const AR = window.AR;
  const { esc, toast, todayISO, download } = AR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CK = 'dayPlan.v1';

  const CATS = ['Trip', 'Depot logistics', 'Other assignment', 'Reserved', 'Workshop / check', 'Support'];
  const CAT_CLS = { 'Trip': 'info', 'Depot logistics': 'ok', 'Other assignment': 'warn', 'Reserved': 'rsv', 'Workshop / check': 'bad', 'Support': 'mute' };
  const ABSENT = ['Off', 'Sick', 'Absent', 'Leave'];
  const CHECK_ITEMS = ['Headlights', 'Indicators', 'Brake lights', 'Mirrors', 'Windscreen and glass', 'Wipers', 'Body and doors', 'Tyres', 'Wheel nuts', 'Horn', 'Seat belts', 'Fire extinguisher and triangle'];

  let P = { vehicles: [], drivers: [], plan: [], abs: [], faults: [], checks: [], date: '', at: null };
  try { P = Object.assign(P, JSON.parse(localStorage.getItem(CK)) || {}); } catch (e) { /* ignore */ }
  let date = addDays(todayISO(), 1), fTab = 'Open', err = '', loading = false, again = false;

  /* ---------- dates ---------- */
  function iso2(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return iso2(d); }
  const longDate = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const shortDate = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
  const dayWord = iso => iso === todayISO() ? 'Today' : iso === addDays(todayISO(), 1) ? 'Tomorrow' : iso === addDays(todayISO(), -1) ? 'Yesterday' : '';

  /* ---------- api ---------- */
  const SBU = 'https://arhieqaltybkubwrajvl.supabase.co', SBK = 'sb_publishable_Z9qxaUR1Iad1yEsp2Q9D2A_cAvuKEX4';
  const dOnly = t => t ? String(t).slice(0, 10) : null;
  const fOut = r => ({ id: r.id, vehicle_id: r.asset_id, item: r.checklist_item || '', description: r.detail || '', severity: r.severity || 'Minor', reported_date: dOnly(r.reported_at), reported_by: r.reported_name || '', status: r.status, closed_date: dOnly(r.closed_at), closed_note: r.closed_note || '', cause: r.cause_type || 'Mechanical', action: r.action || '', accountable: r.accountable || '', due_date: r.due_date || '', incident_id: r.incident_id == null ? null : r.incident_id });
  const fIn = o => { const m = { vehicle_id: 'asset_id', item: 'checklist_item', description: 'detail', reported_by: 'reported_name', closed_note: 'closed_note', severity: 'severity', status: 'status', cause: 'cause_type', action: 'action', accountable: 'accountable', due_date: 'due_date', incident_id: 'incident_id' }, x = {}; Object.keys(o).forEach(k => { if (m[k]) x[m[k]] = o[k]; else if (k === 'reported_date') x.reported_at = o[k] ? o[k] + 'T12:00:00Z' : null; else if (k === 'closed_date') x.closed_at = o[k] ? o[k] + 'T12:00:00Z' : null; }); return x; };
  const vOut = r => ({ id: r.id, reg: r.plate || r.gcf_no || r.internal_no || '', model: r.description || '', vehicle_type: r.category === 'Trailer' ? 'Trailer' : r.category === 'Light vehicle' ? 'Pickup / LDV' : 'Heavy duty', gcf_no: r.gcf_no || '', truck_kind: r.truck_kind || null, status: r.status, photo_url: r.photo_url || '' });
  /* evidence trail: every change is written to the append-only activity_log with a server timestamp */
  const ENT = { day_plan: 'Dispatch', day_absence: 'Absence', vehicle_checks: 'Daily check', faults: 'Fault', wash_plan: 'Washing', doc_handover: 'Document handover', doc_log: 'Documents', breakdowns: 'Breakdown', incidents: 'Incident', action_items: 'Action item', safety_equipment: 'Safety equipment', assets: 'Asset', asset_documents: 'Document expiry', drivers: 'Driver', sightings: 'Seen' };
  function logAct(method, path, body, tok) {
    try {
      const t = path.split('?')[0].split('/')[0]; if (!ENT[t]) return;
      const rows = Array.isArray(body) ? body : body ? [body] : [{}]; const first = rows[0] || {};
      const vid = first.vehicle_id || first.asset_id || (t === 'assets' && /id=eq\.([^&]+)/.test(path) ? RegExp.$1 : '');
      const v = vid ? veh(vid) : null;
      const slim = {}; Object.keys(first).forEach(k => { if (!['photos', 'results', 'created_at', 'created_by', 'photo_url'].includes(k) && first[k] !== '' && first[k] !== null) slim[k] = typeof first[k] === 'string' ? first[k].slice(0, 80) : first[k]; if (k === 'photo_url' || k === 'photos') slim.photo = 'yes'; });
      const act = method === 'POST' ? 'Added' : method === 'PATCH' ? 'Changed' : 'Deleted';
      fetch(SBU + '/rest/v1/activity_log', { method: 'POST', headers: { apikey: SBK, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ actor: who() || 'unknown', action: act + (rows.length > 1 ? ' x' + rows.length : ''), entity: ENT[t], label: v ? vlabel(v) : '', detail: JSON.stringify(slim).slice(0, 400) }) }).catch(() => { /* logging never blocks work */ });
    } catch (e) { /* ignore */ }
  }
  async function api(method, path, body, prefer) {
    const isF = path.startsWith('vehicle_faults');
    if (isF) { path = path.replace('vehicle_faults', 'faults').replace('vehicle_id=', 'asset_id=').replace('order=reported_date.desc,id.desc', 'order=reported_at.desc'); if (body && method !== 'GET') body = Array.isArray(body) ? body.map(fIn) : fIn(body); }
    let tok = SBK;
    if (AR.auth()) { try { await AR.ensureToken(); tok = AR.auth().access; } catch (e) { tok = SBK; } }
    const h = { apikey: SBK, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
    if ((method === 'POST' && !path.startsWith('rpc/')) || prefer) h.Prefer = prefer || 'return=representation';
    const r = await fetch(SBU + '/rest/v1/' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const m = j.message || ('Error ' + r.status);
      if (/schema cache|does not exist|doc_log|breakdowns|incidents|truck_kind|day_plan|vehicle_faults|vehicle_checks|day_absence|wash_plan|doc_log/i.test(m)) throw new Error('Setup needed: in Supabase, SQL Editor, run phase2_dayplan.sql once, then reopen this tab.');
      if (/schema must be one of|PGRST106|Invalid schema/i.test(m + (j.code || ''))) throw new Error('The fleet schema is not exposed. In Supabase: Project Settings, API, Exposed schemas, add "fleet", save.');
      if (r.status === 401 || r.status === 403 || /permission denied|row-level|office/i.test(m)) throw new Error(/office/i.test(m) ? m : 'Access denied. Run the OPEN ACCESS section of phase2_dayplan.sql in Supabase.');
      throw new Error(m);
    }
    if (r.status === 204) return null;
    const txt = await r.text(); let out = txt ? JSON.parse(txt) : null;
    if (isF && out) out = Array.isArray(out) ? out.map(fOut) : fOut(out);
    if (method !== 'GET') logAct(method, path, body, tok);
    return out;
  }
  const get = p => api('GET', p);
  const canEdit = () => true; // open mode: no login. See phase2_dayplan.sql, section OPEN ACCESS.
  const who = () => { const a = AR.auth(); return a && a.email ? a.email.replace(/@fleet\.local$/, '') : (localStorage.getItem('dp.name') || ''); };

  async function loadAll(quiet) {
    if (loading) { again = true; return; } loading = true; err = ''; if (!quiet) paint();
    const dt = date;
    try {
      const today = todayISO(), lo = addDays(date < today ? date : today, -1), hi = date > today ? date : today;
      const [vehicles, drivers, plan, abs, faults, checks, wash, papers, adocs, dtypes, bds, incs, tom, sights, lastChecks, lastPlan, siteV, acts, safety, wlog, hand] = await Promise.all([
        get('assets?select=id,category,gcf_no,internal_no,plate,description,truck_kind,status,photo_url&on_register=neq.false&order=gcf_no').then(r => r.map(vOut)),
        get('drivers?select=id,name,phone,section&active=eq.true&order=name'),
        get('day_plan?select=*&order=id&plan_date=eq.' + dt),
        get('day_absence?select=*&plan_date=eq.' + dt),
        get('vehicle_faults?select=*&order=reported_date.desc,id.desc&limit=800'),
        get('vehicle_checks?select=vehicle_id,check_date,fails,results&check_date=gte.' + lo + '&check_date=lte.' + hi),
        get('wash_plan?select=*'),
        get('doc_log?select=*&order=log_date.desc,id.desc&limit=1500'),
        get('asset_documents?select=id,asset_id,document_type,expiry_date,certificate_no&expiry_date=not.is.null&limit=2000'),
        get('document_types?select=name,has_expiry&order=sort_order').catch(() => []),
        get('breakdowns?select=*&order=bd_date.desc,id.desc&limit=500'),
        get('incidents?select=*&order=inc_date.desc,id.desc&limit=500'),
        get('day_plan?select=id,status&plan_date=eq.' + addDays(today, 1)),
        get('sightings?select=asset_id,seen_date,source&order=seen_date.desc&limit=5000'),
        get('vehicle_checks?select=vehicle_id,check_date&order=check_date.desc&limit=4000'),
        get('day_plan?select=vehicle_id,trailer_id,plan_date&status=eq.Confirmed&order=plan_date.desc&limit=4000'),
        get('site_verifications?select=asset_id,date_sighted,sighted_on_site&sighted_on_site=eq.true&limit=3000').catch(() => []),
        get('action_items?select=*&order=id.desc&limit=1500'),
        get('safety_equipment?select=*&limit=6000'),
        get('wash_log?select=*&order=wash_date.desc&limit=4000').catch(() => []),
        get('doc_handover?select=*&order=id.desc&limit=2000').catch(() => [])]);
      P = { vehicles, drivers, plan, abs, faults, checks, wash, papers, adocs, dtypes, bds, incs, tom, sights, lastChecks, lastPlan, siteV, acts, safety, wlog, hand, date: dt, at: new Date().toISOString() }; SC.stale = true; if (dt !== date) again = true;
      try { localStorage.setItem(CK, JSON.stringify(P)); } catch (e) { /* quota */ }
    } catch (e) { err = e.message || String(e); if (!quiet) toast(err.slice(0, 140)); }
    loading = false; paint();
    if (again) { again = false; loadAll(true); }
  }
  async function act(fn, okMsg) { try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast((e.message || String(e)).slice(0, 140)); } }

  /* ---------- vehicles and fitness ---------- */
  const norm = s => String(s || '').toUpperCase().replace(/[\s\/]/g, '');
  const isTrailer = v => /trailer/i.test(v.vehicle_type || '');
  const isLV = v => /pickup|ldv|light/i.test(v.vehicle_type || '');
  const kindOf = v => isTrailer(v) ? 'Trailer' : isLV(v) ? 'Light vehicle' : (v.truck_kind || 'Truck');
  const veh = id => P.vehicles.find(v => v.id === id);
  const drv = id => P.drivers.find(d => d.id === id);
  const vlabel = v => v ? ((v.gcf_no && norm(v.gcf_no) !== norm(v.reg) ? v.gcf_no + ' | ' : '') + v.reg) : '';
  const chip = (txt, cls) => `<span class="pill ${cls}">${esc(txt)}</span>`;

  function openFaults(vid) { return P.faults.filter(f => f.vehicle_id === vid && f.status === 'Open'); }
  function fitness(v, d) {
    const open = openFaults(v.id), major = open.filter(f => f.severity === 'Major');
    if (major.length) return { k: 'bad', txt: 'Unfit: ' + (major[0].item || major[0].description || 'major fault') + (major.length > 1 ? ' +' + (major.length - 1) : '') };
    const lo = addDays(d, -1);
    const ck = P.checks.filter(c => c.vehicle_id === v.id && c.check_date >= lo && c.check_date <= d).sort((a, b) => a.check_date < b.check_date ? 1 : -1)[0];
    if (open.length) return { k: 'warn', txt: `Fit, ${open.length} defect${open.length > 1 ? 's' : ''}` };
    if (ck) return { k: 'ok', txt: 'Fit' };
    return { k: 'mute', txt: 'Not checked' };
  }
  const fitChip = f => chip(f.txt, f.k);
  /* Trucks and Light vehicles are dispatched separately: own plan, own drivers, own schedule */
  const SECS = ['Trucks', 'Light vehicles'];
  let SEC = (() => { try { const v = localStorage.getItem('dp.sec'); return SECS.includes(v) ? v : 'Trucks'; } catch (e) { return 'Trucks'; } })();
  const setSec = k => { SEC = k; try { localStorage.setItem('dp.sec', k); } catch (e) { /* ignore */ } };
  const secOfVeh = v => isLV(v) ? 'Light vehicles' : 'Trucks';
  const rowSec = a => { const v = a.vehicle_id ? veh(a.vehicle_id) : null; return v ? secOfVeh(v) : (a.section || 'Trucks'); };
  const secPlan = s => P.plan.filter(a => rowSec(a) === (s || SEC));
  const secDrivers = s => P.drivers.filter(d => !d.section || d.section === 'Both' || d.section === (s || SEC));
  const SEC_KINDS = { Trucks: ['Horse', 'Rigid', 'Truck'], 'Light vehicles': ['Light vehicle'] };
  const secTitle = s => (s || SEC) === 'Trucks' ? 'Truck dispatch' : 'LV dispatch';
  const secChips = (n, attr) => `<div class="chips">${SECS.map(k => `<button type="button" class="chip${SEC === k ? ' on' : ''}" ${attr}="${k}">${k === 'Trucks' ? 'Truck dispatch' : 'LV dispatch'}${n && n[k] != null ? ' (' + n[k] + ')' : ''}</button>`).join('')}</div>`;
  const absMap = () => { const m = {}; P.abs.forEach(a => { m[a.driver_id] = a; }); return m; };

  /* ---------- plan screen ---------- */
  function plansSorted() {
    return secPlan().slice().sort((a, b) => CATS.indexOf(a.category) - CATS.indexOf(b.category) || (vlabel(veh(a.vehicle_id)) || a.activity).localeCompare(vlabel(veh(b.vehicle_id)) || b.activity, undefined, { numeric: true }) || a.id - b.id);
  }
  function warnings() {
    const w = [], am = absMap(), seen = {};
    secPlan().forEach(a => {
      const v = veh(a.vehicle_id), nm = v ? vlabel(v) : (a.activity || 'row');
      [['driver_ds_id', 'day'], ['driver_ns_id', 'night']].forEach(([k, sh]) => {
        const id = a[k]; if (!id) return;
        const d = drv(id), ab = am[id];
        if (ab) w.push(`${d ? d.name : 'Driver'} is ${ab.status.toLowerCase()} but is on ${nm} (${sh})`);
        const key = id + sh; if (seen[key]) w.push(`${d ? d.name : 'Driver'} is on two vehicles for the ${sh} shift (${seen[key]} and ${nm})`); else seen[key] = nm;
      });
      if (v) { const f = fitness(v, date); if (f.k === 'bad' && a.category !== 'Workshop / check') w.push(`${nm} is unfit but is planned for ${a.category.toLowerCase()}`); }
    });
    return w;
  }
  let picking = 0, pend = false;
  document.addEventListener('click', e => { if (e.target && e.target.type === 'file') picking = Date.now() + 180000; }, true);
  const donePick = () => { picking = 0; if (pend) { pend = false; setTimeout(paint, 300); } };
  document.addEventListener('change', e => { if (e.target && e.target.type === 'file') setTimeout(donePick, 50); }, true);
  document.addEventListener('cancel', e => { if (e.target && e.target.type === 'file') donePick(); }, true);
  function paint() {
    if (picking > Date.now()) { pend = true; return; }
    paintHome(); paintPlan(); paintSched(); paintFaults(); paintPapers(); paintMaint(); paintInc(); paintFleet(); paintSafety(); paintActions(); if (!($('#view-reports') || {}).hidden) paintReports();
  }
  function paintPlan() {
    const el = $('#view-plan'); if (!el) return;
    if (false) { el.innerHTML = '<div class="fc"><h4>Day plan</h4><p class="muted">Sign in to use the plan: Data tab, Cloud sync. Use an office account.</p></div>'; return; }
    const stale = P.date !== date;
    const rows = stale ? [] : plansSorted(), am = stale ? {} : absMap();
    const unavail = stale ? 0 : P.abs.filter(x => secDrivers().some(d => d.id === x.driver_id)).length;
    const fits = rows.filter(a => a.vehicle_id && veh(a.vehicle_id));
    const unfit = fits.filter(a => fitness(veh(a.vehicle_id), date).k === 'bad').length;
    const unchecked = fits.filter(a => fitness(veh(a.vehicle_id), date).k === 'mute').length;
    const w = stale ? [] : warnings();
    const dw = dayWord(date), cnt = { Trucks: stale ? 0 : secPlan('Trucks').length, 'Light vehicles': stale ? 0 : secPlan('Light vehicles').length };
    el.innerHTML = `
    ${secChips(cnt, 'data-sec')}
    <div class="dp-bar">
      <button class="btn" id="dpPrev" type="button" aria-label="Previous day">&#9664;</button>
      <input type="date" id="dpDate" value="${esc(date)}" aria-label="Plan date">
      <button class="btn" id="dpNext" type="button" aria-label="Next day">&#9654;</button>
      <button class="btn" id="dpToday" type="button">Today</button><button class="btn" id="dpTomorrow" type="button">Tomorrow</button>
      <span class="dp-title"><b>${esc(longDate(date))}</b>${dw ? ' ' + chip(dw, 'info') : ''}</span>
    </div>
    ${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}
    <div class="tiles dash">
      <div class="tile"><b>${rows.length}</b><span>${esc(secTitle())}</span></div>
      <div class="tile ${unfit ? 'bad' : 'good'}"><b>${unfit}</b><span>Unfit vehicles planned</span></div>
      <div class="tile ${unchecked ? 'warn' : 'good'}"><b>${unchecked}</b><span>Not checked</span></div>
      <div class="tile ${unavail ? 'warn' : ''}"><b>${unavail}</b><span>Off, sick, absent</span></div>
      <div class="tile ${w.length ? 'bad' : 'good'}"><b>${w.length}</b><span>Warnings</span></div>
    </div>
    ${washCard()}
    ${w.length ? `<div class="fc warnbox">${w.map(x => `<div>&#9888; ${esc(x)}</div>`).join('')}</div>` : ''}
    <div class="row">
      <button class="btn primary" id="dpAdd" type="button">Add to ${SEC === 'Trucks' ? 'truck' : 'LV'} dispatch</button>
      <button class="btn" id="dpCopy" type="button">Copy from ${esc(shortDate(addDays(date, -1)))}</button>
      <button class="btn" id="dpPrintBtn" type="button">Print or PDF</button>
      <button class="btn primary" id="dpWa" type="button">WhatsApp</button><button class="btn" id="dpCp" type="button">Copy text</button>
      <button class="btn" id="dpXlsx" type="button">Excel</button>
      <button class="btn primary" id="dpConfAll" type="button">Confirm all</button>
      <button class="btn" id="dpLog" type="button">Driver log</button>
      <button class="btn" id="dpWash" type="button">Washing</button>
      <button class="btn" id="dpKinds" type="button">Truck types</button>
      <button class="btn" id="dpSetup" type="button">Add vehicles or drivers</button>
      ${loading ? '<span class="muted">Loading...</span>' : '<button class="link" id="dpReload" type="button">Refresh</button>'}
    </div>
    <h4>${esc(secTitle())}: vehicles and drivers</h4>
    ${rows.length ? `<div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Vehicle</th><th>Trailer</th><th>Day shift</th><th>Night shift</th><th>What</th><th>Trip</th><th>Km</th><th>Fitness</th><th></th></tr></thead><tbody>
      ${rows.map(a => rowHTML(a)).join('')}</tbody></table></div>` : `<p class="muted">${loading ? 'Loading...' : 'Nothing planned for this day yet. Add an assignment, or copy the previous day.'}${!loading && !P.vehicles.length && !err ? ' No vehicles are loaded yet: use Add vehicles or drivers.' : ''}</p>`}
    <h4>People</h4>
    <div class="muted">Everyone is available unless you mark them. Marked drivers cannot be missed when you assign vehicles.</div>
    <div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Driver</th><th>Status</th><th>Assigned</th><th>Works on</th></tr></thead><tbody>
      ${secDrivers().length ? secDrivers().map(d => peopleRow(d, am)).join('') : '<tr><td colspan="4" class="muted">No drivers in this section yet. Set a driver\'s section in the People table, or use Add vehicles or drivers.</td></tr>'}</tbody></table></div>`;
    wirePlan(el);
  }
  function rowHTML(a) {
    const v = veh(a.vehicle_id), t = veh(a.trailer_id), ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id), am = absMap();
    const bad = d => d && am[d.id] ? ` <span class="pill bad">${esc(am[d.id].status)}</span>` : '';
    const route = [a.origin, a.destination].filter(Boolean).join(' \u2192 '), cargo = route;
    return `<tr data-id="${a.id}">
      <td><b>${esc(v ? vlabel(v) : (a.activity || 'No vehicle'))}</b>${v ? `<div class="muted">${esc(kindOf(v))}${v.model ? ' ' + esc(v.model) : ''}</div>` : ''}</td>
      <td>${esc(t ? vlabel(t) : '')}</td>
      <td>${esc(ds ? ds.name : '')}${bad(ds)}</td><td>${esc(ns ? ns.name : '')}${bad(ns)}</td>
      <td>${chip(a.category, CAT_CLS[a.category] || 'mute')}<div>${esc(a.activity)}</div></td>
      <td>${esc(cargo)}${a.request_ref ? `<div class="muted">Ref ${esc(a.request_ref)}${a.requested_by ? ' · ' + esc(a.requested_by) : ''}</div>` : ''}${a.notes ? `<div class="muted">${esc(a.notes)}</div>` : ''}</td>
      <td>${a.km == null ? '' : esc(a.km)}</td>
      <td>${v ? fitChip(fitness(v, date)) : ''}</td>
      <td>${a.status === 'Confirmed' ? chip('Confirmed', 'ok') : `<button class="btn primary" data-conf="${a.id}" type="button">Confirm</button>`}<button class="btn" data-edit="${a.id}" type="button">Edit</button></td></tr>`;
  }
  function peopleRow(d, am) {
    const ab = am[d.id], a = P.plan.filter(x => x.driver_ds_id === d.id || x.driver_ns_id === d.id);
    const where = a.map(x => { const v = veh(x.vehicle_id); return (v ? vlabel(v) : x.activity || x.category) + (x.driver_ds_id === d.id ? ' (day)' : ' (night)'); }).join(', ');
    return `<tr><td>${esc(d.name)}</td><td><select data-ab="${d.id}" aria-label="Status of ${esc(d.name)}"><option value="">Available</option>${ABSENT.map(s => `<option${ab && ab.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></td>
      <td>${where ? esc(where) : (ab ? '' : '<span class="muted">Not assigned</span>')}</td>
      <td><select data-dsec="${d.id}" aria-label="Section of ${esc(d.name)}">${['Both', 'Trucks', 'Light vehicles'].map(o => `<option value="${o}"${(d.section || 'Both') === o ? ' selected' : ''}>${o}</option>`).join('')}</select></td></tr>`;
  }
  function wirePlan(el) {
    const setDate = d => { if (!d) return; date = d; loadAll(true); paintPlan(); };
    $$('[data-sec]', el).forEach(b => b.onclick = () => { setSec(b.dataset.sec); paint(); });
    $$('[data-dsec]', el).forEach(x => x.onchange = () => { if (!canEdit()) return toast('Your role cannot edit the plan.'); act(async () => { await api('PATCH', 'drivers?id=eq.' + x.dataset.dsec, { section: x.value }); const d = drv(x.dataset.dsec); if (d) d.section = x.value; paint(); loadAll(true); }, 'Saved'); });
    $('#dpDate').onchange = e => setDate(e.target.value);
    $('#dpPrev').onclick = () => setDate(addDays(date, -1));
    $('#dpNext').onclick = () => setDate(addDays(date, 1));
    $('#dpToday').onclick = () => setDate(todayISO());
    $('#dpTomorrow').onclick = () => setDate(addDays(todayISO(), 1));
    const rl = $('#dpReload'); if (rl) rl.onclick = () => loadAll(false);
    $('#dpAdd').onclick = () => openAssign(null);
    $('#dpCopy').onclick = copyPrev;
    $('#dpPrintBtn').onclick = printDay;
    $('#dpXlsx').onclick = () => act(excelDay);
    $('#dpWa').onclick = shareWa;
    $('#dpConfAll').onclick = confirmAll;
    $('#dpLog').onclick = openLog;
    $('#dpWash').onclick = openWash;
    $$('[data-wc]').forEach(b => b.onclick = () => act(async () => { await logWash(b.dataset.wc, todayISO()); await loadAll(true); }, 'Washed today'));
    const wa = $('#wcAll'); if (wa) wa.onclick = () => { wcAll = !wcAll; paint(); };
    const wl = $('#wcLog'); if (wl) wl.onclick = () => { mTab = 'Wash log'; wlDay = todayISO(); goto('maint'); };
    $$('[data-conf]', el).forEach(b => b.onclick = () => confirmOne(+b.dataset.conf));
    $('#dpCp').onclick = copyWa;
    $('#dpKinds').onclick = openKinds;
    $('#dpSetup').onclick = openSetup;
    $$('[data-edit]', el).forEach(b => b.onclick = () => openAssign(+b.dataset.edit));
    $$('[data-ab]', el).forEach(s => s.onchange = () => {
      if (!canEdit()) { s.value = ''; return toast('Your role cannot edit the plan.'); }
      const id = s.dataset.ab, st = s.value;
      act(async () => {
        if (!st) { await api('DELETE', `day_absence?plan_date=eq.${date}&driver_id=eq.${id}`); P.abs = P.abs.filter(a => a.driver_id !== id); }
        else { const r = await api('POST', 'day_absence?on_conflict=plan_date,driver_id', { plan_date: date, driver_id: id, status: st }, 'resolution=merge-duplicates,return=representation'); P.abs = P.abs.filter(a => a.driver_id !== id).concat(r || []); }
        paintPlan();
      });
    });
  }

  /* ---------- add or edit an assignment ---------- */
  const opt = (val, txt, sel) => `<option value="${esc(val)}"${String(sel) === String(val) ? ' selected' : ''}>${esc(txt)}</option>`;
  function openModal(html) { const m = $('#modal'); m.innerHTML = '<div class="box">' + html + '</div>'; m.hidden = false; m.onclick = e => { if (e.target === m) closeModal(); }; }
  function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; m.onclick = null; }
  function vehOptions(sel, kinds, withNone) {
    const groups = {};
    P.vehicles.filter(v => kinds.includes(kindOf(v))).forEach(v => { (groups[kindOf(v)] = groups[kindOf(v)] || []).push(v); });
    const order = ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'];
    return (withNone ? '<option value="">None</option>' : '<option value="">Choose a vehicle</option>') + order.filter(k => groups[k]).map(k =>
      `<optgroup label="${esc(k)}">${groups[k].map(v => opt(v.id, vlabel(v) + (v.model ? ' ' + v.model : '') + ' - ' + fitness(v, date).txt, sel)).join('')}</optgroup>`).join('');
  }
  function openAssign(id, pre) {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    if (P.date !== date) return toast('Still loading, try again in a moment.');
    const a = id ? P.plan.find(x => x.id === id) : Object.assign({ category: 'Trip' }, pre || {});
    if (!a) return;
    const am = absMap(), sc = id ? rowSec(a) : SEC;
    const drvOpts = sel => '<option value="">None</option>' + P.drivers.filter(d => d.id === sel || secDrivers(sc).includes(d)).map(d => opt(d.id, d.name + (am[d.id] ? ' (' + am[d.id].status + ')' : ''), sel)).join('');
    openModal(`<h3>${id ? 'Edit assignment' : 'Add assignment'} <span class="muted">${esc(secTitle(sc))}</span></h3><div class="muted">${esc(longDate(date))}</div>
      <div class="grid">
        <label>Type of work<select id="aCat">${CATS.map(c => opt(c, c, a.category)).join('')}</select></label>
        <label class="span2">Vehicle (${sc === 'Trucks' ? 'truck' : 'light vehicle'})<select id="aVeh">${vehOptions(a.vehicle_id, SEC_KINDS[sc])}</select></label>
        <div class="span2" id="aFit"></div>
        <label class="span2">Trailer<select id="aTr">${vehOptions(a.trailer_id, ['Trailer'], true)}</select></label>
        <label>Day shift driver<select id="aDs">${drvOpts(a.driver_ds_id)}</select></label>
        <label>Night shift driver<select id="aNs">${drvOpts(a.driver_ns_id)}</select></label>
        <label>New day driver (type name)<input id="aDsN" placeholder="Not in the list yet?"></label>
        <label>New night driver (type name)<input id="aNsN" placeholder="Not in the list yet?"></label>
        <label class="span2">What it is doing<input id="aAct" list="aActList" value="${esc(a.activity || '')}" placeholder="Maize trip, Planting, Bunker to silo, Workshop"><datalist id="aActList">${[...new Set(P.plan.map(x => x.activity).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label>From<input id="aFrom" value="${esc(a.origin || '')}"></label>
        <label>To<input id="aTo" value="${esc(a.destination || '')}"></label>
        <label>Km (trip distance)<input id="aKm" type="number" inputmode="decimal" min="0" step="any" value="${a.km == null ? '' : esc(a.km)}"></label>
        <label>Request ref<input id="aRef" value="${esc(a.request_ref || '')}"></label>
        <label>Requested by (department)<input id="aBy" value="${esc(a.requested_by || '')}"></label>
        <label class="span2">Trip details / notes<input id="aNotes" value="${esc(a.notes || '')}"></label>
      </div>
      <div class="row"><button class="btn primary" id="aOk" type="button">Save</button><button class="btn" id="aNo" type="button">Cancel</button>${id ? '<button class="btn danger" id="aDel" type="button">Delete</button>' : ''}<button class="btn" id="aChk" type="button">Check this vehicle</button></div>`);
    const fitUpd = () => {
      const v = veh($('#aVeh').value); $('#aFit').innerHTML = v ? 'Fitness: ' + fitChip(fitness(v, date)) + (openFaults(v.id).length ? ' ' + openFaults(v.id).map(f => `<span class="muted">${esc(f.item || f.description)}</span>`).join(', ') : '') : '';
    };
    $('#aVeh').onchange = fitUpd; fitUpd();
    $('#aNo').onclick = closeModal;
    $('#aChk').onclick = () => { const v = $('#aVeh').value; if (!v) return toast('Choose a vehicle first'); closeModal(); openCheck(v); };
    if (id) $('#aDel').onclick = () => { if (!confirm('Delete this assignment?')) return; act(async () => { await api('DELETE', 'day_plan?id=eq.' + id); closeModal(); await loadAll(true); }, 'Deleted'); };
    $('#aOk').onclick = async () => {
      // typed names that are not drivers yet are created, then selected
      for (const [inp, sel] of [['#aDsN', '#aDs'], ['#aNsN', '#aNs']]) {
        const nm = $(inp).value.replace(/\s+/g, ' ').trim(); if (!nm) continue;
        let d = P.drivers.find(x => x.name.toLowerCase() === nm.toLowerCase());
        if (!d) { try { const r = await api('POST', 'drivers', { name: nm, section: sc }); d = Array.isArray(r) ? r[0] : r; P.drivers.push(d); } catch (e) { return toast('Could not add driver: ' + e.message); } }
        if (d) { if (![...$(sel).options].some(o => o.value === d.id)) $(sel).add(new Option(d.name, d.id)); $(sel).value = d.id; }
      }
      const num = s => $(s).value || null, cat = $('#aCat').value;
      const body = { plan_date: date, category: cat, vehicle_id: num('#aVeh'), trailer_id: num('#aTr'), driver_ds_id: num('#aDs'), driver_ns_id: num('#aNs'), activity: $('#aAct').value.trim(), origin: $('#aFrom').value.trim(), destination: $('#aTo').value.trim(), km: $('#aKm').value === '' ? null : +$('#aKm').value, request_ref: $('#aRef').value.trim(), requested_by: $('#aBy').value.trim(), notes: $('#aNotes').value.trim() };
      if (!body.vehicle_id && !body.activity) return toast('Choose a vehicle, or say what it is (for example Service truck).');
      act(async () => {
        if (id) await api('PATCH', 'day_plan?id=eq.' + id, body);
        else await api('POST', 'day_plan', Object.assign(body, { section: sc, created_by: who(), created_at: new Date().toISOString() }));
        closeModal(); await loadAll(true);
      }, 'Saved');
    };
  }
  function copyPrev() {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    const prev = addDays(date, -1);
    act(async () => {
      const rows = (await get('day_plan?select=*&order=id&plan_date=eq.' + prev)).filter(r => rowSec(r) === SEC);
      if (!rows.length) return toast('Nothing planned in ' + secTitle() + ' on ' + shortDate(prev));
      if (secPlan().length && !confirm(`${shortDate(date)} already has ${secPlan().length} assignment${secPlan().length > 1 ? 's' : ''} in ${secTitle()}. Add ${rows.length} more from ${shortDate(prev)}?`)) return;
      const keep = ['category', 'vehicle_id', 'trailer_id', 'driver_ds_id', 'driver_ns_id', 'activity', 'origin', 'destination', 'km', 'notes', 'section'];
      const body = rows.map(r => { const o = { plan_date: date, created_by: who(), created_at: new Date().toISOString() }; keep.forEach(k => { o[k] = r[k]; }); return o; });
      await api('POST', 'day_plan', body); await loadAll(true); toast(`${rows.length} copied. Check drivers.`);
    });
  }

  // Read driver names (and optional phone) from .xlsx or .csv/.txt
  async function readDriverFile(f) {
    let grid = [];
    if (/\.xlsx$/i.test(f.name)) {
      await loadScript('exceljs.min.js');
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
      const ws = wb.worksheets[0]; if (!ws) return [];
      ws.eachRow({ includeEmpty: false }, row => { const r = []; row.eachCell({ includeEmpty: true }, (c, i) => { r[i - 1] = (c.text || '').toString().trim(); }); grid.push(r); });
    } else {
      const txt = await f.text(), d = txt.includes('\t') ? '\t' : txt.includes(';') && !txt.includes(',') ? ';' : ',';
      grid = txt.split(/\r?\n/).filter(l => l.trim()).map(l => l.split(d).map(x => x.replace(/^"|"$/g, '').trim()));
    }
    if (!grid.length) return [];
    const head = grid[0].map(x => (x || '').toLowerCase());
    let nc = head.findIndex(h => /^(driver|driver name|drivers|name|names|full name)$/.test(h)), pc = head.findIndex(h => /phone|mobile|cell|tel/.test(h));
    const hasHead = nc >= 0 || pc >= 0 || head.some(h => /^(driver|name)/.test(h));
    if (nc < 0) nc = 0;
    const out = [], seen = new Set();
    grid.slice(hasHead ? 1 : 0).forEach(r => { const name = (r[nc] || '').replace(/\s+/g, ' ').trim(); if (!name || name.length > 80 || seen.has(name.toLowerCase())) return; seen.add(name.toLowerCase()); out.push({ name, phone: pc >= 0 ? (r[pc] || '').trim() : '' }); });
    return out;
  }

  /* ---------- vehicles and drivers setup ---------- */
  function openSetup() {
    openModal(`<h3>Add vehicles or drivers</h3>
      <p class="muted">${P.vehicles.length} vehicles (your register) and ${P.drivers.length} drivers loaded.</p>
      <div class="grid"><label>Type<select id="nvT"><option>Horse</option><option>Rigid</option><option>Light vehicle</option><option>Trailer</option></select></label>
      <label>GCF no<input id="nvG"></label><label>Plate<input id="nvR"></label><label>Model<input id="nvM"></label></div>
      <div class="row"><button class="btn primary" id="nvOk" type="button">Add vehicle</button></div>
      <h4>Drivers</h4>
      <label class="span2">Import from Excel or CSV (names in column A or a column headed Name or Driver; optional Phone)<input id="ndF" type="file" accept=".xlsx,.csv,.txt"></label>
      <div class="muted" id="ndPrev"></div>
      <label class="span2">Or type names, one per line<textarea id="ndL" rows="4" style="width:100%"></textarea></label>
      <div class="row"><button class="btn primary" id="ndOk" type="button">Add drivers</button><button class="btn" id="sNo" type="button">Close</button></div>`);
    $('#sNo').onclick = closeModal;
    $('#nvOk').onclick = () => act(async () => {
      const t = $('#nvT').value, g = $('#nvG').value.trim(), r = $('#nvR').value.trim(); if (!g && !r) throw new Error('Enter a GCF number or plate');
      await api('POST', 'assets', { category: t === 'Trailer' ? 'Trailer' : t === 'Light vehicle' ? 'Light vehicle' : 'Truck', gcf_no: g, plate: r, description: $('#nvM').value.trim(), truck_kind: t === 'Horse' || t === 'Rigid' ? t : null });
      await loadAll(true); openSetup();
    }, 'Vehicle added');
    let imported = [];
    const known = n => P.drivers.some(d => d.name.toLowerCase() === n.toLowerCase());
    $('#ndF').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; imported = [];
      try { imported = await readDriverFile(f); } catch (er) { $('#ndPrev').textContent = 'Could not read that file: ' + er.message; return; }
      const fresh = imported.filter(r => !known(r.name));
      $('#ndPrev').textContent = imported.length ? `${imported.length} names found, ${fresh.length} new, ${imported.length - fresh.length} already in the app. Press Add drivers.` : 'No names found in that file.';
    };
    $('#ndOk').onclick = () => act(async () => {
      const seen = new Set(), rows = [];
      imported.concat($('#ndL').value.split('\n').map(x => ({ name: x.trim() }))).forEach(r => { const k = (r.name || '').toLowerCase(); if (!k || seen.has(k) || known(r.name)) return; seen.add(k); rows.push(r.phone ? { name: r.name, phone: r.phone } : { name: r.name }); });
      if (!rows.length) throw new Error('No new names');
      await api('POST', 'drivers', rows); await loadAll(true); toast(rows.length + ' drivers added'); openSetup();
    }, 'Drivers added');
  }

  /* ---------- truck types ---------- */
  function openKinds() {
    if (!canEdit()) return toast('Your role cannot change truck types.');
    const trucks = P.vehicles.filter(v => !isTrailer(v) && !isLV(v));
    openModal(`<h3>Truck types</h3><div class="muted">Mark each truck as a horse (pulls a trailer) or a rigid.</div>
      ${trucks.length ? `<table class="mini">${trucks.map(v => `<tr><td><b>${esc(vlabel(v))}</b> ${esc(v.model || '')}</td><td><select data-tk="${v.id}"><option value="">Not set</option>${['Horse', 'Rigid'].map(k => `<option${v.truck_kind === k ? ' selected' : ''}>${k}</option>`).join('')}</select></td></tr>`).join('')}</table>` : '<p class="muted">No trucks in the fleet yet. Use Add vehicles or drivers first.</p>'}
      <div class="row"><button class="btn" id="kClose" type="button">Close</button></div>`);
    $('#kClose').onclick = closeModal;
    $$('[data-tk]').forEach(s => s.onchange = () => act(async () => {
      const id = s.dataset.tk, k = s.value || null;
      await api('PATCH', 'assets?id=eq.' + id, { truck_kind: k }); const v = veh(id); if (v) v.truck_kind = k; paint();
    }, 'Saved'));
  }

  /* ---------- daily check ---------- */
  function openCheck(vid) {
    if (!canEdit()) return toast('Your role cannot record checks.');
    const dflt = todayISO();
    openModal(`<h3>Daily vehicle check</h3>
      <div class="grid"><label class="span2">Vehicle<select id="cVeh">${vehOptions(vid, ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'])}</select></label>
      <label>Date<input id="cDate" type="date" value="${dflt}"></label></div>
      <div id="cList"></div>
      <div class="row"><button class="btn primary" id="cOk" type="button">Save check</button><button class="btn" id="cAll" type="button">All OK</button><button class="btn" id="cNo" type="button">Cancel</button></div>`);
    let state = {}, notes = {};
    const draw = () => {
      const v = veh($('#cVeh').value), open = v ? openFaults(v.id) : [];
      state = {}; notes = {};
      CHECK_ITEMS.forEach(i => { state[i] = open.some(f => f.item === i) ? 'F' : 'OK'; });
      $('#cList').innerHTML = v ? `<table class="mini">${CHECK_ITEMS.map(i => `<tr><td>${esc(i)}</td><td class="seg" data-i="${esc(i)}">${['OK', 'F', 'NA'].map(s => `<button type="button" class="chip${state[i] === s ? ' on' : ''}" data-s="${s}">${s}</button>`).join('')}</td><td><input class="cnote" data-n="${esc(i)}" placeholder="What is wrong" ${state[i] === 'F' ? '' : 'hidden'}></td></tr>`).join('')}</table>` : '<p class="muted">Choose a vehicle.</p>';
      $$('#cList .seg').forEach(td => $$('button', td).forEach(b => b.onclick = () => {
        const i = td.dataset.i; state[i] = b.dataset.s;
        $$('button', td).forEach(x => x.classList.toggle('on', x === b));
        const n = $(`.cnote[data-n="${CSS.escape(i)}"]`); if (n) n.hidden = state[i] !== 'F';
      }));
    };
    $('#cVeh').onchange = draw; draw();
    $('#cNo').onclick = closeModal;
    $('#cAll').onclick = () => { CHECK_ITEMS.forEach(i => { state[i] = 'OK'; }); $$('#cList .seg').forEach(td => $$('button', td).forEach(x => x.classList.toggle('on', x.dataset.s === 'OK'))); $$('.cnote').forEach(n => { n.hidden = true; }); };
    $('#cOk').onclick = () => {
      const id = $('#cVeh').value, d = $('#cDate').value; if (!id || !d) return toast('Choose a vehicle and a date');
      CHECK_ITEMS.forEach(i => { const n = $(`.cnote[data-n="${CSS.escape(i)}"]`); notes[i] = n ? n.value.trim() : ''; });
      const fails = CHECK_ITEMS.filter(i => state[i] === 'F');
      act(async () => {
        await api('POST', 'vehicle_checks?on_conflict=vehicle_id,check_date', { vehicle_id: id, check_date: d, results: state, fails: fails.length, checked_by: who() }, 'resolution=merge-duplicates,return=representation');
        const open = openFaults(id);
        for (const i of fails) if (!open.some(f => f.item === i)) await api('POST', 'vehicle_faults', { vehicle_id: id, item: i, description: notes[i], severity: 'Minor', reported_date: d, reported_by: who() });
        for (const f of open) if (CHECK_ITEMS.includes(f.item) && state[f.item] === 'OK') await api('PATCH', 'vehicle_faults?id=eq.' + f.id, { status: 'Closed', closed_date: d, closed_note: 'Rechecked OK' });
        closeModal(); await loadAll(true);
      }, fails.length ? `Saved. ${fails.length} fault${fails.length > 1 ? 's' : ''} logged.` : 'Saved. Vehicle is fit.');
    };
  }
  AR.openCheck = openCheck;

  /* ---------- fault log ---------- */
  // Which system of the vehicle a fault belongs to (from the checked item, then the description)
  const SYS_ORDER = ['Brakes', 'Tyres and wheels', 'Lights', 'Engine and drivetrain', 'Suspension and steering', 'Electrical', 'Glass and mirrors', 'Body and cab', 'Safety equipment', 'Other'];
  const SYS_RX = [['Brakes', /brake|abs\b|handbrake|air line|airline/i], ['Tyres and wheels', /tyre|tire|wheel|puncture|rim\b|lug|nut/i], ['Lights', /light|indicator|lamp|bulb|headlight|beam/i],
    ['Engine and drivetrain', /engine|oil|coolant|overheat|leak|gearbox|clutch|turbo|exhaust|fuel|diesel|radiator|transmission|smoke|diff/i], ['Suspension and steering', /suspension|spring|shock|steering|bush|axle|king ?pin|fifth wheel|coupling/i],
    ['Electrical', /battery|alternator|starter|wiring|fuse|electric|horn|tracker|gps/i], ['Glass and mirrors', /glass|windscreen|mirror|wiper/i], ['Safety equipment', /extinguisher|triangle|first aid|seat ?belt|chock/i],
    ['Body and cab', /body|door|panel|dent|bumper|seat|cab|bonnet|tailgate|canopy|mudguard|trailer floor|tarpaulin|latch|lock/i]];
  const sysOf = f => { const t = (f.item || '') + ' ' + (f.description || ''); if (/brake ?(light|lamp)|stop ?light/i.test(t)) return 'Lights'; const m = SYS_RX.find(x => x[1].test(t)); return m ? m[0] : 'Other'; };
  const faultAge = f => f.reported_date ? Math.max(0, -dIn(f.reported_date)) : 0;
  let fSys = 'All', fSev = 'All', fCause = 'All';
  function paintFaults() {
    const el = $('#view-faults'); if (!el) return;
    if (false) { el.innerHTML = '<div class="fc"><h4>Faults</h4><p class="muted">Sign in to use the fault log: Data tab, Cloud sync. Use an office account.</p></div>'; return; }
    const today = todayISO(), open = P.faults.filter(f => f.status === 'Open'), closed = P.faults.filter(f => f.status === 'Closed').slice(0, 60);
    const doneToday = new Set(P.checks.filter(c => c.check_date === today).map(c => c.vehicle_id));
    const notChecked = P.vehicles.filter(v => !doneToday.has(v.id));
    const major = open.filter(f => f.severity === 'Major').length;
    const base = fTab === 'Open' ? open : fTab === 'Closed' ? closed : [];
    const sysCount = {}; open.forEach(f => { const k = sysOf(f); (sysCount[k] = sysCount[k] || { n: 0, major: 0 }).n++; if (f.severity === 'Major') sysCount[k].major++; });
    const list = base.filter(f => (fSys === 'All' || sysOf(f) === fSys) && (fSev === 'All' || f.severity === fSev) && (fCause === 'All' || f.cause === fCause));
    const oldest = open.length ? Math.max(...open.map(faultAge)) : 0;
    const byVeh = {}; list.forEach(f => { (byVeh[f.vehicle_id] = byVeh[f.vehicle_id] || []).push(f); });
    el.innerHTML = `
    ${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}
    <div class="dp-bar"><span class="dp-title"><b>Fault register</b> <span class="muted">every fault, who is accountable and what was done</span></span></div>
    <div class="tiles dash">
      <div class="tile ${open.length ? 'warn' : 'good'}"><b>${open.length}</b><span>Open faults</span></div>
      <div class="tile ${major ? 'bad' : 'good'}"><b>${major}</b><span>Unfit (major)</span></div>
      <div class="tile ${notChecked.length ? 'warn' : 'good'}"><b>${notChecked.length}</b><span>Not checked today</span></div>
      <div class="tile ${oldest >= 14 ? 'bad' : oldest >= 7 ? 'warn' : 'good'}"><b>${oldest}d</b><span>Oldest open fault</span></div>
    </div>
    <div class="row"><button class="btn primary" id="fAdd" type="button">Log a fault</button><button class="btn" id="fCheck" type="button">Daily check</button>
      <button class="btn" id="fXlsx" type="button">Faults to Excel</button>${loading ? '<span class="muted">Loading...</span>' : '<button class="link" id="fReload" type="button">Refresh</button>'}</div>
    <div class="chips">${['Open', 'Closed', 'Not checked today'].map(t => `<button type="button" class="chip${fTab === t ? ' on' : ''}" data-ft="${t}">${t}${t === 'Open' ? ' (' + open.length + ')' : t === 'Not checked today' ? ' (' + notChecked.length + ')' : ''}</button>`).join('')}</div>
    ${fTab === 'Open' && open.length ? `<div class="dp-sysbar"><div class="chips">${['All', 'Major', 'Minor'].map(k => `<button type="button" class="chip${fSev === k ? ' on' : ''}" data-fsev="${k}">${k === 'All' ? 'All severity' : k}</button>`).join('')}</div>
      <div class="chips">${['All', 'Mechanical', 'Human error', 'Accident'].map(k => `<button type="button" class="chip${fCause === k ? ' on' : ''}" data-fcause="${k}">${k === 'All' ? 'All causes' : k}${k === 'All' ? '' : ' (' + open.filter(f => f.cause === k).length + ')'}</button>`).join('')}</div>
      <div class="chips">${['All'].concat(SYS_ORDER.filter(k => sysCount[k])).map(k => `<button type="button" class="chip${fSys === k ? ' on' : ''}" data-fsys="${esc(k)}">${k === 'All' ? 'All systems' : esc(k) + ' (' + sysCount[k].n + (sysCount[k].major ? ', <b class="dp-majn">' + sysCount[k].major + ' major</b>' : '') + ')'}</button>`).join('')}</div></div>` : ''}
    ${fTab === 'Not checked today' ? (notChecked.length ? notChecked.map(v => `<div class="fc"><b>${esc(vlabel(v))}</b> <span class="muted">${esc(kindOf(v))}${v.model ? ' ' + esc(v.model) : ''}</span> <button class="btn" data-chk="${v.id}" type="button">Check</button></div>`).join('') : '<p class="muted">Every vehicle has a check recorded today.</p>')
      : Object.keys(byVeh).length ? Object.keys(byVeh).sort((x, y) => (byVeh[y].some(f => f.severity === 'Major') - byVeh[x].some(f => f.severity === 'Major')) || (Math.max(...byVeh[y].map(faultAge)) - Math.max(...byVeh[x].map(faultAge)))).map(vid => { const v = veh(vid), fl = byVeh[vid].slice().sort((p, q) => (q.severity === 'Major') - (p.severity === 'Major') || faultAge(q) - faultAge(p)), maj = fl.some(f => f.severity === 'Major' && f.status === 'Open'); return `<div class="fc dp-fv ${maj ? 'major' : ''}"><div class="dp-fvh"><h4>${esc(v ? vlabel(v) : 'Vehicle ' + vid)} <span class="muted">${esc(v ? kindOf(v) + (v.model ? ' ' + v.model : '') : '')}</span></h4><span class="dp-fvc">${v && v.status ? chip(v.status, /Operational|Standby/.test(v.status) ? 'good' : /Grounded|workshop|parts/i.test(v.status) ? 'bad' : 'warn') : ''}${maj ? chip('UNFIT', 'bad') : chip(fl.length + ' minor', 'warn')}${v ? safeChip(safeState(v)) : ''}<button class="btn" data-fsafe="${vid}" type="button">Safety kit</button></span></div>
        ${fl.map(f => { const age = faultAge(f), sy = sysOf(f); return `<div class="dp-fault ${f.severity === 'Major' ? 'major' : ''}"><div><div class="dp-ft"><b>${esc(f.item || 'Fault')}</b> ${chip(f.severity, f.severity === 'Major' ? 'bad' : 'warn')} <span class="dp-sys">${esc(sy)}</span>${f.status === 'Open' ? ` <span class="dp-age ${age >= 14 ? 'bad' : age >= 7 ? 'warn' : ''}">${age === 0 ? 'today' : age + ' day' + (age > 1 ? 's' : '') + ' open'}</span>` : ''}</div><div>${esc(f.description) || '<span class="muted">No description</span>'}</div>
          <div class="dp-fmeta"><span class="dp-cause ${f.cause === 'Accident' ? 'bad' : f.cause === 'Human error' ? 'warn' : ''}">${esc(f.cause)}</span>${f.accountable ? `<span>Responsible: <b>${esc(f.accountable)}</b></span>` : (f.cause !== 'Mechanical' && f.status === 'Open' ? '<span class="dp-majn">No one accountable yet</span>' : '')}${f.due_date ? `<span class="dp-due ${f.status === 'Open' && f.due_date < today ? 'bad' : ''}">Do by ${esc(fmtD(f.due_date))}${f.status === 'Open' && f.due_date < today ? ' (overdue)' : ''}</span>` : ''}${f.incident_id ? `<button class="link" data-finc="${f.incident_id}" type="button">Incident #${f.incident_id}</button>` : ''}</div>${f.action ? `<div class="dp-fact"><b>Action:</b> ${esc(f.action)}</div>` : (f.status === 'Open' ? '<div class="muted">No action recorded yet</div>' : '')}<div class="muted">Reported ${esc(shortDate(f.reported_date))}${f.reported_by ? ' by ' + esc(f.reported_by) : ''}${f.status === 'Closed' ? ` \u00b7 closed ${esc(shortDate(f.closed_date))}${f.closed_note ? ': ' + esc(f.closed_note) : ''}` : ''}</div></div>
        <div class="row">${f.status === 'Open' ? `<button class="btn" data-fedit="${f.id}" type="button">Update</button>${!f.incident_id && f.cause !== 'Mechanical' ? `<button class="btn" data-frinc="${f.id}" type="button">Report incident</button>` : ''}<button class="btn" data-sev="${f.id}" type="button">${f.severity === 'Major' ? 'Make minor' : 'Make major'}</button><button class="btn primary" data-close="${f.id}" type="button">Close</button>` : `<button class="btn" data-reopen="${f.id}" type="button">Reopen</button>`}<button class="btn danger" data-fdel="${f.id}" type="button">Delete</button></div></div>`; }).join('')}</div>`; }).join('')
      : `<p class="muted">${loading ? 'Loading...' : fTab === 'Open' ? (base.length ? 'No faults match this filter.' : 'No open faults.') : 'No closed faults yet.'}</p>`}`;
    $('#fAdd').onclick = () => openFault(null);
    $('#fCheck').onclick = () => openCheck(null);
    $('#fXlsx').onclick = () => act(excelFaults);
    const rl = $('#fReload'); if (rl) rl.onclick = () => loadAll(false);
    $$('[data-ft]', el).forEach(b => b.onclick = () => { fTab = b.dataset.ft; paintFaults(); });
    $$('[data-fsev]', el).forEach(b => b.onclick = () => { fSev = b.dataset.fsev; paintFaults(); });
    $$('[data-fcause]', el).forEach(b => b.onclick = () => { fCause = b.dataset.fcause; paintFaults(); });
    $$('[data-fedit]', el).forEach(b => b.onclick = () => openFault(P.faults.find(x => x.id === b.dataset.fedit)));
    $$('[data-finc]', el).forEach(b => b.onclick = () => { const i = (P.incs || []).find(x => x.id === +b.dataset.finc); if (i) openIncident(i); else toast('Incident not found'); });
    $$('[data-frinc]', el).forEach(b => b.onclick = () => { const f = P.faults.find(x => x.id === b.dataset.frinc); if (f) openIncident(null, { fault_id: f.id, vehicle_id: f.vehicle_id, driver_name: f.accountable, what_happened: [f.item, f.description].filter(Boolean).join(': '), kind: 'Asset damaged' }); });
    $$('[data-fsys]', el).forEach(b => b.onclick = () => { fSys = b.dataset.fsys; paintFaults(); });
    $$('[data-fsafe]', el).forEach(b => b.onclick = () => openSafety(b.dataset.fsafe));
    $$('[data-chk]', el).forEach(b => b.onclick = () => openCheck(b.dataset.chk));
    const guard = fn => id => { if (!canEdit()) return toast('Your role cannot edit faults.'); act(async () => { await fn(id); await loadAll(true); }); };
    const upd = (id, body) => api('PATCH', 'vehicle_faults?id=eq.' + id, body);
    $$('[data-sev]', el).forEach(b => b.onclick = () => guard(id => { const f = P.faults.find(x => x.id === id); return upd(id, { severity: f.severity === 'Major' ? 'Minor' : 'Major' }); })(b.dataset.sev));
    $$('[data-close]', el).forEach(b => b.onclick = () => { if (!canEdit()) return toast('Your role cannot edit faults.'); const note = prompt('How was it fixed? (optional)', '') ; if (note === null) return; act(async () => { await upd(b.dataset.close, { status: 'Closed', closed_date: todayISO(), closed_note: note.trim() }); await loadAll(true); }, 'Fault closed'); });
    $$('[data-reopen]', el).forEach(b => b.onclick = () => guard(id => upd(id, { status: 'Open', closed_date: null, closed_note: '' }))(b.dataset.reopen));
    $$('[data-fdel]', el).forEach(b => b.onclick = () => { if (!confirm('Delete this fault?')) return; guard(id => api('DELETE', 'vehicle_faults?id=eq.' + id))(b.dataset.fdel); });
  }
  function openFault(f, pre) {
    if (!canEdit()) return toast('Your role cannot log faults.');
    const a = f || Object.assign({ cause: 'Mechanical', severity: 'Minor', reported_date: todayISO() }, pre || {});
    openModal(`<h3>${f ? 'Update fault' : 'Log a fault'}</h3><div class="grid">
      <label class="span2">Vehicle<select id="lVeh">${vehOptions(a.vehicle_id || '', ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'])}</select></label>
      <label>Part or item<input id="lItem" list="lItems" value="${esc(a.item || '')}" placeholder="Brake lights, Tyres, Engine"><datalist id="lItems">${CHECK_ITEMS.map(i => `<option value="${esc(i)}">`).join('')}</datalist></label>
      <label>Severity<select id="lSev">${['Minor', 'Major'].map(o => `<option${a.severity === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label>
      <label class="span2">What is wrong<input id="lDesc" value="${esc(a.description || '')}" placeholder="Describe the problem"></label>
      <label>Cause<select id="lCause">${['Mechanical', 'Human error', 'Accident'].map(o => `<option${a.cause === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label>
      <label>Date<input id="lDate" type="date" value="${esc(a.reported_date || todayISO())}"></label>
      <label>Accountable (who is responsible)<input id="lAcc" list="lAccL" value="${esc(a.accountable || '')}" placeholder="Type any name: driver, mechanic, supplier" autocomplete="off"><datalist id="lAccL">${[...new Set(P.drivers.map(d => d.name).concat(P.faults.map(x => x.accountable)).filter(Boolean))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
      <label>Reported by<input id="lBy" value="${esc(a.reported_by || who())}" placeholder="Name of who found it"></label>
      <label>Do by<input id="lDue" type="date" value="${esc(a.due_date || '')}"></label>
      <label class="span2">Action taken or planned<input id="lAct" value="${esc(a.action || '')}" placeholder="Sent to workshop, parts ordered, driver warned"></label></div>
      <div class="muted">Major means the vehicle must not go out until it is fixed. Human error or accident? Save and report incident opens the incident form with this filled in.</div>
      <div class="row"><button class="btn primary" id="lOk" type="button">${f ? 'Save changes' : 'Save fault'}</button><button class="btn" id="lInc" type="button"${a.cause === 'Mechanical' ? ' hidden' : ''}>${f && f.incident_id ? 'Save and open incident' : 'Save and report incident'}</button><button class="btn" id="lNo" type="button">Cancel</button></div>`);
    $('#lNo').onclick = closeModal;
    $('#lCause').onchange = () => { $('#lInc').hidden = $('#lCause').value === 'Mechanical'; };
    const save = goInc => {
      const vid = $('#lVeh').value, item = $('#lItem').value.trim(), desc = $('#lDesc').value.trim();
      if (!vid) return toast('Choose a vehicle'); if (!item && !desc) return toast('Say what is wrong');
      const body = { vehicle_id: vid, item, description: desc, severity: $('#lSev').value, reported_date: $('#lDate').value || todayISO(), cause: $('#lCause').value, accountable: $('#lAcc').value.replace(/\s+/g, ' ').trim(), reported_by: $('#lBy').value.replace(/\s+/g, ' ').trim(), due_date: $('#lDue').value || null, action: $('#lAct').value.trim() };
      act(async () => {
        let fid = f ? f.id : null;
        if (f) await api('PATCH', 'vehicle_faults?id=eq.' + f.id, body);
        else { const r = await api('POST', 'vehicle_faults', Object.assign(body, { reported_by: body.reported_by || who() })); fid = Array.isArray(r) ? r[0].id : r.id; }
        closeModal(); await loadAll(true);
        if (goInc) { const inc = f && f.incident_id ? (P.incs || []).find(x => x.id === f.incident_id) : null; openIncident(inc || null, { fault_id: fid, vehicle_id: vid, driver_name: body.accountable, what_happened: [item, desc].filter(Boolean).join(': '), kind: 'Asset damaged' }); }
      }, 'Fault saved');
    };
    $('#lOk').onclick = () => save(false); $('#lInc').onclick = () => save(true);
  }

  /* ---------- print and Excel ---------- */
  function dayRows() {
    const am = absMap();
    const rows = plansSorted().map(a => {
      const v = veh(a.vehicle_id), t = veh(a.trailer_id), ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id);
      return { vehicle: v ? vlabel(v) : (a.activity || ''), kind: v ? kindOf(v) : '', model: v ? v.model || '' : '', trailer: t ? vlabel(t) : '', ds: ds ? ds.name : '', ns: ns ? ns.name : '', cat: a.category, act: a.activity || '', from: a.origin || '', to: a.destination || '', km: a.km == null ? '' : a.km, status: a.status || 'Planned', fit: v ? fitness(v, date).txt : '', ref: a.request_ref || '', by: a.requested_by || '', notes: a.notes || '' };
    });
    const people = secDrivers().map(d => {
      const ab = am[d.id], ass = secPlan().filter(x => x.driver_ds_id === d.id || x.driver_ns_id === d.id).map(x => { const v = veh(x.vehicle_id); return (v ? vlabel(v) : x.activity || x.category) + (x.driver_ds_id === d.id ? ' (day)' : ' (night)'); }).join(', ');
      return { name: d.name, status: ab ? ab.status : 'Available', assigned: ass };
    });
    return { rows, people, faults: P.faults.filter(f => f.status === 'Open') };
  }
  /* ---------- confirm trips ---------- */
  function confirmOne(id) {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    act(async () => { await api('PATCH', 'day_plan?id=eq.' + id, { status: 'Confirmed' }); await loadAll(true); }, 'Confirmed');
  }
  function confirmAll() {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    const todo = secPlan().filter(a => a.status !== 'Confirmed');
    if (!todo.length) return toast('Nothing to confirm.');
    act(async () => { await api('PATCH', 'day_plan?id=in.(' + todo.map(a => a.id).join(',') + ')', { status: 'Confirmed' }); await loadAll(true); }, todo.length + ' confirmed in ' + secTitle());
  }

  /* ---------- driver log (confirmed days, continuous) ---------- */
  let LOG = { from: '', to: '', all: false, rows: [] };
  async function logLoad() {
    const f = $('#lgFrom').value, t = $('#lgTo').value; if (!f || !t) return;
    LOG.from = f; LOG.to = t; LOG.all = $('#lgAll').checked;
    const rows = await get('day_plan?select=*&order=plan_date,id&plan_date=gte.' + f + '&plan_date=lte.' + t + (LOG.all ? '' : '&status=eq.Confirmed'));
    LOG.rows = rows; paintLog();
  }
  function logRows() {
    return LOG.rows.map(a => { const v = veh(a.vehicle_id), t = veh(a.trailer_id), ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id);
      return { date: a.plan_date, vehicle: v ? vlabel(v) : (a.activity || ''), trailer: t ? vlabel(t) : '', ds: ds ? ds.name : '', ns: ns ? ns.name : '', trip: [a.activity, [a.origin, a.destination].filter(Boolean).join(' \u2192 ')].filter(Boolean).join(': '), km: a.km == null ? '' : a.km, status: a.status || 'Planned' }; });
  }
  function paintLog() {
    const r = logRows(), el = $('#lgOut'); if (!el) return;
    const km = r.reduce((s, x) => s + (+x.km || 0), 0);
    el.innerHTML = r.length ? `<div class="muted">${r.length} entries${km ? ', ' + km + ' km' : ''}</div><div class="dp-wrap"><table class="mini"><thead><tr><th>Date</th><th>Vehicle</th><th>Day</th><th>Night</th><th>Trip</th><th>Km</th>${LOG.all ? '<th></th>' : ''}</tr></thead><tbody>${r.map(x => `<tr><td>${esc(shortDate(x.date))}</td><td>${esc(x.vehicle)}${x.trailer ? '<div class="muted">+ ' + esc(x.trailer) + '</div>' : ''}</td><td>${esc(x.ds)}</td><td>${esc(x.ns)}</td><td>${esc(x.trip)}</td><td>${esc(x.km)}</td>${LOG.all ? `<td>${x.status === 'Confirmed' ? '&#9989;' : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing confirmed in this period.</p>';
  }
  function openLog() {
    const today = todayISO();
    openModal(`<h3>Driver log</h3><div class="muted">Who drove which vehicle, day and night, from confirmed plans.</div>
      <div class="grid"><label>From<input id="lgFrom" type="date" value="${addDays(today, -6)}"></label><label>To<input id="lgTo" type="date" value="${today}"></label>
      <label class="span2"><span><input id="lgAll" type="checkbox"> Include trips not yet confirmed</span></label></div>
      <div class="row"><button class="btn primary" id="lgGo" type="button">Show</button><button class="btn" id="lgX" type="button">Excel</button><button class="btn" id="lgNo" type="button">Close</button></div><div id="lgOut"></div>`);
    $('#lgNo').onclick = closeModal;
    $('#lgGo').onclick = () => act(logLoad);
    $('#lgX').onclick = () => act(async () => { await logLoad(); await excelLog(); });
    act(logLoad);
  }
  // ---- Full backup: every table to one Excel workbook + one JSON file ----
  const BACKUP_TABLES = ['assets', 'drivers', 'faults', 'asset_documents', 'document_types', 'day_plan', 'day_absence', 'vehicle_checks', 'wash_plan', 'doc_log', 'breakdowns', 'incidents', 'sightings', 'action_items', 'safety_equipment', 'site_verifications', 'activity_log'];
  async function backupAll() {
    const btn = $('#hBackup'); if (btn) { btn.disabled = true; btn.textContent = 'Backing up...'; }
    try {
      await loadScript('exceljs.min.js');
      const data = {}, notes = [];
      for (const t of BACKUP_TABLES) {
        const rows = [];
        try {
          for (let off = 0; off < 50000; off += 1000) {
            const part = await api('GET', t + '?select=*&limit=1000&offset=' + off);
            if (!part || !part.length) break;
            rows.push(...part); if (part.length < 1000) break;
          }
          data[t] = rows;
        } catch (e) { notes.push(t + ': ' + e.message); data[t] = []; }
      }
      const wb = new ExcelJS.Workbook(), cell = v => v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 32000) : (typeof v === 'string' ? v.slice(0, 32000) : v);
      const sum = wb.addWorksheet('Summary');
      sum.addRow(['Fleet backup', new Date().toISOString(), who()]).font = { bold: true };
      sum.addRow(['Photos are stored online; the photo columns hold their links.']);
      BACKUP_TABLES.forEach(t => sum.addRow([t, data[t].length + ' rows']));
      notes.forEach(n => sum.addRow(['NOT BACKED UP', n]));
      sum.getColumn(1).width = 28; sum.getColumn(2).width = 40;
      BACKUP_TABLES.forEach(t => {
        const rows = data[t]; if (!rows.length) return;
        const ws = wb.addWorksheet(t.slice(0, 31)), cols = Object.keys(rows[0]);
        ws.addRow(cols).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
        rows.forEach(r => ws.addRow(cols.map(c => cell(r[c]))));
        cols.forEach((c, i) => { ws.getColumn(i + 1).width = Math.min(40, Math.max(10, c.length + 2)); });
      });
      const stamp = todayISO();
      const buf = await wb.xlsx.writeBuffer();
      download('Fleet backup ' + stamp + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      download('Fleet backup ' + stamp + '.json', new Blob([JSON.stringify({ made: new Date().toISOString(), data }, null, 1)], { type: 'application/json' }));
      toast(notes.length ? 'Backup done, but some tables failed: ' + notes.length : 'Backup downloaded (Excel + JSON)');
    } catch (e) { toast('Backup failed: ' + e.message); }
    if (btn) { btn.disabled = false; btn.textContent = 'Backup everything'; }
  }

  async function excelWashLog() {
    await loadScript('exceljs.min.js');
    const rows = (P.wlog || []).slice().sort((a, b) => b.wash_date.localeCompare(a.wash_date)), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Washing log');
    styleSheet(ws, 'Washing log: every wash', 'Printed ' + longDate(todayISO()), ['Date', 'Vehicle', 'Type', 'Recorded by'], [14, 24, 16, 24]);
    addBody(ws, rows.map(r => { const v = veh(r.vehicle_id); return [r.wash_date, vlabel(v), v ? kindOf(v) : '', r.washed_by || '']; }));
    const buf = await wb.xlsx.writeBuffer();
    download('Washing log ' + todayISO() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
  async function excelLog() {
    await loadScript('exceljs.min.js');
    const rows = logRows(), wb = new ExcelJS.Workbook(), sub = shortDate(LOG.from) + ' to ' + shortDate(LOG.to);
    const ws = wb.addWorksheet('Driver log');
    styleSheet(ws, 'Driver log', sub, ['Date', 'Vehicle', 'Trailer', 'Day driver', 'Night driver', 'Trip', 'Km', 'Status'], [12, 20, 14, 18, 18, 40, 9, 12]);
    addBody(ws, rows.map(r => [r.date, r.vehicle, r.trailer, r.ds, r.ns, r.trip, r.km, r.status]));
    const cnt = {}; rows.forEach(r => { if (r.ds) (cnt[r.ds] = cnt[r.ds] || { d: 0, n: 0 }).d++; if (r.ns) (cnt[r.ns] = cnt[r.ns] || { d: 0, n: 0 }).n++; });
    const wp = wb.addWorksheet('Per driver');
    styleSheet(wp, 'Shifts per driver', sub, ['Driver', 'Day shifts', 'Night shifts', 'Total'], [24, 12, 12, 10]);
    addBody(wp, Object.keys(cnt).sort().map(k => [k, cnt[k].d, cnt[k].n, cnt[k].d + cnt[k].n]));
    const buf = await wb.xlsx.writeBuffer();
    download(`Driver log ${LOG.from} to ${LOG.to}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  /* ---------- documents custody log (Papers tab) ---------- */
  const DOCS = ['Carte Rose', 'Controle Technique', 'Insurance', 'Licence / Permit', 'Other'];
  let pQ = '';
  const papers = () => P.papers || [];
  function outNow() {
    const last = {}; papers().slice().reverse().forEach(r => { last[r.vehicle_id + '|' + r.doc] = r; });
    return Object.values(last).filter(r => r.action === 'Given out');
  }
  function paintPapers() {
    const el = $('#view-papers'); if (!el) return;
    const out = outNow(), q = pQ.toLowerCase();
    const hist = papers().filter(r => { const v = veh(r.vehicle_id); return !q || (vlabel(v) + ' ' + r.doc + ' ' + r.person + ' ' + r.action).toLowerCase().includes(q); }).slice(0, 150);
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}
    <div class="row"><button class="btn primary" id="hvAdd" type="button">New trailer handover</button><button class="btn" id="pAdd" type="button">Other document record</button><button class="btn" id="pX" type="button">Excel</button>${loading ? '<span class="muted">Loading...</span>' : '<button class="link" id="pRe" type="button">Refresh</button>'}</div>
    <div class="chips">${['Handover', 'Expiry', 'Custody'].map(t => `<button type="button" class="chip${dTab === t ? ' on' : ''}" data-dt="${t}">${t === 'Handover' ? 'Trailer handovers' + ((P.hand || []).some(h => h.status !== 'Returned') ? ' (' + (P.hand || []).filter(h => h.status !== 'Returned').length + ' out)' : '') : t === 'Expiry' ? 'Expiry dates' : 'Who has the documents'}</button>`).join('')}
    ${dTab === 'Handover' ? paintHandover() : ''}</div>
    ${dTab === 'Expiry' ? `<div class="fc"><h4>Expired and expiring (60 days)</h4>${paintExpiry()}</div>` : ''}
    ${dTab === 'Custody' ? `<div class="fc"><h4>Documents out now (${out.length})</h4>${out.length ? `<div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Vehicle</th><th>Type</th><th>Document</th><th>With</th><th>Since</th><th></th></tr></thead><tbody>${out.map(r => { const v = veh(r.vehicle_id); return `<tr><td><b>${esc(vlabel(v))}</b></td><td>${esc(v ? kindOf(v) : '')}</td><td>${esc(r.doc)}</td><td>${esc(r.person)}</td><td>${esc(shortDate(r.log_date))}</td><td><button class="btn" data-pret="${r.id}" type="button">Returned</button></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">No documents are out.</p>'}</div>
    <div class="fc"><h4>History</h4><input id="pQ" type="search" placeholder="Search vehicle, document or person" value="${esc(pQ)}" style="width:100%">
    ${hist.length ? `<div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Date</th><th>Vehicle</th><th>Document</th><th>Action</th><th>Person</th><th>New expiry</th><th>Note</th></tr></thead><tbody>${hist.map(r => { const v = veh(r.vehicle_id); return `<tr><td>${esc(shortDate(r.log_date))}</td><td>${esc(vlabel(v))}</td><td>${esc(r.doc)}</td><td>${esc(r.action)}</td><td>${esc(r.person)}</td><td>${esc(r.expiry)}</td><td>${esc(r.note)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">Nothing recorded yet.</p>'}</div>` : ''}`;
    $('#pAdd').onclick = () => openPaper(null);
    $('#hvAdd').onclick = () => openHandover();
    bindHandover(el);
    $('#pX').onclick = () => act(excelPapers);
    const re = $('#pRe'); if (re) re.onclick = () => loadAll(false);
    $$('[data-dt]', el).forEach(b => b.onclick = () => { dTab = b.dataset.dt; paintPapers(); });
    $$('[data-dupd]', el).forEach(b => b.onclick = () => openDocUpdate(b.dataset.dupd));
    const pq = $('#pQ'); if (pq) pq.oninput = e => { pQ = e.target.value; const p = e.target.selectionStart; paintPapers(); const n = $('#pQ'); n.focus(); n.setSelectionRange(p, p); };
    $$('[data-pret]', el).forEach(b => b.onclick = () => { const r = papers().find(x => x.id === +b.dataset.pret); if (r) openPaper(r); });
  }
  /* ---------- trailer document handover: which documents were given, with which horse, to whom, with photo evidence ---------- */
  const asList = v => Array.isArray(v) ? v : (typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch (e) { return []; } })() : []);
  const stillOut = h => asList(h.docs_given).filter(d => !asList(h.docs_returned).includes(d));
  function paintHandover() {
    const q = hvQ.toLowerCase(), all = P.hand || [];
    const list = all.filter(h => (hvAll || h.status !== 'Returned') && (!q || (vlabel(veh(h.trailer_id)) + ' ' + vlabel(veh(h.horse_id)) + ' ' + h.driver_name).toLowerCase().includes(q)));
    const out = all.filter(h => h.status !== 'Returned'), noDocs = all.filter(h => asList(h.docs_not_given).length).length;
    return `<div class="tiles dash"><div class="tile ${out.length ? 'warn' : 'good'}"><b>${out.length}</b><span>Handed out, not returned</span></div><div class="tile"><b>${all.length}</b><span>Handovers recorded</span></div><div class="tile ${noDocs ? 'warn' : 'good'}"><b>${noDocs}</b><span>With documents not given</span></div></div>
    <div class="chips"><button type="button" class="chip${hvAll ? '' : ' on'}" data-hvf="out">Not returned (${out.length})</button><button type="button" class="chip${hvAll ? ' on' : ''}" data-hvf="all">All (${all.length})</button><input id="hvQ" type="search" placeholder="Search trailer, horse or driver" value="${esc(hvQ)}" style="flex:1;min-width:160px"></div>
    ${list.length ? list.map(h => { const t = veh(h.trailer_id), ho = veh(h.horse_id), gv = asList(h.docs_given), ng = asList(h.docs_not_given), so = stillOut(h), ph = asList(h.photos);
      return `<div class="fc dp-hv ${h.status === 'Returned' ? 'done' : h.status === 'Returned incomplete' ? 'bad' : 'out'}"><div class="dp-fvh"><h4>${esc(t ? vlabel(t) : 'Trailer')} <span class="muted">with ${ho ? esc(vlabel(ho)) : 'no horse recorded'}</span></h4><span class="dp-fvc">${chip(h.status, h.status === 'Returned' ? 'good' : h.status === 'Out' ? 'warn' : 'bad')}</span></div>
        <div><b>${esc(h.driver_name)}</b> <span class="muted">\u00b7 ${esc(fmtD(h.handover_date))}${h.given_by ? ' \u00b7 given by ' + esc(h.given_by) : ''}</span></div>
        <div class="dp-docs">${gv.map(d => `<span class="dp-dg">&#10003; ${esc(d)}</span>`).join('')}${ng.map(d => `<span class="dp-dn">&#10007; ${esc(d)} not given</span>`).join('')}</div>
        ${h.status === 'Out' ? '' : `<div class="muted">Returned ${esc(fmtD(h.returned_date))}${h.received_by ? ' to ' + esc(h.received_by) : ''}${so.length ? '. <b class="dp-majn">Still with driver: ' + esc(so.join(', ')) + '</b>' : ''}${h.return_note ? ' \u00b7 ' + esc(h.return_note) : ''}</div>`}
        ${h.note ? `<div class="muted">${esc(h.note)}</div>` : ''}
        ${ph.length || asList(h.return_photos).length ? `<div class="dp-thumbs">${ph.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Evidence photo" loading="lazy"></a>`).join('')}${asList(h.return_photos).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Return photo" loading="lazy"></a>`).join('')}</div>` : ''}
        <div class="row">${h.status !== 'Returned' ? `<button class="btn primary" data-hvr="${h.id}" type="button">Documents returned</button>` : ''}<button class="btn" data-hvp="${h.id}" type="button">Print slip</button></div></div>`; }).join('') : `<p class="muted">${all.length ? 'Nothing matches.' : 'No handovers yet. Tap New trailer handover when you give a trailer\u2019s documents to a driver.'}</p>`}`;
  }
  function bindHandover(el) {
    $$('[data-hvf]', el).forEach(b => b.onclick = () => { hvAll = b.dataset.hvf === 'all'; paintPapers(); });
    const q = $('#hvQ', el); if (q) q.oninput = e => { hvQ = e.target.value; const p = e.target.selectionStart; paintPapers(); const n = $('#hvQ'); n.focus(); n.setSelectionRange(p, p); };
    $$('[data-hvr]', el).forEach(b => b.onclick = () => openHandReturn((P.hand || []).find(x => String(x.id) === b.dataset.hvr)));
    $$('[data-hvp]', el).forEach(b => b.onclick = () => printHandover((P.hand || []).find(x => String(x.id) === b.dataset.hvp)));
  }
  function openHandover() {
    const names = docNames(), today = todayISO();
    openModal(`<h3>Trailer document handover</h3><div class="muted">Tick only the documents you are giving. Anything left unticked is recorded as NOT given.</div>
      <div class="grid"><label>Date<input id="hvD" type="date" value="${today}"></label>
      <label>Trailer<select id="hvT">${vehOptions('', ['Trailer'])}</select></label>
      <label>Paired with (horse or truck)<select id="hvH">${vehOptions('', ['Horse', 'Rigid', 'Truck'], true)}</select></label>
      <label>Given to (driver)<input id="hvP" list="hvPl" placeholder="Driver name"><datalist id="hvPl">${P.drivers.map(d => `<option value="${esc(d.name)}">`).join('')}</datalist></label></div>
      <div class="dp-hvdocs" id="hvDocs"></div>
      <div class="row"><button class="btn" id="hvAllT" type="button">Tick all</button><span class="muted" id="hvSum"></span></div>
      <label class="span2">Photo evidence of the documents handed over<input id="hvPh" type="file" accept="image/*" multiple></label>
      <label class="span2">Note<input id="hvN" placeholder="Optional"></label>
      <div class="row"><button class="btn primary" id="hvOk" type="button">Save handover</button><button class="btn" id="hvNo" type="button">Cancel</button></div>`);
    const paintDocs = () => {
      const tid = $('#hvT').value, keep = new Set($$('[data-hd]').filter(c => c.checked).map(c => c.dataset.hd));
      $('#hvDocs').innerHTML = names.map(n => { const rec = (P.adocs || []).find(d => d.asset_id === tid && d.document_type === n), st = !tid ? '' : !rec ? 'no record on file' : rec.expiry_date ? (dIn(rec.expiry_date) < 0 ? 'EXPIRED ' + fmtD(rec.expiry_date) : 'valid to ' + fmtD(rec.expiry_date)) : 'on file';
        return `<label class="chk dp-hd"><input type="checkbox" data-hd="${esc(n)}"${keep.has(n) ? ' checked' : ''}><span><b>${esc(n)}</b><small class="${/EXPIRED/.test(st) ? 'bad' : ''}">${esc(st)}</small></span></label>`; }).join('');
      $$('[data-hd]').forEach(c => c.onchange = sum); sum();
    };
    const sum = () => { const t = $$('[data-hd]'), g = t.filter(c => c.checked).length; $('#hvSum').textContent = g + ' of ' + t.length + ' given' + (g < t.length ? '. Not given: ' + t.filter(c => !c.checked).map(c => c.dataset.hd).join(', ') : ''); };
    $('#hvT').onchange = () => {
      paintDocs(); const tid = $('#hvT').value, d = $('#hvD').value;   // pair from the day plan when this trailer is planned
      const pl = (P.plan || []).concat(P.tom || []).find(a => a.trailer_id === tid && a.vehicle_id);
      if (pl) { if (!$('#hvH').value) $('#hvH').value = pl.vehicle_id; const dr = drv(pl.driver_ds_id) || drv(pl.driver_ns_id); if (dr && !$('#hvP').value) $('#hvP').value = dr.name; }
    };
    paintDocs();
    $('#hvAllT').onclick = () => { const t = $$('[data-hd]'), all = t.every(c => c.checked); t.forEach(c => { c.checked = !all; }); sum(); };
    $('#hvNo').onclick = closeModal;
    $('#hvOk').onclick = () => act(async () => {
      const tid = $('#hvT').value, hid = $('#hvH').value || null, who2 = $('#hvP').value.replace(/\s+/g, ' ').trim();
      if (!tid) throw new Error('Choose the trailer'); if (!who2) throw new Error('Enter who the documents are given to');
      const tick = $$('[data-hd]'), given = tick.filter(c => c.checked).map(c => c.dataset.hd), notGiven = tick.filter(c => !c.checked).map(c => c.dataset.hd);
      if (!given.length && !confirm('No documents are ticked. Save as: no documents given?')) return;
      const files = [...($('#hvPh').files || [])], photos = [];
      if (files.length) toast('Uploading photos...');
      for (const f of files) photos.push(await uploadPhoto(f, 'handover/'));
      const day = $('#hvD').value || todayISO(), ho = veh(hid);
      await api('POST', 'doc_handover', { handover_date: day, trailer_id: tid, horse_id: hid, driver_name: who2, docs_given: given, docs_not_given: notGiven, photos, note: $('#hvN').value.trim(), given_by: who(), status: 'Out' });
      if (given.length) await api('POST', 'doc_log', given.map(doc => ({ vehicle_id: tid, doc, action: 'Given out', person: who2, log_date: day, expiry: '', note: 'Handover' + (ho ? ' with ' + vlabel(ho) : ''), created_by: who() })));
      closeModal(); await loadAll(true);
    }, 'Handover saved');
  }
  function openHandReturn(h) {
    if (!h) return; const gv = stillOut(h), t = veh(h.trailer_id);
    openModal(`<h3>Documents returned</h3><p><b>${esc(t ? vlabel(t) : 'Trailer')}</b> <span class="muted">from ${esc(h.driver_name)}, given ${esc(fmtD(h.handover_date))}</span></p>
      <div class="muted">Tick what came back. Anything unticked stays recorded as still with the driver.</div>
      <div class="dp-hvdocs">${gv.map(n => `<label class="chk dp-hd"><input type="checkbox" data-hrd="${esc(n)}" checked><span><b>${esc(n)}</b></span></label>`).join('') || '<p class="muted">Everything given was already returned.</p>'}</div>
      <div class="grid"><label>Date<input id="hrD" type="date" value="${todayISO()}"></label><label>Received by<input id="hrW" value="${esc(who())}"></label>
      <label class="span2">Photo evidence of what came back<input id="hrPh" type="file" accept="image/*" multiple></label><label class="span2">Note<input id="hrN"></label></div>
      <div class="row"><button class="btn primary" id="hrOk" type="button">Save return</button><button class="btn" id="hrNo" type="button">Cancel</button></div>`);
    $('#hrNo').onclick = closeModal;
    $('#hrOk').onclick = () => act(async () => {
      const back = $$('[data-hrd]').filter(c => c.checked).map(c => c.dataset.hrd); if (!back.length && gv.length) throw new Error('Tick at least one returned document');
      const files = [...($('#hrPh').files || [])], photos = asList(h.return_photos).slice();
      if (files.length) toast('Uploading photos...');
      for (const f of files) photos.push(await uploadPhoto(f, 'handover/'));
      const returned = asList(h.docs_returned).concat(back), left = asList(h.docs_given).filter(d => !returned.includes(d)), day = $('#hrD').value || todayISO();
      await api('PATCH', 'doc_handover?id=eq.' + h.id, { status: left.length ? 'Returned incomplete' : 'Returned', returned_date: day, docs_returned: returned, return_photos: photos, return_note: $('#hrN').value.trim(), received_by: $('#hrW').value.trim() });
      if (back.length) await api('POST', 'doc_log', back.map(doc => ({ vehicle_id: h.trailer_id, doc, action: 'Returned', person: h.driver_name, log_date: day, expiry: '', note: 'Handover return', created_by: who() })));
      closeModal(); await loadAll(true);
    }, 'Return saved');
  }
  function printHandover(h) {
    if (!h) return; const t = veh(h.trailer_id), ho = veh(h.horse_id), gv = asList(h.docs_given), ng = asList(h.docs_not_given), rt = asList(h.docs_returned);
    const root = document.createElement('div'); root.id = 'dpPrint';
    root.innerHTML = `<h1>Trailer document handover</h1><p class="dp-sub">${esc(fmtD(h.handover_date))}</p>
      <table><tbody><tr><th>Trailer</th><td>${esc(t ? vlabel(t) : '')}</td><th>Paired with</th><td>${esc(ho ? vlabel(ho) : '-')}</td></tr><tr><th>Given to</th><td>${esc(h.driver_name)}</td><th>Given by</th><td>${esc(h.given_by || '')}</td></tr></tbody></table>
      <h2>Documents</h2><table><thead><tr><th>Document</th><th>Given to driver</th><th>Returned</th></tr></thead><tbody>${gv.map(d => `<tr><td>${esc(d)}</td><td>YES</td><td>${rt.includes(d) ? 'YES ' + esc(fmtD(h.returned_date)) : (h.status === 'Out' ? '' : 'NOT RETURNED')}</td></tr>`).join('')}${ng.map(d => `<tr><td>${esc(d)}</td><td>NOT GIVEN</td><td>-</td></tr>`).join('')}</tbody></table>
      ${h.note ? `<p>${esc(h.note)}</p>` : ''}
      ${asList(h.photos).length ? `<h2>Photo evidence</h2><div>${asList(h.photos).map(u => `<img class="ph2" src="${esc(u)}" alt="">`).join('')}</div>` : ''}
      <table class="dp-sign"><tbody><tr><td>Given by: ${esc(h.given_by || '')}<br><br>Signature: ______________________</td><td>Received by (driver): ${esc(h.driver_name)}<br><br>Signature: ______________________</td></tr></tbody></table>
      <p class="dp-foot">Printed ${esc(new Date().toLocaleString('en-GB'))}</p>`;
    return printRoot(root);
  }

  function openPaper(ret) {
    const today = todayISO();
    openModal(`<h3>${ret ? 'Documents returned' : 'Record documents'}</h3><div class="grid">
      <label class="span2">Vehicle (truck, light vehicle or trailer)<select id="pVeh">${vehOptions(ret ? ret.vehicle_id : '', ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'])}</select></label>
      <label>What happened<select id="pAct">${['Given out', 'Returned', 'Updated'].map(a => `<option${(ret ? 'Returned' : 'Given out') === a ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
      <label>Date<input id="pDate" type="date" value="${today}"></label>
      <label class="span2">Person (who received or brought them)<input id="pPer" list="pPers" value="${esc(ret ? ret.person : '')}"><datalist id="pPers">${P.drivers.map(d => `<option value="${esc(d.name)}">`).join('')}</datalist></label>
      <div class="span2">${docNames().map(d => `<label class="chk"><input type="checkbox" data-pd="${esc(d)}"${ret && ret.doc === d ? ' checked' : ''}> ${esc(d)}</label>`).join(' ')}</div>
      <label>New expiry (if updated)<input id="pExp" type="date"></label>
      <label>Note<input id="pNote"></label></div>
      <div class="row"><button class="btn primary" id="pOk" type="button">Save</button><button class="btn" id="pNo" type="button">Cancel</button></div>`);
    $('#pNo').onclick = closeModal;
    $('#pOk').onclick = () => act(async () => {
      const vid = $('#pVeh').value, docs = $$('[data-pd]').filter(b => b.checked).map(b => b.dataset.pd);
      if (!vid) throw new Error('Choose a vehicle'); if (!docs.length) throw new Error('Tick at least one document');
      const action = $('#pAct').value, person = $('#pPer').value.trim(); if (!person && action !== 'Updated') throw new Error('Enter the person');
      if (person) { try { localStorage.setItem('dp.name', localStorage.getItem('dp.name') || ''); } catch (e) { /* ignore */ } }
      await api('POST', 'doc_log', docs.map(doc => ({ vehicle_id: vid, doc, action, person, log_date: $('#pDate').value || todayISO(), expiry: $('#pExp').value || '', note: $('#pNote').value.trim(), created_by: who() })));
      closeModal(); await loadAll(true);
    }, 'Saved');
  }
  async function excelPapers() {
    await loadScript('exceljs.min.js');
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Document log');
    styleSheet(ws, 'Document log', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Date', 'Vehicle', 'Type', 'Document', 'Action', 'Person', 'New expiry', 'Note'], [12, 22, 14, 20, 12, 20, 12, 30]);
    addBody(ws, papers().map(r => { const v = veh(r.vehicle_id); return [r.log_date, vlabel(v), v ? kindOf(v) : '', r.doc, r.action, r.person, r.expiry, r.note]; }));
    const wh = wb.addWorksheet('Trailer handovers');
    styleSheet(wh, 'Trailer document handovers', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Date', 'Trailer', 'Horse', 'Given to', 'Documents given', 'NOT given', 'Status', 'Returned on', 'Still with driver', 'Given by', 'Received by', 'Photos'], [12, 18, 18, 18, 36, 28, 18, 12, 26, 16, 16, 8]);
    addBody(wh, (P.hand || []).map(h => [h.handover_date, vlabel(veh(h.trailer_id)), h.horse_id ? vlabel(veh(h.horse_id)) : '', h.driver_name, asList(h.docs_given).join(', '), asList(h.docs_not_given).join(', '), h.status, h.returned_date || '', h.status === 'Returned' ? '' : stillOut(h).join(', '), h.given_by, h.received_by, asList(h.photos).length + asList(h.return_photos).length]));
    const wo = wb.addWorksheet('Out now');
    styleSheet(wo, 'Documents out now', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Vehicle', 'Document', 'With', 'Since'], [22, 20, 20, 12]);
    addBody(wo, outNow().map(r => [vlabel(veh(r.vehicle_id)), r.doc, r.person, r.log_date]));
    const buf = await wb.xlsx.writeBuffer();
    download('Document log ' + todayISO() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  /* ---------- washing schedule and reminders ---------- */
  // Every wash is stored as its own row (wash_log); the schedule's "last washed" is always the latest of them.
  async function logWash(vid, dateISO, on) {
    const d = dateISO || todayISO();
    if (on === false) await api('DELETE', `wash_log?vehicle_id=eq.${vid}&wash_date=eq.${d}`);
    else await api('POST', 'wash_log?on_conflict=vehicle_id,wash_date', { vehicle_id: vid, wash_date: d, washed_by: who() }, 'resolution=merge-duplicates,return=representation');
    const dates = (P.wlog || []).filter(x => x.vehicle_id === vid && x.wash_date !== d).map(x => x.wash_date);
    if (on !== false) dates.push(d);
    const last = dates.sort().pop() || null;
    if ((P.wash || []).some(w => w.vehicle_id === vid)) await api('PATCH', 'wash_plan?vehicle_id=eq.' + vid, { last_washed: last });
  }
  const washDays = vid => (P.wlog || []).filter(x => x.vehicle_id === vid).map(x => x.wash_date);
  // Dispatch washing card: counts first, then only the assets that need action, colour coded.
  let wcAll = false;
  function washCard() {
    const rows = P.vehicles.filter(v => secOfVeh(v) === SEC).map(v => ({ v, i: washInfo(v) })).filter(x => x.i);
    if (!rows.length) return '';
    const st = x => x.i.late > 0 ? 'bad' : x.i.late === 0 ? 'warn' : (x.i.per && x.i.cnt >= x.i.per) ? 'good' : 'info';
    const G = { bad: [], warn: [], info: [], good: [] };
    rows.forEach(x => G[st(x)].push(x));
    Object.keys(G).forEach(k => G[k].sort((a, b) => b.i.late - a.i.late || vlabel(a.v).localeCompare(vlabel(b.v))));
    const target = rows.reduce((n, x) => n + (x.i.per || 0), 0), done = rows.reduce((n, x) => n + (x.i.per ? Math.min(x.i.cnt, x.i.per) : 0), 0);
    const pct = target ? Math.round(done * 100 / target) : 0;
    const LBL = { bad: 'Behind', warn: 'Wash today', info: 'Coming up', good: 'Done this week' };
    const pill = (x, k) => `<span class="wc-pill ${k}"><b>${esc(vlabel(x.v))}</b><small>${esc(kindOf(x.v))}${x.i.per ? ' \u00b7 ' + x.i.cnt + '/' + x.i.per : ''}${k === 'bad' ? ' \u00b7 ' + x.i.late + 'd' : k === 'info' ? ' \u00b7 ' + esc(shortDate(x.i.next)) : ''}</small>${k === 'good' ? '' : `<button type="button" data-wc="${x.v.id}" title="Mark washed today" aria-label="Mark ${esc(vlabel(x.v))} washed today">&#10003;</button>`}</span>`;
    const show = wcAll ? ['bad', 'warn', 'info', 'good'] : ['bad', 'warn'];
    const sect = k => { if (!G[k].length) return ''; const cap = wcAll ? 400 : 24; return `<div class="wc-g"><h5 class="${k}">${LBL[k]} <span>${G[k].length}</span></h5><div class="wc-list">${G[k].slice(0, cap).map(x => pill(x, k)).join('')}${G[k].length > cap ? `<span class="muted">+${G[k].length - cap} more</span>` : ''}</div></div>`; };
    const need = G.bad.length + G.warn.length;
    return `<div class="fc dp-wc">
      <div class="wc-h"><b>Washing</b><span class="muted">${target ? done + ' of ' + target + ' washes this week' : rows.length + ' on schedule'}</span>
        <span class="wc-sum">${['bad', 'warn', 'info', 'good'].map(k => `<span class="wc-c ${k}"><i></i>${G[k].length} ${LBL[k].toLowerCase()}</span>`).join('')}</span></div>
      ${target ? `<div class="wc-bar" role="img" aria-label="${pct}% of this week's washes done"><span style="width:${pct}%"></span></div>` : ''}
      ${need || wcAll ? show.map(sect).join('') : ''}${need ? '' : '<p class="muted">&#10003; Nothing to wash today.</p>'}
      <div class="row"><button class="link" id="wcAll" type="button">${wcAll ? 'Show only what needs washing' : 'Show every asset (' + rows.length + ')'}</button><button class="link" id="wcLog" type="button">Wash log</button></div>
    </div>`;
  }
  function washInfo(v) {
    const w = (P.wash || []).find(x => x.vehicle_id === v.id); if (!w) return null;
    const today = todayISO();
    if (w.per_week) {
      const dow = (new Date(today + 'T00:00:00').getDay() + 6) % 7, wk = addDays(today, -dow);   // Monday = 0
      const cnt = washDays(v.id).filter(d => d >= wk && d <= today).length, left = 7 - dow;   // days left incl. today
      // washes are spread over the week: wash k opens on day round((k-1)*7/per), Monday = 0 (2 a week: Monday, then Friday)
      let late, next;
      if (cnt >= w.per_week) { late = -left; next = addDays(today, left); }                 // target met: next week starts Monday
      else { const open = Math.round(cnt * 7 / w.per_week); late = dow - open; next = addDays(today, open - dow); }
      return { w, next, late, cnt, per: w.per_week };
    }
    const next = w.last_washed ? addDays(w.last_washed, w.every_days) : today;
    const late = Math.round((new Date(today + 'T00:00:00') - new Date(next + 'T00:00:00')) / 864e5);
    return { w, next, late };
  }
  const washEvery = w => w.per_week ? w.per_week + ' a week' : w.every_days + 'd';
  const washNext = i => i.late >= 0 ? chip(i.late ? i.late + 'd behind' : 'Wash today', 'bad') : (i.per && i.cnt >= i.per ? chip('Done this week', 'good') : esc(shortDate(i.next))) + (i.per ? ` <span class="muted">${i.cnt}/${i.per} this week</span>` : '');
  function washDue(sec) {
    return P.vehicles.filter(v => !sec || secOfVeh(v) === sec).map(v => ({ v, i: washInfo(v) })).filter(x => x.i && x.i.late >= 0).map(x => ({ v: x.v, late: x.i.late, w: x.i.w })).sort((a, b) => b.late - a.late);
  }
  function openWash() {
    const vs = P.vehicles.filter(v => !isTrailer(v) || washInfo(v));
    openModal(`<h3>Washing schedule</h3><div class="muted">Set washes a week (for example 2) or every N days. Washes a week wins if both are set. Due vehicles show on the Plan screen and in the WhatsApp text.</div>
      <div class="row"><label>All trucks and light vehicles: <input type="number" id="wkAll" min="1" max="7" value="2" style="width:3.5em"> washes a week</label><button class="btn primary" id="wkApply" type="button">Apply to all</button></div>
      <div class="dp-wrap"><table class="mini"><thead><tr><th>Vehicle</th><th>Washes a week</th><th>Or every (days)</th><th>Last washed</th><th>Next</th><th></th></tr></thead><tbody>
      ${vs.map(v => { const i = washInfo(v); return `<tr><td>${esc(vlabel(v))}</td><td><input type="number" min="1" max="7" style="width:3.8em" data-wk="${v.id}" value="${i && i.w.per_week ? i.w.per_week : ''}" placeholder="-"></td><td><input type="number" min="1" style="width:3.8em" data-wd="${v.id}" value="${i ? i.w.every_days : ''}" placeholder="off"></td><td>${i && i.w.last_washed ? esc(shortDate(i.w.last_washed)) : ''}</td><td>${i ? washNext(i) : ''}</td><td>${i ? `<button class="btn" data-wdone="${v.id}" type="button">Washed today</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div><div class="row"><button class="btn" id="wNo" type="button">Close</button></div>`);
    $('#wNo').onclick = closeModal;
    const rerender = async () => { await loadAll(true); openWash(); };
    $$('[data-wd]').forEach(i => i.onchange = () => act(async () => {
      if (!canEdit()) throw new Error('Your role cannot edit the washing schedule.');
      const id = i.dataset.wd, n = +i.value;
      if (!n) { const w0 = (P.wash || []).find(x => x.vehicle_id === id); if (w0 && w0.per_week) await api('PATCH', 'wash_plan?vehicle_id=eq.' + id, { every_days: 7 }); else await api('DELETE', 'wash_plan?vehicle_id=eq.' + id); }
      else await api('POST', 'wash_plan?on_conflict=vehicle_id', { vehicle_id: id, every_days: n }, 'resolution=merge-duplicates,return=representation');
      await rerender();
    }));
    $$('[data-wk]').forEach(i => i.onchange = () => act(async () => {
      const id = i.dataset.wk, n = Math.min(7, Math.max(0, Math.round(+i.value) || 0));
      await api('POST', 'wash_plan?on_conflict=vehicle_id', { vehicle_id: id, per_week: n || null }, 'resolution=merge-duplicates,return=representation'); await rerender();
    }));
    $('#wkApply').onclick = () => act(async () => {
      const n = Math.min(7, Math.max(1, Math.round(+$('#wkAll').value) || 0)); if (!n) throw new Error('Enter washes a week, for example 2');
      const rows = P.vehicles.filter(v => !isTrailer(v)).map(v => ({ vehicle_id: v.id, per_week: n }));
      await api('POST', 'wash_plan?on_conflict=vehicle_id', rows, 'resolution=merge-duplicates,return=representation'); await rerender();
    }, 'Schedule set for all trucks and light vehicles');
    $$('[data-wdone]').forEach(b => b.onclick = () => act(async () => {
      if (!canEdit()) throw new Error('Your role cannot edit the washing schedule.');
      await logWash(b.dataset.wdone, todayISO()); await rerender();
    }, 'Marked washed'));
  }

  /* the text sent out each day: who goes where, reserved vehicles, standby, who is off or sick */
  function distText(d, plan, am, head, sec) {
    const x = scDay(d, plan, am, sec || SEC), L = [head, ''];
    const line = (a, i) => { const v = veh(a.vehicle_id), t = veh(a.trailer_id), ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id);
      const route = [a.origin, a.destination].filter(Boolean).join(' \u2192 ');
      const o = ['*' + (i + 1) + '. ' + (v ? vlabel(v) : a.activity || a.category) + '*' + (a.status === 'Confirmed' ? ' \u2705' : '') + (v ? ' (' + kindOf(v) + ')' : '') + (t ? ' + ' + vlabel(t) : ''), 'Day: ' + (ds ? ds.name : '-') + ' | Night: ' + (ns ? ns.name : '-')];
      const what = [a.activity, route, a.km != null ? a.km + ' km' : '', a.notes].filter(Boolean).join(', '); if (what) o.push(what);
      if (v) { const f = fitness(v, d); if (f.k === 'bad') o.push('\u26A0 ' + f.txt); }
      return o.join('\n'); };
    const work = x.on.filter(a => a.category !== 'Reserved'), rsv = x.on.filter(a => a.category === 'Reserved');
    L.push('*WHO GOES WHERE*'); if (!work.length) L.push('Nothing planned.'); work.forEach((a, i) => { L.push(line(a, i)); L.push(''); });
    if (rsv.length) { L.push('*RESERVED VEHICLES*'); rsv.forEach((a, i) => { const v = veh(a.vehicle_id), ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id), t = veh(a.trailer_id);
      L.push((i + 1) + '. *' + (v ? vlabel(v) : '-') + '*' + (t ? ' + ' + vlabel(t) : '') + ' for ' + (scWhat(a) === 'Reserved' ? 'operation not stated' : scWhat(a)) + ' | Driver: ' + ([ds && ds.name, ns && ns.name].filter(Boolean).join(' / ') || 'not set')); }); L.push(''); }
    L.push('*STANDBY VEHICLES:* ' + (x.sbV.map(v => v.gcf_no || v.reg).join(', ') || 'none'));
    L.push('*STANDBY DRIVERS:* ' + (x.sbD.map(p => p.name).join(', ') || 'none'));
    ABSENT.forEach(st => { const n = x.offD.filter(p => am[p.id].status === st); if (n.length) L.push('*' + st.toUpperCase() + ':* ' + n.map(p => p.name).join(', ')); });
    if (x.offV.length) L.push('*VEHICLES OUT:* ' + x.offV.map(v => (v.gcf_no || v.reg) + ' (' + scVehOff(v) + ')').join(', '));
    return L.join('\n').trim();
  }
  function waText() {
    let t = distText(date, secPlan(), absMap(), '*' + secTitle().toUpperCase() + ': ' + longDate(date) + '*', SEC);
    const wd = washDue(SEC); if (wd.length) t += '\n\n*Wash due (' + wd.length + '):* ' + wd.slice(0, 15).map(x => x.v.gcf_no || x.v.reg).join(', ') + (wd.length > 15 ? ' +' + (wd.length - 15) + ' more' : '');
    return t;
  }
  function shareWa() {
    if (P.date !== date) return toast('Still loading, try again in a moment.');
    window.open('https://wa.me/?text=' + encodeURIComponent(waText()), '_blank');
  }
  function copyWa() {
    if (P.date !== date) return toast('Still loading, try again in a moment.');
    const t = waText();
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied. Paste into WhatsApp.'), () => { openModal('<h3>Copy this text</h3><textarea id="waT" rows="12" style="width:100%"></textarea><div class="row"><button class="btn" id="waX" type="button">Close</button></div>'); $('#waT').value = t; $('#waT').select(); $('#waX').onclick = closeModal; });
  }
  function printDay() {
    if (P.date !== date) return toast('Still loading, try again in a moment.');
    const { rows, people, faults } = dayRows();
    const away = people.filter(p => p.status !== 'Available'), free = people.filter(p => p.status === 'Available' && !p.assigned);
    const root = document.createElement('div'); root.id = 'dpPrint';
    root.innerHTML = `<h1>${esc(secTitle())}: ${esc(longDate(date))}</h1>
      <h2>Vehicles and drivers</h2>
      <table><thead><tr><th>Vehicle</th><th>Trailer</th><th>Day shift</th><th>Night shift</th><th>Work</th><th>Trip</th><th>Km</th><th>Fitness</th></tr></thead><tbody>
      ${rows.length ? rows.map(r => `<tr><td><b>${esc(r.vehicle)}</b><br>${esc(r.kind)}${r.model ? ' ' + esc(r.model) : ''}</td><td>${esc(r.trailer)}</td><td>${esc(r.ds)}</td><td>${esc(r.ns)}</td><td>${esc(r.cat)}<br>${esc(r.act)}</td><td>${esc([r.from, r.to].filter(Boolean).join(' \u2192 '))}${r.ref ? '<br>Ref ' + esc(r.ref) + (r.by ? ' (' + esc(r.by) + ')' : '') : ''}${r.notes ? '<br>' + esc(r.notes) : ''}</td><td>${esc(r.km)}</td><td>${esc(r.fit)}</td></tr>`).join('') : '<tr><td colspan="8">Nothing planned.</td></tr>'}</tbody></table>
      <h2>People not working</h2>
      <table><thead><tr><th>Driver</th><th>Status</th></tr></thead><tbody>${away.length ? away.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.status)}</td></tr>`).join('') : '<tr><td colspan="2">Everyone available.</td></tr>'}</tbody></table>
      ${free.length ? `<p><b>Available, not assigned:</b> ${esc(free.map(p => p.name).join(', '))}</p>` : ''}
      ${faults.length ? `<h2>Open faults</h2><table><thead><tr><th>Vehicle</th><th>Item</th><th>Severity</th><th>Problem</th><th>Reported</th></tr></thead><tbody>${faults.map(f => `<tr><td>${esc(vlabel(veh(f.vehicle_id)))}</td><td>${esc(f.item)}</td><td>${esc(f.severity)}</td><td>${esc(f.description)}</td><td>${esc(shortDate(f.reported_date))}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="dp-foot">Printed ${esc(new Date().toLocaleString('en-GB'))}</p>`;
    document.body.appendChild(root); document.body.classList.add('dp-printing');
    const done = () => { document.body.classList.remove('dp-printing'); root.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50); setTimeout(done, 60000);
  }
  function loadScript(src) {
    return new Promise((res, rej) => { if ([...document.scripts].some(s => s.src.endsWith(src))) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  }
  const NAVY = 'FF14213D', GOLD = 'FFE9C46A', PALE = 'FFF2F4F8';
  function styleSheet(ws, title, sub, headers, widths) {
    ws.addRow([title]); ws.mergeCells(1, 1, 1, headers.length); ws.getCell('A1').font = { bold: true, size: 15, color: { argb: NAVY } };
    ws.addRow([sub]); ws.mergeCells(2, 1, 2, headers.length); ws.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    ws.addRow([]);
    const h = ws.addRow(headers);
    h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.views = [{ state: 'frozen', ySplit: 4 }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  }
  function addBody(ws, rows) {
    rows.forEach((r, i) => { const row = ws.addRow(r); row.eachCell(c => { c.alignment = { vertical: 'top', wrapText: true }; c.border = { bottom: { style: 'thin', color: { argb: 'FFD9DDE6' } } }; if (i % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALE } }; }); });
  }
  async function excelDay() {
    if (P.date !== date) return toast('Still loading, try again in a moment.');
    await loadScript('exceljs.min.js');
    const { rows, people, faults } = dayRows(), wb = new ExcelJS.Workbook(), sub = longDate(date);
    const ws = wb.addWorksheet('Day plan');
    styleSheet(ws, secTitle(), sub, ['Vehicle', 'Type', 'Model', 'Trailer', 'Day shift', 'Night shift', 'Work', 'What', 'From', 'To', 'Km', 'Fitness', 'Request ref', 'Requested by', 'Notes'], [16, 13, 20, 14, 18, 18, 16, 22, 14, 14, 9, 20, 12, 16, 28]);
    addBody(ws, rows.map(r => [r.vehicle, r.kind, r.model, r.trailer, r.ds, r.ns, r.cat, r.act, r.from, r.to, r.km, r.fit, r.ref, r.by, r.notes]));
    ws.eachRow((row, n) => { if (n > 4) { const c = row.getCell(13); if (/^Unfit/.test(c.value || '')) c.font = { bold: true, color: { argb: 'FFC0392B' } }; else if (c.value === 'Fit') c.font = { color: { argb: 'FF2E7D32' } }; } });
    const wp = wb.addWorksheet('People');
    styleSheet(wp, 'People', sub, ['Driver', 'Status', 'Assigned'], [24, 14, 60]);
    addBody(wp, people.sort((a, b) => (a.status === 'Available') - (b.status === 'Available') || a.name.localeCompare(b.name)).map(p => [p.name, p.status, p.assigned]));
    const wf = wb.addWorksheet('Open faults');
    styleSheet(wf, 'Open faults', sub, ['Vehicle', 'Type', 'Item', 'Severity', 'Problem', 'Cause', 'Accountable', 'Action', 'Do by', 'Incident', 'Reported', 'Reported by'], [16, 14, 22, 10, 44, 14, 18, 34, 12, 10, 12, 16]);
    addBody(wf, faults.map(f => { const v = veh(f.vehicle_id); return [vlabel(v), v ? kindOf(v) : '', f.item, f.severity, f.description, f.cause, f.accountable, f.action, f.due_date, f.incident_id ? '#' + f.incident_id : '', f.reported_date, f.reported_by]; }));
    const buf = await wb.xlsx.writeBuffer();
    download(`${secTitle()} ${date}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
  async function excelFaults() {
    await loadScript('exceljs.min.js');
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Faults');
    styleSheet(ws, 'Vehicle faults', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Vehicle', 'Type', 'Item', 'Severity', 'Problem', 'Cause', 'Accountable', 'Action', 'Do by', 'Incident', 'Reported', 'By', 'Status', 'Closed', 'Closing note'], [16, 14, 22, 10, 44, 14, 18, 34, 12, 10, 12, 14, 9, 12, 30]);
    addBody(ws, P.faults.slice().sort((a, b) => (a.status === 'Open' ? 0 : 1) - (b.status === 'Open' ? 0 : 1)).map(f => { const v = veh(f.vehicle_id); return [vlabel(v), v ? kindOf(v) : '', f.item, f.severity, f.description, f.cause, f.accountable, f.action, f.due_date || '', f.incident_id ? '#' + f.incident_id : '', f.reported_date, f.reported_by, f.status, f.closed_date || '', f.closed_note]; }));
    const buf = await wb.xlsx.writeBuffer();
    download(`Vehicle faults ${todayISO()}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  /* ---------- shared bits for the modules ---------- */
  const dIn = iso => iso ? Math.round((new Date(iso + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 864e5) : null;
  const fmtD = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const docNames = () => (P.dtypes && P.dtypes.length ? P.dtypes.map(d => d.name) : DOCS);
  const expDocs = () => (P.adocs || []).filter(d => d.expiry_date && veh(d.asset_id)).map(d => Object.assign({ left: dIn(d.expiry_date) }, d)).sort((a, b) => a.left - b.left);
  const goto = v => AR.go(v);

  /* ---------- navigation: grouped sidebar on desktop, bottom bar + Menu on phone and tablet ---------- */
  (function buildNav() {
    const nav = $('.tabs'); if (!nav) return;
    const ic = {
      sched: 'M4 5h16v15H4zM4 10h16M8 13h2M12 13h2M8 16h2M12 16h2M9 3v4M15 3v4',
      home: 'M3 11l9-8 9 8v9H3zM9 20v-6h6v6', plan: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4', faults: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
      safety: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12.5l2.5 2.5 4.5-5',
      fleet: 'M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 100-.01M17 19a1.5 1.5 0 100-.01', maint: 'M14.5 6.5a4 4 0 00-5 5L4 17l3 3 5.5-5.5a4 4 0 005-5l-2.5 2.5-2.5-.5-.5-2.5z',
      incidents: 'M12 3l9 16H3zM12 10v4M12 17v.5', papers: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6', actions: 'M4 6l2 2 3-3M12 7h8M4 13l2 2 3-3M12 14h8M4 20h.01M12 20h8',
      reports: 'M7 3h8l4 4v14H7zM14 3v5h5M10 13h6M10 17h6', report: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h4', register: 'M4 5h16M4 10h16M4 15h16M4 20h16', data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
      menu: 'M4 7h16M4 12h16M4 17h16'
    };
    const G = [
      ['', [['home', 'Home'], ['plan', 'Dispatch'], ['sched', 'Schedule']]],
      ['Fleet', [['faults', 'Fault register', 'Faults'], ['safety', 'Safety equipment'], ['fleet', 'Fleet and photos'], ['maint', 'Maintenance'], ['incidents', 'Incidents']]],
      ['Paperwork', [['papers', 'Documents']]],
      ['Work', [['actions', 'Action items'], ['reports', 'Reports'], ['report', 'Management summary']]],
      ['System', [['register', 'Asset register'], ['data', 'Data and sync']]]
    ];
    const MAIN = ['home', 'plan', 'faults', 'papers'];
    const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ic[k]}"/></svg>`;
    let h = '';
    G.forEach(([g, items]) => {
      if (g) h += `<div class="grp">${esc(g)}</div>`;
      items.forEach(([k, t, sh]) => { h += `<button type="button" data-go="${k}" class="${MAIN.includes(k) ? '' : 'sec'}${k === 'home' ? ' on' : ''}">${svg(k)}${sh ? `<span class="lg">${esc(t)}</span><span class="sm">${esc(sh)}</span>` : esc(t)}</button>`; });
    });
    h += `<button type="button" class="menu" id="navMenu" aria-haspopup="dialog">${svg('menu')}Menu</button>`;
    nav.innerHTML = h;
    nav.addEventListener('click', e => { const b = e.target.closest('button[data-go]'); if (b) AR.go(b.dataset.go); });
    const sheet = document.createElement('div'); sheet.id = 'menuSheet'; sheet.hidden = true;
    sheet.innerHTML = `<div class="ms-back"></div><div class="ms-box" role="dialog" aria-label="Menu">${G.map(([g, items]) => `<div class="ms-g">${g ? `<h5>${esc(g)}</h5>` : '<h5>Main</h5>'}<div class="ms-grid">${items.map(([k, t]) => `<button type="button" data-ms="${k}">${svg(k)}<span>${esc(t)}</span></button>`).join('')}</div></div>`).join('')}</div>`;
    document.body.appendChild(sheet);
    const close = () => { sheet.hidden = true; };
    $('#navMenu').onclick = () => { sheet.hidden = !sheet.hidden; };
    sheet.addEventListener('click', e => { if (e.target.classList.contains('ms-back')) return close(); const b = e.target.closest('[data-ms]'); if (b) { close(); AR.go(b.dataset.ms); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    // the Menu button shows as selected when the current view is only in the Menu
    const prev = AR.onView; AR.onView = v => { if (prev) prev(v); $('#navMenu').classList.toggle('on', !MAIN.includes(v)); };
  })();

  /* ---------- assets not seen for a long time ---------- */
  const seenDays = () => +localStorage.getItem('dp.seenDays') || 14;
  let SM = { at: null, m: {} };
  function seenMap() {
    if (SM.at === P.at && SM.k === (P.vehicles.length + ':' + (P.sights || []).length)) return SM.m;
    const m = {}, today = todayISO(), up = (id, d, src) => { if (!id || !d || d > today) return; if (!m[id] || d > m[id].date) m[id] = { date: d, src }; };
    (P.sights || []).forEach(x => up(x.asset_id, x.seen_date, x.source || 'Seen'));
    (P.lastChecks || []).forEach(x => up(x.vehicle_id, x.check_date, 'Daily check'));
    (P.lastPlan || []).forEach(x => { up(x.vehicle_id, x.plan_date, 'Trip'); up(x.trailer_id, x.plan_date, 'Trip'); });
    (P.siteV || []).forEach(x => up(x.asset_id, x.date_sighted, 'Site check'));
    (P.bds || []).forEach(x => up(x.vehicle_id, x.bd_date, 'Breakdown'));
    (P.incs || []).forEach(x => up(x.vehicle_id, x.inc_date, 'Incident'));
    SM = { at: P.at, k: P.vehicles.length + ':' + (P.sights || []).length, m }; return m;
  }
  const lastSeen = v => seenMap()[v.id] || null;
  function unseenList(days) { return P.vehicles.map(v => ({ v, s: lastSeen(v) })).filter(x => !x.s || dIn(x.s.date) <= -days).sort((a, b) => (a.s ? a.s.date : '') < (b.s ? b.s.date : '') ? -1 : 1); }
  const seenTxt = s => s ? (dIn(s.date) === 0 ? 'today' : -dIn(s.date) + ' days ago') + ' (' + s.src + ')' : 'never recorded';

  /* ---------- HOME dashboard ---------- */
  let remAll = false;
  function paintHome() {
    const el = $('#view-home'); if (!el) return;
    const today = todayISO(), docs = expDocs(), expired = docs.filter(d => d.left < 0), soon = docs.filter(d => d.left >= 0 && d.left <= 30);
    const vs = P.vehicles, doneToday = new Set(P.checks.filter(c => c.check_date === today).map(c => c.vehicle_id));
    const unfit = vs.filter(v => openFaults(v.id).some(f => f.severity === 'Major')), defects = vs.filter(v => openFaults(v.id).length && !unfit.includes(v));
    const notChecked = vs.filter(v => !isTrailer(v) && !doneToday.has(v.id));
    const tom = P.tom || [], tomOpen = tom.filter(x => x.status !== 'Confirmed').length;
    const wd = washDue(), bd = (P.bds || []).filter(b => b.status !== 'Fixed'), inc = (P.incs || []).filter(i => i.repair_status !== 'Repaired');
    const out = outNow().filter(r => dIn(r.log_date) <= -3);
    const R = [];
    if (expired.length) R.push(['bad', 'Documents expired', expired.length + ' expired: ' + expired.slice(0, 4).map(d => vlabel(veh(d.asset_id)) + ' ' + d.document_type).join(', ') + (expired.length > 4 ? ' ...' : ''), 'papers']);
    if (soon.length) R.push(['warn', 'Documents expiring in 30 days', soon.length + ': ' + soon.slice(0, 4).map(d => vlabel(veh(d.asset_id)) + ' ' + d.document_type + ' (' + d.left + 'd)').join(', ') + (soon.length > 4 ? ' ...' : ''), 'papers']);
    if (unfit.length) R.push(['bad', 'Unfit vehicles', unfit.map(v => vlabel(v)).join(', '), 'faults']);
    if (!tom.length) R.push(['warn', 'Tomorrow is not planned', 'No assignments for ' + shortDate(addDays(today, 1)), 'plan']);
    else if (tomOpen) R.push(['warn', 'Tomorrow not confirmed', tomOpen + ' of ' + tom.length + ' trips still Planned', 'plan']);
    if (wd.length) R.push(['warn', 'Washing due', wd.slice(0, 6).map(x => vlabel(x.v) + (x.late > 0 ? ' (' + x.late + 'd)' : '')).join(', ') + (wd.length > 6 ? ' ...' : ''), 'maint']);
    if (bd.length) R.push(['bad', 'Open breakdowns', bd.map(b => vlabel(veh(b.vehicle_id))).join(', '), 'maint']);
    if (out.length) R.push(['warn', 'Documents out 3+ days', out.map(r => vlabel(veh(r.vehicle_id)) + ' ' + r.doc + ' with ' + r.person).join('; '), 'papers']);
    if (inc.length) R.push(['warn', 'Damage not repaired', inc.length + ' incident' + (inc.length > 1 ? 's' : ''), 'incidents']);
    const fOver = P.faults.filter(f => f.status === 'Open' && f.due_date && f.due_date < today), fNoAcc = P.faults.filter(f => f.status === 'Open' && f.cause !== 'Mechanical' && !f.accountable);
    if (fOver.length) R.push(['bad', 'Fault actions overdue', fOver.length + ': ' + fOver.slice(0, 4).map(f => vlabel(veh(f.vehicle_id)) + ' ' + (f.item || '')).join(', '), 'faults']);
    if (fNoAcc.length) R.push(['warn', 'Faults with no one accountable', fNoAcc.length + ' human error or accident faults', 'faults']);
    const ai = (P.acts || []).filter(a => a.status !== 'Done'), aiLate = ai.filter(a => a.due_date && a.due_date < today), aiHigh = ai.filter(a => a.priority === 'High');
    if (ai.length) R.unshift([aiLate.length || aiHigh.length ? 'bad' : 'warn', 'Open action items', ai.length + ' open' + (aiLate.length ? ', ' + aiLate.length + ' overdue' : '') + (aiHigh.length ? ', ' + aiHigh.length + ' high priority' : '') + ': ' + ai.slice(0, 3).map(a => (a.driver_name ? a.driver_name + ': ' : '') + a.issue.slice(0, 40)).join('; '), 'actions']);
    const unfitS = vs.filter(v => ['Grounded', 'Awaiting parts', 'In workshop'].includes(v.status)), sMiss = vs.map(v => ({ v, s: safeState(v) })).filter(x => x.s.miss.length || x.s.exp.some(t => /expired/.test(t))), sNone = vs.filter(v => !safeState(v).audited);
    if (unfitS.length) R.push(['warn', 'Vehicles out of service', unfitS.map(v => vlabel(v) + ' (' + v.status + ')').join(', '), 'fleet']);
    if (sMiss.length) R.push(['bad', 'Safety equipment missing or expired', sMiss.slice(0, 4).map(x => vlabel(x.v) + ': ' + x.s.miss.concat(x.s.exp.filter(t => /expired/.test(t))).join(', ')).join('; ') + (sMiss.length > 4 ? ' ...' : ''), 'safety']);
    if (sNone.length && vs.length) R.push(['mute', 'Safety equipment not audited', sNone.length + ' of ' + vs.length + ' vehicles', 'safety']);
    const uns = unseenList(seenDays()); if (uns.length && vs.length) R.push(['warn', 'Not seen for ' + seenDays() + '+ days', uns.length + ' assets: ' + uns.slice(0, 5).map(x => vlabel(x.v) + ' (' + (x.s ? -dIn(x.s.date) + 'd' : 'never') + ')').join(', ') + (uns.length > 5 ? ' ...' : ''), 'fleet:Not seen']);
    if (notChecked.length && vs.length) R.push(['mute', 'Not checked today', notChecked.length + ' vehicles', 'faults']);
    const tile = (go, title, stat, cls) => `<button class="dp-mod ${cls || ''}" data-mod="${go}" type="button"><b>${esc(title)}</b><span>${esc(stat)}</span></button>`;
    const fit = vs.length - unfit.length - defects.length;
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}
    <div class="row"><button class="btn primary" id="hIssue" type="button">+ Log driver issue</button></div>
    <div class="dp-bar"><span class="dp-title"><b>Fleet control</b> <span class="muted">${esc(longDate(today))}</span></span>${loading ? '<span class="muted">Loading...</span>' : '<button class="link" id="hRe" type="button">Refresh</button>'}</div>
    <div class="tiles dash">
      <div class="tile"><b>${vs.length}</b><span>Vehicles</span></div>
      <div class="tile ${unfit.length ? 'bad' : 'good'}"><b>${unfit.length}</b><span>Unfit</span></div>
      <div class="tile ${defects.length ? 'warn' : 'good'}"><b>${defects.length}</b><span>With defects</span></div>
      <div class="tile ${expired.length ? 'bad' : 'good'}"><b>${expired.length}</b><span>Documents expired</span></div>
      <div class="tile ${wd.length ? 'warn' : 'good'}"><b>${wd.length}</b><span>Wash due</span></div>
      <div class="tile ${unseenList(seenDays()).length ? 'warn' : 'good'}"><b>${unseenList(seenDays()).length}</b><span>Not seen ${seenDays()}d+</span></div>
    </div>
    <div class="fc"><h4>Reminders</h4>${R.length ? (remAll ? R : R.slice(0, 6)).map(r => `<button class="dp-rem ${r[0]}" data-mod="${r[3]}" type="button"><b>${esc(r[1])}</b><span>${esc(r[2])}</span></button>`).join('') : '<p class="muted">All clear.</p>'}</div>
    ${R.length > 6 ? `<div class="row"><button class="link" id="hMore" type="button">${remAll ? 'Show fewer reminders' : 'Show all ' + R.length + ' reminders'}</button></div>` : ''}
    <div class="row"><button class="link" id="hBackup" type="button">Backup everything</button></div>`;
    $$('[data-mod]', el).forEach(b => b.onclick = () => { const m = b.dataset.mod.split(':'); if (m[1]) flK = m[1]; goto(m[0]); });
    const r = $('#hRe'); if (r) r.onclick = () => loadAll(false);
    $('#hIssue').onclick = () => openAction(null);
    $('#hBackup').onclick = backupAll;
    const hm = $('#hMore'); if (hm) hm.onclick = () => { remAll = !remAll; paintHome(); };
  }

  /* ---------- Documents: expiry list (data from the register) ---------- */
  let dTab = 'Handover', hvQ = '', hvAll = false;
  function paintExpiry() {
    const docs = expDocs().filter(d => d.left <= 60);
    return docs.length ? `<div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Vehicle</th><th>Document</th><th>Expires</th><th>Status</th><th></th></tr></thead><tbody>${docs.map(d => `<tr><td><b>${esc(vlabel(veh(d.asset_id)))}</b></td><td>${esc(d.document_type)}</td><td>${esc(fmtD(d.expiry_date))}</td><td>${d.left < 0 ? chip('Expired ' + (-d.left) + 'd', 'bad') : chip(d.left + ' days', d.left <= 30 ? 'warn' : 'info')}</td><td><button class="btn" data-dupd="${d.id}" type="button">Update</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing expired or expiring in 60 days.</p>';
  }
  function openDocUpdate(id) {
    const d = (P.adocs || []).find(x => x.id === id); if (!d) return; const v = veh(d.asset_id);
    openModal(`<h3>Update document</h3><p><b>${esc(vlabel(v))}</b> ${esc(d.document_type)}<br><span class="muted">Current expiry ${esc(fmtD(d.expiry_date))}</span></p>
      <div class="grid"><label>New expiry<input id="duE" type="date"></label><label>Certificate no<input id="duC" value="${esc(d.certificate_no || '')}"></label>
      <label>Done by<input id="duP" list="pPers"><datalist id="pPers">${P.drivers.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist></label></div>
      <div class="row"><button class="btn primary" id="duOk" type="button">Save</button><button class="btn" id="duNo" type="button">Cancel</button></div>`);
    $('#duNo').onclick = closeModal;
    $('#duOk').onclick = () => act(async () => {
      const e = $('#duE').value; if (!e) throw new Error('Enter the new expiry date');
      await api('PATCH', 'asset_documents?id=eq.' + id, { expiry_date: e, certificate_no: $('#duC').value.trim() || null });
      await api('POST', 'doc_log', { vehicle_id: d.asset_id, doc: d.document_type, action: 'Updated', person: $('#duP').value.trim(), log_date: todayISO(), expiry: e, note: '', created_by: who() });
      closeModal(); await loadAll(true);
    }, 'Updated');
  }

  /* ---------- Maintenance: washing and breakdowns ---------- */
  let mTab = 'Washing', wlDay = todayISO();
  function paintMaint() {
    const el = $('#view-maint'); if (!el) return;
    const bds = P.bds || [], open = bds.filter(b => b.status !== 'Fixed');
    let body;
    if (mTab === 'Wash log') {
      const day = wlDay, vs = P.vehicles.filter(v => !isTrailer(v) || washDays(v.id).length || washInfo(v));
      const days = Array.from({ length: 14 }, (_, k) => addDays(todayISO(), -k));
      body = `<div class="row"><label>Day washed <input type="date" id="wlD" value="${day}" max="${todayISO()}"></label><span class="muted">Tick every vehicle washed on this day. Past days can be filled in too.</span></div>
        <div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Vehicle</th><th>Washed on ${esc(fmtD(day))}</th><th>Last 14 days</th><th>Total</th></tr></thead><tbody>${vs.map(v => { const ds = washDays(v.id); return `<tr><td><b>${esc(vlabel(v))}</b><div class="muted">${esc(kindOf(v))}</div></td><td><input type="checkbox" data-wl="${v.id}" ${ds.includes(day) ? 'checked' : ''}></td><td>${days.filter(d => ds.includes(d)).length} washes${ds.length ? ', last ' + esc(fmtD(ds.slice().sort().pop())) : ''}</td><td>${ds.length}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="row"><button class="btn" id="wlX" type="button">Excel: every wash</button></div>`;
    } else if (mTab === 'Washing') {
      const sch = P.vehicles.map(v => ({ v, i: washInfo(v) })).filter(x => x.i).sort((a, b) => b.i.late - a.i.late);
      body = `<div class="row"><button class="btn primary" id="mSet" type="button">Set wash schedule</button></div>` + (sch.length ? `<div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Vehicle</th><th>Schedule</th><th>Last washed</th><th>Next</th><th></th></tr></thead><tbody>${sch.map(x => `<tr><td><b>${esc(vlabel(x.v))}</b><div class="muted">${esc(kindOf(x.v))}</div></td><td>${esc(washEvery(x.i.w))}</td><td>${esc(x.i.w.last_washed ? fmtD(x.i.w.last_washed) : 'never')}</td><td>${washNext(x.i)}</td><td><button class="btn" data-wd1="${x.v.id}" type="button">Washed today</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No wash schedule yet. Tap Set wash schedule.</p>');
    } else {
      const list = mTab === 'Open breakdowns' ? open : bds.filter(b => b.status === 'Fixed').slice(0, 100);
      body = `<div class="row"><button class="btn primary" id="bAdd" type="button">Log breakdown</button><button class="btn" id="bX" type="button">Excel</button></div>` + (list.length ? `<div class="dp-wrap"><table class="mini dp-tbl"><thead><tr><th>Date</th><th>Vehicle</th><th>What happened</th><th>Action</th><th>Status</th><th></th></tr></thead><tbody>${list.map(b => `<tr><td>${esc(shortDate(b.bd_date))}</td><td><b>${esc(vlabel(veh(b.vehicle_id)))}</b>${b.location ? '<div class="muted">' + esc(b.location) + '</div>' : ''}${b.driver_name ? '<div class="muted">' + esc(b.driver_name) + '</div>' : ''}</td><td>${esc(b.description)}</td><td>${esc(b.action_taken)}</td><td>${chip(b.status, b.status === 'Fixed' ? 'ok' : b.status === 'In workshop' ? 'warn' : 'bad')}${b.fixed_date ? '<div class="muted">' + esc(shortDate(b.fixed_date)) + '</div>' : ''}</td><td><button class="btn" data-bde="${b.id}" type="button">Update</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">None.</p>');
    }
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}<div class="dp-bar"><span class="dp-title"><b>Maintenance</b></span></div>
      <div class="chips">${['Washing', 'Wash log', 'Open breakdowns (' + open.length + ')', 'Fixed'].map(t => { const k = t.replace(/ \(\d+\)/, ''); return `<button type="button" class="chip${mTab === k ? ' on' : ''}" data-mt="${k}">${t}</button>`; }).join('')}</div>${body}`;
    $$('[data-mt]', el).forEach(b => b.onclick = () => { mTab = b.dataset.mt; paintMaint(); });
    const set = $('#mSet'); if (set) set.onclick = openWash;
    const wlD = $('#wlD'); if (wlD) wlD.onchange = () => { wlDay = wlD.value || todayISO(); paintMaint(); };
    $$('[data-wl]', el).forEach(c => c.onchange = () => act(async () => { await logWash(c.dataset.wl, wlDay, c.checked); await loadAll(true); }, c.checked ? 'Wash recorded' : 'Wash removed'));
    const wlX = $('#wlX'); if (wlX) wlX.onclick = () => act(excelWashLog);
    $$('[data-wd1]', el).forEach(b => b.onclick = () => act(async () => { await logWash(b.dataset.wd1, todayISO()); await loadAll(true); }, 'Marked washed'));
    const add = $('#bAdd'); if (add) add.onclick = () => openBreakdown(null);
    const bx = $('#bX'); if (bx) bx.onclick = () => act(excelBreakdowns);
    $$('[data-bde]', el).forEach(b => b.onclick = () => openBreakdown((P.bds || []).find(x => x.id === +b.dataset.bde)));
  }
  function openBreakdown(b) {
    const a = b || { bd_date: todayISO(), status: 'Reported' };
    openModal(`<h3>${b ? 'Update breakdown' : 'Log breakdown'}</h3><div class="grid">
      <label class="span2">Vehicle<select id="bVeh">${vehOptions(a.vehicle_id || '', ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'])}</select></label>
      <label>Date<input id="bDate" type="date" value="${esc(a.bd_date)}"></label><label>Where<input id="bLoc" value="${esc(a.location || '')}"></label>
      <label>Driver<input id="bDrv" list="bDrvL" value="${esc(a.driver_name || '')}"><datalist id="bDrvL">${P.drivers.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist></label>
      <label>Status<select id="bSt">${['Reported', 'In workshop', 'Fixed'].map(s => `<option${a.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="span2">What happened<input id="bDesc" value="${esc(a.description || '')}" placeholder="Engine overheated, flat tyres, no start"></label>
      <label class="span2">Action taken<input id="bAct" value="${esc(a.action_taken || '')}"></label></div>
      <div class="row"><button class="btn primary" id="bOk" type="button">Save</button><button class="btn" id="bNo" type="button">Cancel</button>${b ? '<button class="btn danger" id="bDel" type="button">Delete</button>' : ''}</div>`);
    $('#bNo').onclick = closeModal;
    if (b) $('#bDel').onclick = () => { if (!confirm('Delete this breakdown?')) return; act(async () => { await api('DELETE', 'breakdowns?id=eq.' + b.id); closeModal(); await loadAll(true); }); };
    $('#bOk').onclick = () => act(async () => {
      const vid = $('#bVeh').value; if (!vid) throw new Error('Choose a vehicle'); const st = $('#bSt').value;
      const body = { vehicle_id: vid, bd_date: $('#bDate').value || todayISO(), location: $('#bLoc').value.trim(), driver_name: $('#bDrv').value.trim(), description: $('#bDesc').value.trim(), action_taken: $('#bAct').value.trim(), status: st, fixed_date: st === 'Fixed' ? (a.fixed_date || todayISO()) : null };
      if (b) await api('PATCH', 'breakdowns?id=eq.' + b.id, body); else await api('POST', 'breakdowns', Object.assign(body, { created_by: who() }));
      closeModal(); await loadAll(true);
    }, 'Saved');
  }
  async function excelBreakdowns() {
    await loadScript('exceljs.min.js');
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Breakdowns');
    styleSheet(ws, 'Breakdowns', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Date', 'Vehicle', 'Type', 'Where', 'Driver', 'What happened', 'Action taken', 'Status', 'Fixed'], [12, 22, 14, 18, 18, 40, 30, 12, 12]);
    addBody(ws, (P.bds || []).map(b => { const v = veh(b.vehicle_id); return [b.bd_date, vlabel(v), v ? kindOf(v) : '', b.location, b.driver_name, b.description, b.action_taken, b.status, b.fixed_date || '']; }));
    const buf = await wb.xlsx.writeBuffer();
    download('Breakdowns ' + todayISO() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  /* ---------- Safety equipment and truck status ---------- */
  const STATUSES = ['Operational', 'Standby', 'Running with defects', 'Grounded', 'Awaiting parts', 'In workshop', 'Not inspected'];
  const STAT_CLS = { 'Operational': 'ok', 'Standby': 'info', 'Running with defects': 'warn', 'Grounded': 'bad', 'Awaiting parts': 'bad', 'In workshop': 'warn', 'Not inspected': 'mute' };
  const SAFETY = [['Fire extinguisher', 1, ['Horse', 'Rigid', 'Truck', 'Light vehicle']], ['Warning triangles', 0, ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer']], ['First aid kit', 1, ['Horse', 'Rigid', 'Truck', 'Light vehicle']], ['Spare wheel', 0, ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer']], ['Jack and wheel spanner', 0, ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer']], ['Wheel chocks', 0, ['Horse', 'Rigid', 'Truck', 'Trailer']], ['Reflective vest', 0, ['Horse', 'Rigid', 'Truck', 'Light vehicle']], ['Reflective tape / markers', 0, ['Horse', 'Rigid', 'Truck', 'Trailer']], ['Torch', 0, ['Horse', 'Rigid', 'Truck']]];
  const safeItems = v => SAFETY.filter(x => x[2].includes(kindOf(v)));
  const safeRows = vid => (P.safety || []).filter(x => x.asset_id === vid);
  function safeState(v) {
    const rows = safeRows(v.id), items = safeItems(v), miss = [], exp = [];
    items.forEach(it => { const r = rows.find(x => x.item === it[0]); if (!r) return; if (r.present === 'No') miss.push(it[0]); else if (r.present === 'Yes' && r.expiry && dIn(r.expiry) < 0) exp.push(it[0] + ' expired'); else if (r.present === 'Yes' && r.expiry && dIn(r.expiry) <= 30) exp.push(it[0] + ' expires ' + fmtD(r.expiry)); });
    const audited = items.length ? items.filter(it => rows.some(x => x.item === it[0])).length : 0;
    return { miss, exp, audited, total: items.length, last: rows.reduce((m, x) => x.checked_date > m ? x.checked_date : m, '') };
  }
  const safeChip = st => !st.audited ? chip('Safety not audited', 'mute') : st.miss.length ? chip('Missing: ' + st.miss.join(', '), 'bad') : st.exp.length ? chip(st.exp[0], 'warn') : st.audited < st.total ? chip('Safety part audited', 'warn') : chip('Safety complete', 'ok');
  /* ---------- safety equipment checklist: one card per vehicle ---------- */
  let sfKind = 'All', sfState = 'All';
  function paintSafety() {
    const el = $('#view-safety'); if (!el) return;
    const vs = P.vehicles.slice().sort((a, b) => vlabel(a).localeCompare(vlabel(b)));
    const info = vs.map(v => ({ v, s: safeState(v), rows: safeRows(v.id), items: safeItems(v) }));
    const gaps = info.filter(x => x.s.miss.length || x.s.exp.length), none = info.filter(x => !x.s.audited), ok = info.filter(x => x.s.audited && !x.s.miss.length && !x.s.exp.length);
    const KINDS = ['All', 'Truck', 'Light vehicle', 'Trailer'], isK = (v, k) => k === 'All' || (k === 'Truck' ? ['Horse', 'Rigid', 'Truck'].includes(kindOf(v)) : kindOf(v) === k);
    const shown = info.filter(x => isK(x.v, sfKind) && (sfState === 'All' || (sfState === 'Gaps' && gaps.includes(x)) || (sfState === 'Not audited' && none.includes(x)) || (sfState === 'Complete' && ok.includes(x))));
    const cell = (x, it) => {
      const r = x.rows.find(y => y.item === it[0]);
      if (!r || !r.present) return { c: 'mute', t: 'Not checked', d: '' };
      if (r.present === 'NA') return { c: 'mute', t: 'N/A', d: '' };
      if (r.present === 'No') return { c: 'bad', t: 'MISSING', d: '' };
      const dl = r.expiry ? dIn(r.expiry) : null;
      if (dl !== null && dl < 0) return { c: 'bad', t: 'EXPIRED', d: fmtD(r.expiry) };
      if (dl !== null && dl <= 30) return { c: 'warn', t: 'Expires in ' + dl + 'd', d: fmtD(r.expiry) };
      return { c: 'good', t: 'Present' + (r.qty ? ' x' + r.qty : ''), d: r.expiry ? 'to ' + fmtD(r.expiry) : '' };
    };
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}
    <div class="dp-bar"><span class="dp-title"><b>Safety equipment checklist</b> <span class="muted">per truck, light vehicle and trailer</span></span></div>
    <div class="tiles dash">
      <div class="tile ${gaps.length ? 'bad' : 'good'}"><b>${gaps.length}</b><span>With missing or expired</span></div>
      <div class="tile ${none.length ? 'warn' : 'good'}"><b>${none.length}</b><span>Not audited yet</span></div>
      <div class="tile good"><b>${ok.length}</b><span>Complete</span></div>
    </div>
    <div class="row"><button class="btn" id="sfX" type="button">Excel checklist</button></div>
    <div class="chips">${KINDS.map(k => `<button type="button" class="chip${sfKind === k ? ' on' : ''}" data-sk="${k}">${k}</button>`).join('')}</div>
    <div class="chips">${['All', 'Gaps', 'Not audited', 'Complete'].map(k => `<button type="button" class="chip${sfState === k ? ' on' : ''}" data-ss="${k}">${k === 'Gaps' ? 'Missing or expired (' + gaps.length + ')' : k === 'Not audited' ? 'Not audited (' + none.length + ')' : k}</button>`).join('')}</div>
    ${shown.length ? shown.map(x => `<div class="fc dp-sf ${x.s.miss.length || x.s.exp.some(t => /expired/.test(t)) ? 'major' : ''}"><div class="dp-fvh"><h4>${esc(vlabel(x.v))} <span class="muted">${esc(kindOf(x.v))}${x.v.model ? ' ' + esc(x.v.model) : ''}</span></h4><span class="dp-fvc">${safeChip(x.s)}<button class="btn primary" data-sfa="${x.v.id}" type="button">Audit</button></span></div>
      <div class="dp-sfg">${x.items.map(it => { const c = cell(x, it); return `<div class="dp-sfi ${c.c}"><i></i><span><b>${esc(it[0])}</b><small>${esc(c.t)}${c.d ? ' \u00b7 ' + esc(c.d) : ''}</small></span></div>`; }).join('')}</div>
      <div class="muted">${x.s.last ? 'Last audited ' + esc(fmtD(x.s.last)) : 'Never audited'}</div></div>`).join('') : '<p class="muted">Nothing matches this filter.</p>'}`;
    $$('[data-sk]', el).forEach(b => b.onclick = () => { sfKind = b.dataset.sk; paintSafety(); });
    $$('[data-ss]', el).forEach(b => b.onclick = () => { sfState = b.dataset.ss; paintSafety(); });
    $$('[data-sfa]', el).forEach(b => b.onclick = () => openSafety(b.dataset.sfa));
    $('#sfX').onclick = () => act(async () => {
      await loadScript('exceljs.min.js');
      const names = SAFETY.map(x => x[0]), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Safety checklist');
      styleSheet(ws, 'Safety equipment checklist', 'Printed ' + longDate(todayISO()), ['Vehicle', 'Type'].concat(names, ['Last audited']), [22, 14].concat(names.map(() => 17), [14]));
      addBody(ws, info.map(x => [vlabel(x.v), kindOf(x.v)].concat(SAFETY.map(it => x.items.includes(it) ? (c => c.t + (c.d ? ' ' + c.d : ''))(cell(x, it)) : '-'), [x.s.last || 'never'])));
      const buf = await wb.xlsx.writeBuffer();
      download('Safety checklist ' + todayISO() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    });
  }

  function openSafety(vid) {
    const v = veh(vid); if (!v) return; const rows = safeRows(vid), items = safeItems(v);
    openModal(`<h3>Safety equipment</h3><p><b>${esc(vlabel(v))}</b> <span class="muted">${esc(kindOf(v))}</span></p>
      <div class="dp-wrap"><table class="mini"><thead><tr><th>Item</th><th>Present</th><th>Qty</th><th>Expiry / service</th></tr></thead><tbody>${items.map(it => { const r = rows.find(x => x.item === it[0]) || {}; return `<tr><td>${esc(it[0])}</td><td><select data-sp="${esc(it[0])}">${['', 'Yes', 'No', 'NA'].map(o => `<option value="${o}"${(r.present || '') === o ? ' selected' : ''}>${o || 'Not checked'}</option>`).join('')}</select></td><td><input type="number" min="0" style="width:3.6em" data-sq="${esc(it[0])}" value="${r.qty == null ? '' : r.qty}"></td><td>${it[1] ? `<input type="date" data-se="${esc(it[0])}" value="${esc(r.expiry || '')}">` : ''}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="row"><button class="btn" id="spAll" type="button">All present</button><button class="btn primary" id="spOk" type="button">Save audit</button><button class="btn" id="spNo" type="button">Cancel</button></div>`);
    $('#spNo').onclick = closeModal;
    $('#spAll').onclick = () => $$('[data-sp]').forEach(s => { if (!s.value) s.value = 'Yes'; });
    $('#spOk').onclick = () => act(async () => {
      const body = []; items.forEach(it => { const p = $(`[data-sp="${CSS.escape(it[0])}"]`).value; if (!p) return; const q = $(`[data-sq="${CSS.escape(it[0])}"]`).value, e = it[1] ? $(`[data-se="${CSS.escape(it[0])}"]`).value : ''; body.push({ asset_id: vid, item: it[0], present: p, qty: q === '' ? null : +q, expiry: e || null, checked_date: todayISO(), checked_by: who() }); });
      if (!body.length) throw new Error('Mark at least one item');
      await api('POST', 'safety_equipment?on_conflict=asset_id,item', body, 'resolution=merge-duplicates,return=representation');
      closeModal(); await loadAll(true);
    }, 'Safety audit saved');
  }

  /* ---------- Action items: driver issues to work later ---------- */
  let aTab = 'Open', aKind = 'All';
  const isTask = a => a.kind === 'My task';
  function paintActions() {
    const el = $('#view-actions'); if (!el) return;
    const every = P.acts || [], today = todayISO(), all = every.filter(a => aKind === 'All' || (aKind === 'My tasks' ? isTask(a) : !isTask(a)));
    const open = all.filter(a => a.status === 'Open'), prog = all.filter(a => a.status === 'In progress'), done = all.filter(a => a.status === 'Done');
    const late = a => a.status !== 'Done' && a.due_date && a.due_date < today;
    const list = (aTab === 'Open' ? open : aTab === 'In progress' ? prog : aTab === 'Done' ? done.slice(0, 150) : all.slice(0, 300)).slice().sort((a, b) => (a.priority === 'High' ? 0 : 1) - (b.priority === 'High' ? 0 : 1) || (a.due_date || '9') .localeCompare(b.due_date || '9'));
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}<div class="dp-bar"><span class="dp-title"><b>Action items</b> <span class="muted">driver issues and my own tasks</span></span></div>
      <div class="row"><button class="btn primary" id="aiTask" type="button">+ My task</button><button class="btn primary" id="aiAdd" type="button">+ Driver issue</button><button class="btn" id="aiX" type="button">Excel</button></div>
      <div class="chips">${['All', 'Driver issues', 'My tasks'].map(k => `<button type="button" class="chip${aKind === k ? ' on' : ''}" data-ak="${k}">${k}${k === 'My tasks' ? ' (' + every.filter(x => isTask(x) && x.status !== 'Done').length + ' open)' : ''}</button>`).join('')}</div>
      <div class="chips">${[['Open', open.length], ['In progress', prog.length], ['Done', done.length], ['All', all.length]].map(t => `<button type="button" class="chip${aTab === t[0] ? ' on' : ''}" data-at="${t[0]}">${t[0]} (${t[1]})</button>`).join('')}</div>
      ${list.length ? list.map(a => { const v = veh(a.vehicle_id); return `<div class="fc ${late(a) ? 'warnbox' : ''}"><h4>${isTask(a) ? esc(a.issue) + ' ' + chip(a.category || 'My task', 'info') : esc(a.driver_name || 'No driver')}${v ? ' · ' + esc(vlabel(v)) : ''} ${chip(a.priority, a.priority === 'High' ? 'bad' : a.priority === 'Low' ? 'mute' : 'info')} ${chip(a.status, a.status === 'Done' ? 'ok' : a.status === 'In progress' ? 'warn' : 'bad')}${late(a) ? ' ' + chip('Overdue', 'bad') : ''}</h4>
        ${isTask(a) ? '' : `<div>${esc(a.issue)}</div>`}<div class="muted">Logged ${esc(fmtD(a.created_date))}${a.due_date ? ' · Due ' + esc(fmtD(a.due_date)) : ''}${a.status !== 'Done' ? ' · ' + (-dIn(a.created_date)) + ' days open' : ''}</div>
        ${(a.updates || []).length ? `<div class="ai-up">${(a.updates || []).slice(-4).map(u => `<div><span class="muted">${esc(fmtD(u.d))}</span> ${esc(u.t)}</div>`).join('')}</div>` : ''}
        ${a.resolution ? `<div><b>Outcome:</b> ${esc(a.resolution)}${a.done_date ? ' <span class="muted">(' + esc(fmtD(a.done_date)) + ')</span>' : ''}</div>` : ''}
        <div class="row">${a.status === 'Open' ? `<button class="btn" data-as="${a.id}" data-to="In progress" type="button">Start</button>` : ''}${a.status !== 'Done' ? `<button class="btn primary" data-as="${a.id}" data-to="Done" type="button">Done</button>` : `<button class="btn" data-as="${a.id}" data-to="Open" type="button">Reopen</button>`}<button class="btn" data-au="${a.id}" type="button">Add update</button><button class="btn" data-ae="${a.id}" type="button">Edit</button></div></div>`; }).join('') : '<p class="muted">Nothing here.</p>'}`;
    $$('[data-at]', el).forEach(b => b.onclick = () => { aTab = b.dataset.at; paintActions(); });
    $$('[data-ak]', el).forEach(b => b.onclick = () => { aKind = b.dataset.ak; paintActions(); });
    $('#aiAdd').onclick = () => openAction(null);
    $('#aiTask').onclick = () => openAction(null, 'My task');
    $$('[data-au]', el).forEach(b => b.onclick = () => act(async () => {
      const a = every.find(x => x.id === +b.dataset.au); const t = prompt('Progress update', ''); if (!t || !t.trim()) return;
      await api('PATCH', 'action_items?id=eq.' + a.id, { updates: (a.updates || []).concat([{ d: todayISO(), t: t.trim(), by: who() }]) });
      await loadAll(true);
    }, 'Update added'));
    $('#aiX').onclick = () => act(excelActions);
    $$('[data-ae]', el).forEach(b => b.onclick = () => openAction((P.acts || []).find(x => x.id === +b.dataset.ae)));
    $$('[data-as]', el).forEach(b => b.onclick = () => act(async () => {
      const to = b.dataset.to, id = +b.dataset.as; let note = null;
      if (to === 'Done') { note = prompt('What was done? (optional)', ''); if (note === null) return; }
      await api('PATCH', 'action_items?id=eq.' + id, to === 'Done' ? { status: 'Done', done_date: todayISO(), resolution: note.trim() } : to === 'Open' ? { status: 'Open', done_date: null } : { status: to });
      await loadAll(true);
    }));
  }
  function openAction(a0, kind0) {
    const a = a0 || { created_date: todayISO(), priority: 'Normal', status: 'Open' }, tk = a0 ? isTask(a0) : kind0 === 'My task';
    const cats = [...new Set((P.acts || []).map(x => x.category).filter(Boolean).concat(['Fleet', 'Safety and OHS', 'Reports', 'Admin', 'Drivers', 'Workshop']))];
    openModal(`<h3>${a0 ? 'Edit action item' : tk ? 'New task for me' : 'Log driver issue'}</h3><div class="grid">
      ${tk ? `<label>Area<input id="aiCat" list="aiCatL" value="${esc(a.category || '')}" placeholder="Fleet, Safety, Reports"><datalist id="aiCatL">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>` : `<label>Driver<input id="aiDrv" list="aiDrvL" value="${esc(a.driver_name || '')}"><datalist id="aiDrvL">${P.drivers.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist></label>`}
      <label>Vehicle (optional)<select id="aiVeh">${vehOptions(a.vehicle_id || '', ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'], true)}</select></label>
      <label class="span2">${tk ? 'Task' : 'Issue'}<input id="aiIssue" value="${esc(a.issue || '')}" placeholder="${tk ? 'What I must do or follow up' : 'What the driver reported or asked for'}"></label>
      <label>Priority<select id="aiPri">${['Low', 'Normal', 'High'].map(p => `<option${a.priority === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Do by<input id="aiDue" type="date" value="${esc(a.due_date || '')}"></label>
      ${a0 ? `<label class="span2">Outcome / notes<input id="aiRes" value="${esc(a.resolution || '')}"></label>` : ''}</div>
      <div class="row"><button class="btn primary" id="aiOk" type="button">Save</button><button class="btn" id="aiNo" type="button">Cancel</button>${a0 ? '<button class="btn danger" id="aiDel" type="button">Delete</button>' : ''}</div>`);
    $('#aiNo').onclick = closeModal;
    if (a0) $('#aiDel').onclick = () => { if (!confirm('Delete this item?')) return; act(async () => { await api('DELETE', 'action_items?id=eq.' + a0.id); closeModal(); await loadAll(true); }); };
    $('#aiOk').onclick = () => act(async () => {
      const issue = $('#aiIssue').value.trim(); if (!issue) throw new Error('Write the issue');
      const body = { driver_name: tk ? '' : $('#aiDrv').value.trim(), category: tk ? $('#aiCat').value.trim() : (a.category || ''), kind: tk ? 'My task' : 'Driver', vehicle_id: $('#aiVeh').value || null, issue, priority: $('#aiPri').value, due_date: $('#aiDue').value || null };
      if (a0) { body.resolution = ($('#aiRes').value || '').trim(); await api('PATCH', 'action_items?id=eq.' + a0.id, body); } else await api('POST', 'action_items', Object.assign(body, { created_date: todayISO(), created_by: who() }));
      closeModal(); await loadAll(true);
    }, 'Saved');
  }
  async function excelActions() {
    await loadScript('exceljs.min.js');
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Action items');
    styleSheet(ws, 'Action items', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Logged', 'Type', 'Area', 'Driver', 'Vehicle', 'Issue or task', 'Priority', 'Status', 'Do by', 'Done', 'Updates', 'Outcome'], [12, 12, 16, 18, 20, 44, 10, 12, 12, 12, 44, 36]);
    addBody(ws, (P.acts || []).map(a => [a.created_date, a.kind === 'My task' ? 'My task' : 'Driver issue', a.category || '', a.driver_name, a.vehicle_id ? vlabel(veh(a.vehicle_id)) : '', a.issue, a.priority, a.status, a.due_date || '', a.done_date || '', (a.updates || []).map(u => fmtD(u.d) + ': ' + u.t).join('\n'), a.resolution]));
    const buf = await wb.xlsx.writeBuffer();
    download('Action items ' + todayISO() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  /* ---------- Incidents: damage with photos ---------- */
  let iTab = 'Not repaired';
  function shrink(file) {
    return new Promise((res, rej) => {
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => { URL.revokeObjectURL(u); b ? res(b) : rej(new Error('Could not read the photo')); }, 'image/jpeg', 0.72); };
      img.onerror = () => rej(new Error('Could not read the photo')); img.src = u;
    });
  }
  async function uploadPhoto(file, prefix) {
    const blob = await shrink(file), name = `${prefix || ''}${todayISO()}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    let tok = SBK;
    if (AR.auth()) { try { await AR.ensureToken(); tok = AR.auth().access; } catch (e) { tok = SBK; } }   // an expired sign-in made uploads fail silently
    const r = await fetch(`${SBU}/storage/v1/object/incident-photos/${name}`, { method: 'POST', headers: { apikey: SBK, Authorization: 'Bearer ' + tok, 'Content-Type': 'image/jpeg' }, body: blob });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error('Photo upload failed (' + r.status + '): ' + (j.message || j.error || 'check your connection and sign in again')); }
    return `${SBU}/storage/v1/object/public/incident-photos/${name}`;
  }
  function paintInc() {
    const el = $('#view-incidents'); if (!el) return;
    const all = P.incs || [], np = all.filter(i => i.repair_status !== 'Repaired');
    const list = iTab === 'All' ? all : iTab === 'Repaired' ? all.filter(i => i.repair_status === 'Repaired') : np;
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}<div class="dp-bar"><span class="dp-title"><b>Incidents and damage</b></span></div>
      <div class="row"><button class="btn primary" id="iAdd" type="button">Report incident</button><button class="btn" id="iX" type="button">Excel</button></div>
      <div class="chips">${['Not repaired', 'Repaired', 'All'].map(t => `<button type="button" class="chip${iTab === t ? ' on' : ''}" data-it="${t}">${t}${t === 'Not repaired' ? ' (' + np.length + ')' : ''}</button>`).join('')}</div>
      ${list.length ? list.map(i => { const v = veh(i.vehicle_id), ph = Array.isArray(i.photos) ? i.photos : []; return `<div class="fc"><h4>${esc(i.kind)}: ${esc(v ? vlabel(v) : i.property_text || 'Property')} ${chip(i.repair_status, i.repair_status === 'Repaired' ? 'ok' : 'bad')}</h4>
        <div class="muted">${esc(fmtD(i.inc_date))}${i.driver_name ? ' · Driver: ' + esc(i.driver_name) : ''}${i.reported_by ? ' · Reported by: ' + esc(i.reported_by) : ''}${v && i.property_text ? ' · ' + esc(i.property_text) : ''}</div>
        ${i.what_happened ? `<div><b>What happened:</b> ${esc(i.what_happened)}</div>` : ''}${i.description ? `<div><b>Damage:</b> ${esc(i.description)}</div>` : ''}${i.est_cost != null ? `<div><b>Estimated cost:</b> ${esc(i.est_cost)}</div>` : ''}${i.submitted_to ? `<div><b>Submitted to:</b> ${esc(i.submitted_to)}</div>` : ''}${i.action_taken ? `<div><b>Action:</b> ${esc(i.action_taken)}</div>` : ''}${i.repaired_date ? `<div class="muted">Repaired ${esc(fmtD(i.repaired_date))}</div>` : ''}
        ${ph.length ? `<div class="dp-photos">${ph.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Damage photo" loading="lazy"></a>`).join('')}</div>` : ''}
        <div class="row"><button class="btn" data-ie="${i.id}" type="button">Update</button></div></div>`; }).join('') : '<p class="muted">Nothing here.</p>'}`;
    $('#iAdd').onclick = () => openIncident(null);
    $('#iX').onclick = () => act(excelIncidents);
    $$('[data-it]', el).forEach(b => b.onclick = () => { iTab = b.dataset.it; paintInc(); });
    $$('[data-ie]', el).forEach(b => b.onclick = () => openIncident((P.incs || []).find(x => x.id === +b.dataset.ie)));
  }
  function openIncident(inc, pre) {
    const a = inc || Object.assign({ inc_date: todayISO(), kind: 'Asset damaged', repair_status: 'Not repaired', photos: [] }, pre || {});
    const linkFault = (pre && pre.fault_id) || null;
    openModal(`<h3>${inc ? 'Update incident' : 'Report incident'}</h3>${linkFault ? '<div class="muted">From the fault you just logged. It will be linked to this report.</div>' : ''}<div class="grid">
      <label>Type<select id="inKind">${['Asset damaged', 'Property damage'].map(k => `<option${a.kind === k ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
      <label>Date<input id="inDate" type="date" value="${esc(a.inc_date)}"></label>
      <label class="span2">Vehicle involved (if any)<select id="inVeh">${vehOptions(a.vehicle_id || '', ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'], true)}</select></label>
      <label class="span2">Asset or property damaged<input id="inProp" value="${esc(a.property_text || '')}" placeholder="Gate, fence, third party car, tank"></label>
      <label>Driver involved<input id="inDrv" list="inDrvL" value="${esc(a.driver_name || '')}"><datalist id="inDrvL">${P.drivers.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist></label>
      <label>Reported by<input id="inRep" value="${esc(a.reported_by || '')}"></label>
      <label class="span2">What happened<input id="inWhat" value="${esc(a.what_happened || '')}"></label>
      <label class="span2">Description of the damage<input id="inDesc" value="${esc(a.description || '')}"></label>
      <label>Estimated cost<input id="inCost" type="number" inputmode="decimal" min="0" step="any" value="${a.est_cost == null ? '' : esc(a.est_cost)}"></label>
      <label>Submitted to<input id="inSub" value="${esc(a.submitted_to || '')}" placeholder="Manager, insurer, police"></label>
      <label class="span2">Action taken<input id="inAct" value="${esc(a.action_taken || '')}"></label>
      <label>Repair status<select id="inSt">${['Not repaired', 'Repaired'].map(s => `<option${a.repair_status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
      <label>Photos<input id="inPh" type="file" accept="image/*" multiple></label></div>
      ${(a.photos || []).length ? `<div class="muted">${a.photos.length} photo${a.photos.length > 1 ? 's' : ''} already saved. New photos are added.</div>` : ''}
      <div class="row"><button class="btn primary" id="inOk" type="button">Save</button><button class="btn" id="inNo" type="button">Cancel</button>${inc ? '<button class="btn danger" id="inDel" type="button">Delete</button>' : ''}</div>`);
    $('#inNo').onclick = closeModal;
    if (inc) $('#inDel').onclick = () => { if (!confirm('Delete this incident?')) return; act(async () => { await api('DELETE', 'incidents?id=eq.' + inc.id); closeModal(); await loadAll(true); }); };
    $('#inOk').onclick = () => act(async () => {
      const vid = $('#inVeh').value || null, prop = $('#inProp').value.trim(), desc = $('#inDesc').value.trim();
      if (!vid && !prop) throw new Error('Say which vehicle or property was damaged'); const what = $('#inWhat').value.trim(); if (!what && !desc) throw new Error('Say what happened');
      const files = [...($('#inPh').files || [])]; const photos = (a.photos || []).slice();
      if (files.length) toast('Uploading photos...');
      for (const f of files) photos.push(await uploadPhoto(f));
      const st = $('#inSt').value;
      const body = { kind: $('#inKind').value, inc_date: $('#inDate').value || todayISO(), vehicle_id: vid, property_text: prop, driver_name: $('#inDrv').value.trim(), description: desc, what_happened: what, reported_by: $('#inRep').value.trim(), est_cost: $('#inCost').value === '' ? null : +$('#inCost').value, submitted_to: $('#inSub').value.trim(), action_taken: $('#inAct').value.trim(), repair_status: st, repaired_date: st === 'Repaired' ? (a.repaired_date || todayISO()) : null, photos };
      if (inc) await api('PATCH', 'incidents?id=eq.' + inc.id, body);
      else {
        const r = await api('POST', 'incidents', Object.assign(body, { created_by: who() })), nid = Array.isArray(r) ? r[0].id : r.id;
        if (linkFault && nid != null) await api('PATCH', 'vehicle_faults?id=eq.' + linkFault, { incident_id: nid });
      }
      if (inc && linkFault) await api('PATCH', 'vehicle_faults?id=eq.' + linkFault, { incident_id: inc.id });
      closeModal(); await loadAll(true);
    }, 'Saved');
  }
  async function excelIncidents() {
    await loadScript('exceljs.min.js');
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Incidents');
    styleSheet(ws, 'Incidents and damage', 'Printed ' + new Date().toLocaleDateString('en-GB'), ['Date', 'Type', 'Vehicle', 'Asset or property', 'Driver involved', 'Reported by', 'What happened', 'Damage', 'Estimated cost', 'Action taken', 'Submitted to', 'Status', 'Repaired', 'Photos'], [12, 16, 20, 22, 16, 16, 36, 36, 12, 30, 18, 14, 12, 50]);
    addBody(ws, (P.incs || []).map(i => { const v = veh(i.vehicle_id); return [i.inc_date, i.kind, v ? vlabel(v) : '', i.property_text, i.driver_name, i.reported_by, i.what_happened, i.description, i.est_cost == null ? '' : i.est_cost, i.action_taken, i.submitted_to, i.repair_status, i.repaired_date || '', (i.photos || []).join('\n')]; }));
    const buf = await wb.xlsx.writeBuffer();
    download('Incidents ' + todayISO() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  /* ---------- FLEET: asset photos ---------- */
  let flQ = '', flK = 'All';
  function paintFleet() {
    const el = $('#view-fleet'); if (!el) return;
    const q = flQ.toLowerCase(), today = todayISO();
    const uns = new Set(unseenList(seenDays()).map(x => x.v.id));
    const list = P.vehicles.filter(v => (flK === 'All' || (flK === 'Not seen' && uns.has(v.id)) || kindOf(v) === flK || (flK === 'Truck' && /Horse|Rigid|Truck/.test(kindOf(v)))) && (!q || (vlabel(v) + ' ' + (v.model || '')).toLowerCase().includes(q)));
    const withPh = P.vehicles.filter(v => v.photo_url).length;
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}<div class="dp-bar"><span class="dp-title"><b>Fleet and photos</b> <span class="muted">${withPh} of ${P.vehicles.length} have a photo${P.at ? ' · updated ' + new Date(P.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}</span></span><button class="link" id="flRe" type="button">${loading ? 'Loading...' : 'Refresh'}</button></div>
      <div class="chips">${['All', 'Truck', 'Light vehicle', 'Trailer', 'Not seen'].map(k => `<button type="button" class="chip${flK === k ? ' on' : ''}" data-fk="${k}">${k}${k === 'Not seen' ? ' (' + uns.size + ')' : ''}</button>`).join('')}</div>
      <label class="muted">Flag assets not seen for <input id="flD" type="number" min="1" style="width:4em" value="${seenDays()}"> days</label>
      <input id="flQ" type="search" placeholder="Search GCF number, plate or model" value="${esc(flQ)}" style="width:100%;margin:6px 0">
      <div class="dp-fleet">${list.map(v => { const f = fitness(v, today); return `<div class="dp-asset"><div class="dp-thumb">${v.photo_url ? `<a href="${esc(v.photo_url)}" target="_blank" rel="noopener"><img src="${esc(v.photo_url)}" alt="" loading="lazy"></a>` : '<span class="muted">No photo yet</span>'}</div>
        <div class="dp-ainfo"><b>${esc(vlabel(v))}</b><div class="muted dp-sub1">${esc(kindOf(v))}${v.model ? ' \u00b7 ' + esc(v.model) : ''}</div><div class="dp-achips">${fitChip(f)}${uns.has(v.id) ? chip('Not seen', 'warn') : ''}${safeChip(safeState(v))}</div>
        <select data-st="${v.id}" aria-label="Status">${STATUSES.map(o => `<option${v.status === o ? ' selected' : ''}>${o}</option>`).join('')}</select>
        <div class="muted dp-sub1">Last seen: ${esc(seenTxt(lastSeen(v)))}</div>
        <div class="dp-abtns"><label class="btn dp-snap">&#128247; Take<input type="file" accept="image/*" capture="environment" data-snap="${v.id}" hidden></label><label class="btn dp-snap">&#128193; Upload<input type="file" accept="image/*" data-snap="${v.id}" hidden></label><button class="btn dp-snap" data-seen="${v.id}" type="button">Seen today</button><button class="btn dp-snap" data-safe="${v.id}" type="button">Safety kit</button><button class="btn dp-snap" data-vrep="${v.id}" type="button">Send report</button></div></div></div>`; }).join('') || '<p class="muted">No vehicles.</p>'}</div>`;
    $$('[data-vrep]', el).forEach(b => b.onclick = () => { RP.vid = b.dataset.vrep; act(() => openSend('hist')); });
    $$('[data-fk]', el).forEach(b => b.onclick = () => { flK = b.dataset.fk; paintFleet(); });
    const fre = $('#flRe'); if (fre) fre.onclick = () => loadAll(false);
    const sq = $('#flQ'); sq.oninput = e => { flQ = e.target.value; const p = e.target.selectionStart; paintFleet(); const n = $('#flQ'); n.focus(); n.setSelectionRange(p, p); };
    const fd = $('#flD'); if (fd) fd.onchange = () => { localStorage.setItem('dp.seenDays', Math.max(1, +fd.value || 14)); paint(); };
    $$('[data-seen]', el).forEach(b => b.onclick = () => act(async () => { await api('POST', 'sightings', { asset_id: b.dataset.seen, seen_date: todayISO(), source: 'Seen on site', created_by: who() }); await loadAll(true); }, 'Marked seen'));
    $$('[data-safe]', el).forEach(b => b.onclick = () => openSafety(b.dataset.safe));
    $$('[data-st]', el).forEach(sel => sel.onchange = () => act(async () => { await api('PATCH', 'assets?id=eq.' + sel.dataset.st, { status: sel.value }); const v = veh(sel.dataset.st); if (v) v.status = sel.value; paint(); }, 'Status saved'));
    $$('[data-snap]', el).forEach(i => i.onchange = () => act(async () => {
      const f = i.files[0]; if (!f) return; toast('Uploading photo...');
      const url = await uploadPhoto(f, 'assets/');
      const saved = await api('PATCH', 'assets?id=eq.' + i.dataset.snap, { photo_url: url }, 'return=representation');
      if (!saved || !saved.length) throw new Error('Photo uploaded but could not be saved on the asset. Sign in again and retry.');
      const v = veh(i.dataset.snap); if (v) { v.photo_url = url; paintFleet(); }
      await api('POST', 'sightings', { asset_id: i.dataset.snap, seen_date: todayISO(), source: 'Photo', created_by: who() }); await loadAll(true);
    }, 'Photo saved'));
  }

  /* ---------- REPORT CENTRE ---------- */
  const RP = { from: addDays(todayISO(), -30), to: todayISO(), date: addDays(todayISO(), 1), vid: '', days: 60, seen: 14, photos: true };
  const RPT = [
    ['fleet', 'Fleet register with photos', 'Every vehicle: type, model, status today, open faults, last wash'],
    ['health', 'Fleet health status', 'Unfit, defects, not checked and fit, grouped'],
    ['faults', 'Open faults', 'All open faults with the vehicle photo'],
    ['docs', 'Document expiry', 'Expired and expiring documents (set the days)'],
    ['docsout', 'Documents out and custody', 'Who holds documents now, and the movement history'],
    ['plan', 'Daily dispatch plan', 'One day: vehicles, day and night drivers, trips, off and sick'],
    ['log', 'Driver log', 'Confirmed trips for a period, with shifts per driver'],
    ['drivers', 'Driver shifts summary', 'Day shifts, night shifts, km and days off per driver'],
    ['absence', 'Off, sick and absent', 'Driver unavailability for a period'],
    ['checks', 'Daily checks log', 'Which vehicles were checked, and the failed items'],
    ['hand', 'Trailer document handovers', 'Which documents were given, with which horse, to whom, and what was not given'],
    ['wash', 'Washing status', 'Wash schedule: last washed, next due, late'],
    ['wlog', 'Washing log (every wash)', 'Each day a vehicle was washed, for a period, with a count per vehicle'],
    ['bd', 'Breakdowns', 'Breakdowns for a period with action and status'],
    ['inc', 'Incidents and damage', 'Damage with photos, action taken, repaired or not'],
    ['safety', 'Safety equipment audit', 'Extinguishers, triangles, first aid, spare wheel: missing or expired per vehicle'],
    ['status', 'Truck status', 'Every vehicle and its status: operational, grounded, in workshop'],
    ['unseen', 'Assets not seen', 'Assets with no sighting, check, trip or photo for a number of days'],
    ['evidence', 'Work summary (evidence)', 'Per day: checks, faults, trips, documents, photos, breakdowns, incidents'],
    ['activity', 'Activity log (evidence)', 'Every action with date, time and who did it. Cannot be edited or deleted'],
    ['actions', 'Action items', 'Driver issues logged in the period: status, who, outcome'],
    ['pack', 'Consolidated fleet report', 'Per vehicle summary, open faults, repairs done, breakdowns and incidents for the period'],
    ['hist', 'Vehicle history', 'Everything on one vehicle: faults, repairs, breakdowns, incidents (choose the vehicle)']
  ];
  const NEED = { fleet: '', health: '', faults: '', docs: 'days', docsout: 'range', plan: 'date', log: 'range', drivers: 'range', absence: 'range', checks: 'range', wash: '', hand: 'range', wlog: 'range', bd: 'range', inc: 'range', hist: 'vid range' };
  function paintReports() {
    const el = $('#view-reports'); if (!el) return;
    const keep = document.activeElement && document.activeElement.id;
    el.innerHTML = `${err ? `<div class="fc warnbox"><b>${esc(err)}</b></div>` : ''}<div class="dp-bar"><span class="dp-title"><b>Report centre</b></span></div>
      <div class="fc"><div class="grid"><label>From<input id="rF" type="date" value="${RP.from}"></label><label>To<input id="rT" type="date" value="${RP.to}"></label>
      <label>Day (daily plan)<input id="rD" type="date" value="${RP.date}"></label><label>Expiry within (days)<input id="rDa" type="number" min="0" value="${RP.days}"></label><label>Not seen for (days)<input id="rSe" type="number" min="1" value="${RP.seen}"></label>
      <label class="span2">Vehicle (history report)<select id="rV">${vehOptions(RP.vid, ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'])}</select></label>
      <label class="span2"><span><input id="rP" type="checkbox"${RP.photos ? ' checked' : ''}> Include asset photos</span></label></div></div>
      ${RPT.map(r => `<div class="fc dp-rpt"><div><b>${esc(r[1])}</b><div class="muted">${esc(r[2])}</div></div><div class="row"><button class="btn primary" data-rp="${r[0]}" type="button">Print / PDF</button><button class="btn" data-rx="${r[0]}" type="button">Excel</button><button class="btn" data-rs="${r[0]}" type="button">Send</button></div></div>`).join('')}`;
    const rd = () => { RP.from = $('#rF').value || RP.from; RP.to = $('#rT').value || RP.to; RP.date = $('#rD').value || RP.date; RP.days = +$('#rDa').value || 0; RP.seen = +$('#rSe').value || 14; RP.vid = $('#rV').value; RP.photos = $('#rP').checked; };
    ['#rF', '#rT', '#rD', '#rDa', '#rSe', '#rV', '#rP'].forEach(s => $(s).onchange = rd);
    $$('[data-rp]', el).forEach(b => b.onclick = () => { rd(); act(() => runReport(b.dataset.rp, 'print')); });
    $$('[data-rx]', el).forEach(b => b.onclick = () => { rd(); act(() => runReport(b.dataset.rx, 'excel')); });
    $$('[data-rs]', el).forEach(b => b.onclick = () => { rd(); act(() => openSend(b.dataset.rs)); });
    if (keep && $('#' + keep)) $('#' + keep).focus();
  }
  const dname = id => { const d = drv(id); return d ? d.name : ''; };
  const rangeLbl = () => shortDate(RP.from) + ' to ' + shortDate(RP.to) + ' ' + RP.to.slice(0, 4);
  const inRange = d => d >= RP.from && d <= RP.to;
  const KORD = ['Horse', 'Rigid', 'Truck', 'Light vehicle', 'Trailer'];
  const vsorted = () => P.vehicles.slice().sort((a, b) => KORD.indexOf(kindOf(a)) - KORD.indexOf(kindOf(b)) || vlabel(a).localeCompare(vlabel(b), undefined, { numeric: true }));
  async function buildReport(id) {
    const today = todayISO(), R = r => ({ vid: r[0], cells: r.slice(1) });
    if (id === 'fleet') return { title: 'Fleet register', sub: 'Status on ' + longDate(today), sections: [{ cols: ['Vehicle', 'Type', 'Model', 'Status today', 'Open faults', 'Last washed'], rows: vsorted().map(v => { const w = washInfo(v); return R([v.id, vlabel(v), kindOf(v), v.model || '', fitness(v, today).txt, openFaults(v.id).length, w && w.w.last_washed ? fmtD(w.w.last_washed) : '']); }) }] };
    if (id === 'health') {
      const g = { 'Unfit': [], 'Fit, with defects': [], 'Not checked': [], 'Fit': [] };
      vsorted().forEach(v => { const f = fitness(v, today); g[f.k === 'bad' ? 'Unfit' : f.k === 'warn' ? 'Fit, with defects' : f.k === 'mute' ? 'Not checked' : 'Fit'].push(R([v.id, vlabel(v), kindOf(v), f.txt, openFaults(v.id).map(x => (x.item || x.description) + (x.severity === 'Major' ? ' (major)' : '')).join('; ')])); });
      return { title: 'Fleet health status', sub: longDate(today), sections: Object.keys(g).map(k => ({ title: k + ' (' + g[k].length + ')', cols: ['Vehicle', 'Type', 'Status', 'Open faults'], rows: g[k] })) };
    }
    if (id === 'faults') { const o = P.faults.filter(f => f.status === 'Open'); return { title: 'Open faults', sub: o.length + ' open on ' + longDate(today), sections: [{ cols: ['Vehicle', 'Type', 'Item', 'Severity', 'Problem', 'Cause', 'Accountable', 'Action', 'Do by', 'Reported', 'Days open'], rows: o.sort((a, b) => (a.severity === 'Major' ? 0 : 1) - (b.severity === 'Major' ? 0 : 1)).map(f => { const v = veh(f.vehicle_id); return R([f.vehicle_id, vlabel(v), v ? kindOf(v) : '', f.item, f.severity, f.description, f.cause, f.accountable, f.action, f.due_date ? fmtD(f.due_date) : '', fmtD(f.reported_date), f.reported_date ? -dIn(f.reported_date) : '']); }) }] }; }
    if (id === 'docs') { const d = expDocs().filter(x => x.left <= RP.days); return { title: 'Document expiry', sub: 'Expired and expiring within ' + RP.days + ' days, from ' + longDate(today), sections: [{ cols: ['Vehicle', 'Type', 'Document', 'Expires', 'Days left'], rows: d.map(x => { const v = veh(x.asset_id); return R([x.asset_id, vlabel(v), v ? kindOf(v) : '', x.document_type, fmtD(x.expiry_date), x.left < 0 ? 'Expired ' + (-x.left) + 'd' : x.left]); }) }] }; }
    if (id === 'docsout') return { title: 'Documents out and custody', sub: rangeLbl(), sections: [{ title: 'Out now', cols: ['Vehicle', 'Document', 'With', 'Since', 'Days out'], rows: outNow().map(r => R([r.vehicle_id, vlabel(veh(r.vehicle_id)), r.doc, r.person, fmtD(r.log_date), -dIn(r.log_date)])) }, { title: 'Movement history', cols: ['Date', 'Vehicle', 'Document', 'Action', 'Person', 'Note'], rows: papers().filter(r => inRange(r.log_date)).map(r => R([r.vehicle_id, fmtD(r.log_date), vlabel(veh(r.vehicle_id)), r.doc, r.action, r.person, r.note])) }] };
    if (id === 'plan') {
      const [pl, ab] = await Promise.all([get('day_plan?select=*&order=id&plan_date=eq.' + RP.date), get('day_absence?select=*&plan_date=eq.' + RP.date)]);
      const mk = (sec, ttl) => ({ title: ttl, cols: ['Vehicle', 'Trailer', 'Day shift', 'Night shift', 'Work', 'Trip', 'Km', 'Status'], rows: pl.filter(a => rowSec(a) === sec).map(a => R([a.vehicle_id, vlabel(veh(a.vehicle_id)), vlabel(veh(a.trailer_id)), dname(a.driver_ds_id), dname(a.driver_ns_id), a.category, [a.activity, [a.origin, a.destination].filter(Boolean).join(' \u2192 ')].filter(Boolean).join(': '), a.km == null ? '' : a.km, a.status || 'Planned'])) });
      return { title: 'Daily dispatch plan', sub: longDate(RP.date), sections: [mk('Trucks', 'Truck dispatch'), mk('Light vehicles', 'LV dispatch'), { title: 'Off, sick, absent', cols: ['Driver', 'Status'], rows: ab.map(a => R([null, dname(a.driver_id), a.status])) }] };
    }
    if (id === 'log' || id === 'drivers') {
      const pl = await get('day_plan?select=*&order=plan_date,id&plan_date=gte.' + RP.from + '&plan_date=lte.' + RP.to + '&status=eq.Confirmed');
      const cnt = {}; pl.forEach(a => { [['driver_ds_id', 'd'], ['driver_ns_id', 'n']].forEach(([k, t]) => { if (a[k]) { const c = cnt[a[k]] = cnt[a[k]] || { d: 0, n: 0, km: 0 }; c[t]++; c.km += +a.km || 0; } }); });
      const per = { title: 'Shifts per driver', cols: ['Driver', 'Day shifts', 'Night shifts', 'Total', 'Km'], rows: Object.keys(cnt).map(k => R([null, dname(k), cnt[k].d, cnt[k].n, cnt[k].d + cnt[k].n, cnt[k].km || ''])) };
      if (id === 'drivers') { const ab = await get('day_absence?select=*&plan_date=gte.' + RP.from + '&plan_date=lte.' + RP.to); const ac = {}; ab.forEach(a => { ac[a.driver_id] = (ac[a.driver_id] || 0) + 1; }); per.cols.push('Days off, sick, absent'); per.rows.forEach((r, i) => { r.cells.push(ac[Object.keys(cnt)[i]] || 0); }); return { title: 'Driver shifts summary', sub: rangeLbl() + ' (confirmed trips)', sections: [per] }; }
      return { title: 'Driver log', sub: rangeLbl() + ' (confirmed trips)', sections: [{ title: 'Who drove what', cols: ['Date', 'Vehicle', 'Trailer', 'Day driver', 'Night driver', 'Trip', 'Km'], rows: pl.map(a => R([a.vehicle_id, fmtD(a.plan_date), vlabel(veh(a.vehicle_id)), vlabel(veh(a.trailer_id)), dname(a.driver_ds_id), dname(a.driver_ns_id), [a.activity, [a.origin, a.destination].filter(Boolean).join(' \u2192 ')].filter(Boolean).join(': '), a.km == null ? '' : a.km])) }, per] };
    }
    if (id === 'absence') { const ab = await get('day_absence?select=*&order=plan_date&plan_date=gte.' + RP.from + '&plan_date=lte.' + RP.to); return { title: 'Off, sick and absent', sub: rangeLbl(), sections: [{ cols: ['Date', 'Driver', 'Status', 'Note'], rows: ab.map(a => R([null, fmtD(a.plan_date), dname(a.driver_id), a.status, a.note || ''])) }] }; }
    if (id === 'checks') {
      const ck = await get('vehicle_checks?select=vehicle_id,check_date,fails,results,checked_by&order=check_date.desc&check_date=gte.' + RP.from + '&check_date=lte.' + RP.to);
      return { title: 'Daily checks log', sub: rangeLbl(), sections: [{ cols: ['Date', 'Vehicle', 'Fails', 'Failed items', 'Checked by'], rows: ck.map(c => R([c.vehicle_id, fmtD(c.check_date), vlabel(veh(c.vehicle_id)), c.fails, Object.keys(c.results || {}).filter(k => c.results[k] === 'F').join(', '), c.checked_by])) }] };
    }
    if (id === 'wash') { const s = P.vehicles.map(v => ({ v, i: washInfo(v) })).filter(x => x.i).sort((a, b) => b.i.late - a.i.late); return { title: 'Washing status', sub: longDate(today), sections: [{ cols: ['Vehicle', 'Type', 'Schedule', 'Last washed', 'Next due', 'Status'], rows: s.map(x => R([x.v.id, vlabel(x.v), kindOf(x.v), washEvery(x.i.w) + (x.i.per ? ' (' + x.i.cnt + ' this week)' : ''), x.i.w.last_washed ? fmtD(x.i.w.last_washed) : 'never', fmtD(x.i.next), x.i.late > 0 ? x.i.late + ' days behind' : x.i.late === 0 ? 'Wash today' : (x.i.per && x.i.cnt >= x.i.per ? 'Done this week' : 'OK')])) }] }; }
    if (id === 'hand') return { title: 'Trailer document handovers', sub: rangeLbl(), sections: [{ cols: ['Date', 'Trailer', 'Horse', 'Given to', 'Documents given', 'NOT given', 'Status', 'Still with driver'], rows: (P.hand || []).filter(h => inRange(h.handover_date)).map(h => R([h.trailer_id, fmtD(h.handover_date), vlabel(veh(h.trailer_id)), h.horse_id ? vlabel(veh(h.horse_id)) : '', h.driver_name, asList(h.docs_given).join(', '), asList(h.docs_not_given).join(', '), h.status, h.status === 'Returned' ? '' : stillOut(h).join(', ')])) }] };
    if (id === 'wlog') {
      const rs = (P.wlog || []).filter(x => inRange(x.wash_date)).sort((a, b) => b.wash_date.localeCompare(a.wash_date)), cnt = {};
      rs.forEach(x => { cnt[x.vehicle_id] = (cnt[x.vehicle_id] || 0) + 1; });
      return { title: 'Washing log', sub: rangeLbl(), sections: [
        { title: 'Washes per vehicle', cols: ['Vehicle', 'Type', 'Washes'], rows: Object.keys(cnt).map(id => R([id, vlabel(veh(id)), kindOf(veh(id) || {}), cnt[id]])) },
        { title: 'Every wash', cols: ['Date', 'Vehicle', 'Recorded by'], rows: rs.map(x => R([x.vehicle_id, fmtD(x.wash_date), vlabel(veh(x.vehicle_id)), x.washed_by || ''])) }] };
    }
    if (id === 'bd') return { title: 'Breakdowns', sub: rangeLbl(), sections: [{ cols: ['Date', 'Vehicle', 'Where', 'Driver', 'What happened', 'Action taken', 'Status'], rows: (P.bds || []).filter(b => inRange(b.bd_date)).map(b => R([b.vehicle_id, fmtD(b.bd_date), vlabel(veh(b.vehicle_id)), b.location, b.driver_name, b.description, b.action_taken, b.status + (b.fixed_date ? ' ' + fmtD(b.fixed_date) : '')])) }] };
    if (id === 'inc') return { title: 'Incidents and damage', sub: rangeLbl(), sections: [{ cols: ['Date', 'Type', 'Vehicle or property', 'Driver involved', 'Reported by', 'What happened', 'Damage', 'Est. cost', 'Action taken', 'Submitted to', 'Status'], imgs: true, rows: (P.incs || []).filter(i => inRange(i.inc_date)).map(i => { const v = veh(i.vehicle_id); return Object.assign(R([i.vehicle_id, fmtD(i.inc_date), i.kind, v ? vlabel(v) + (i.property_text ? ' / ' + i.property_text : '') : i.property_text, i.driver_name, i.reported_by, i.what_happened, i.description, i.est_cost == null ? '' : i.est_cost, i.action_taken, i.submitted_to, i.repair_status + (i.repaired_date ? ' ' + fmtD(i.repaired_date) : '')]), { imgs: Array.isArray(i.photos) ? i.photos : [] }); }) }] };
    if (id === 'status') return { title: 'Vehicle status', sub: longDate(today), sections: STATUSES.map(st => ({ title: st + ' (' + P.vehicles.filter(v => v.status === st).length + ')', cols: ['Vehicle', 'Type', 'Model', 'Open faults'], rows: vsorted().filter(v => v.status === st).map(v => R([v.id, vlabel(v), kindOf(v), v.model || '', openFaults(v.id).length])) })).filter(x => x.rows.length) };
    if (id === 'safety') { const rows = vsorted().map(v => ({ v, s: safeState(v) })); return { title: 'Safety equipment audit', sub: longDate(today), sections: [{ cols: ['Vehicle', 'Type', 'Audited', 'Missing', 'Expired or expiring', 'Last audit'], rows: rows.map(x => R([x.v.id, vlabel(x.v), kindOf(x.v), x.s.audited + ' of ' + x.s.total, x.s.miss.join(', '), x.s.exp.join(', '), x.s.last ? fmtD(x.s.last) : 'never'])) }] }; }
    if (id === 'unseen') { const u = unseenList(RP.seen); return { title: 'Assets not seen', sub: 'No sighting, check, trip or photo for ' + RP.seen + '+ days, as at ' + longDate(today), sections: [{ cols: ['Vehicle', 'Type', 'Last seen', 'Days', 'Source'], rows: u.map(x => R([x.v.id, vlabel(x.v), kindOf(x.v), x.s ? fmtD(x.s.date) : 'never', x.s ? -dIn(x.s.date) : '', x.s ? x.s.src : ''])) }] }; }
    if (id === 'activity' || id === 'evidence') {
      const lg = await get('activity_log?select=*&order=at.desc&at=gte.' + encodeURIComponent(new Date(RP.from + 'T00:00:00').toISOString()) + '&at=lte.' + encodeURIComponent(new Date(RP.to + 'T23:59:59').toISOString()) + '&limit=5000');
      const ld = a => new Date(a); const dk = a => iso2(ld(a)), tm = a => ld(a).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      if (id === 'activity') return { title: 'Activity log', sub: rangeLbl() + ' · ' + lg.length + ' actions · server time stamps, cannot be edited', sections: [{ cols: ['Date', 'Time', 'Who', 'Action', 'Area', 'Vehicle', 'Detail'], rows: lg.map(a => R([null, fmtD(dk(a.at)), tm(a.at), a.actor, a.action, a.entity, a.label, a.detail])) }] };
      const days = {}, bump = (d, k) => { const o = days[d] = days[d] || { chk: 0, fl: 0, flc: 0, pl: 0, cf: 0, ai: 0, aid: 0, doc: 0, bd: 0, inc: 0, ph: 0, tot: 0 }; o[k]++; if (k !== 'tot') o.tot++; };
      lg.forEach(a => { const d = dk(a.at), e = a.entity, add = /^Added/.test(a.action), cl = /"status":"Closed"/.test(a.detail);
        if (e === 'Daily check') bump(d, 'chk'); else if (e === 'Fault') bump(d, add ? 'fl' : cl ? 'flc' : 'tot'); else if (e === 'Dispatch') bump(d, add ? 'pl' : /"status":"Confirmed"/.test(a.detail) ? 'cf' : 'tot');
        else if (e === 'Documents' || e === 'Document expiry') bump(d, 'doc'); else if (e === 'Breakdown') bump(d, 'bd'); else if (e === 'Incident') bump(d, 'inc'); else if (e === 'Action item') bump(d, add ? 'ai' : /"status":"Done"/.test(a.detail) ? 'aid' : 'tot'); else if (e === 'Seen' || /"photo":"yes"/.test(a.detail)) bump(d, 'ph'); else bump(d, 'tot'); });
      const ks = Object.keys(days).sort().reverse(), tot = ks.reduce((t, k) => { Object.keys(days[k]).forEach(x => { t[x] = (t[x] || 0) + days[k][x]; }); return t; }, {});
      return { title: 'Work summary', sub: rangeLbl() + ' · counted from the activity log', sections: [{ cols: ['Date', 'Daily checks', 'Faults logged', 'Faults closed', 'Trips planned', 'Trips confirmed', 'Issues logged', 'Issues resolved', 'Documents', 'Breakdowns', 'Incidents', 'Assets seen or photographed', 'All actions'], rows: ks.map(k => { const o = days[k]; return R([null, fmtD(k), o.chk, o.fl, o.flc, o.pl, o.cf, o.ai, o.aid, o.doc, o.bd, o.inc, o.ph, o.tot]); }).concat(ks.length ? [R([null, 'TOTAL', tot.chk, tot.fl, tot.flc, tot.pl, tot.cf, tot.ai, tot.aid, tot.doc, tot.bd, tot.inc, tot.ph, tot.tot])] : []) }] };
    }
    if (id === 'actions') return { title: 'Action items', sub: 'Logged ' + rangeLbl(), sections: [{ cols: ['Logged', 'Type', 'Area or driver', 'Vehicle', 'Issue or task', 'Priority', 'Status', 'Do by', 'Done', 'Updates', 'Outcome'], rows: (P.acts || []).filter(a => inRange(a.created_date)).map(a => R([a.vehicle_id, fmtD(a.created_date), a.kind === 'My task' ? 'My task' : 'Driver issue', a.kind === 'My task' ? a.category : a.driver_name, a.vehicle_id ? vlabel(veh(a.vehicle_id)) : '', a.issue, a.priority, a.status, a.due_date ? fmtD(a.due_date) : '', a.done_date ? fmtD(a.done_date) : '', (a.updates || []).map(u => fmtD(u.d) + ': ' + u.t).join(' / '), a.resolution])) }] };
    if (id === 'pack') {
      const inR = d => d && d >= RP.from && d <= RP.to, vs = vsorted(), ed = expDocs();
      const rep = P.faults.filter(x => x.status !== 'Open' && inR(x.closed_date)), bdR = (P.bds || []).filter(b => inR(b.bd_date)), inc = (P.incs || []).filter(i => inR(i.inc_date));
      const vl = id => { const v = veh(id); return v ? vlabel(v) : ''; };
      return { title: 'Consolidated fleet report', sub: rangeLbl() + ' · open items as at ' + longDate(today), sections: [
        { title: 'Summary per vehicle', cols: ['Vehicle', 'Type', 'Status today', 'Open faults', 'Repairs done', 'Breakdowns', 'Incidents', 'Documents due'], rows: vs.map(v => R([v.id, vlabel(v), kindOf(v), fitness(v, today).txt, openFaults(v.id).length, rep.filter(x => x.vehicle_id === v.id).length, bdR.filter(x => x.vehicle_id === v.id).length, inc.filter(x => x.vehicle_id === v.id).length, ed.filter(d => d.asset_id === v.id && d.left <= RP.days).length])) },
        { title: 'Open faults', cols: ['Vehicle', 'Item', 'Severity', 'Problem', 'Cause', 'Accountable', 'Action', 'Do by', 'Reported'], rows: P.faults.filter(f => f.status === 'Open' && veh(f.vehicle_id)).sort((a, b) => vl(a.vehicle_id).localeCompare(vl(b.vehicle_id), undefined, { numeric: true })).map(x => R([x.vehicle_id, vl(x.vehicle_id), x.item, x.severity, x.description, x.cause, x.accountable, x.action, fmtD(x.due_date), fmtD(x.reported_date)])) },
        { title: 'Repairs done in the period', cols: ['Vehicle', 'Item', 'Problem', 'Accountable', 'Repair or action', 'Reported', 'Closed'], rows: rep.map(x => R([x.vehicle_id, vl(x.vehicle_id), x.item, x.description, x.accountable, x.closed_note || x.action, fmtD(x.reported_date), fmtD(x.closed_date)])) },
        { title: 'Breakdowns', cols: ['Vehicle', 'Date', 'Where', 'What happened', 'Action', 'Status'], rows: bdR.map(b => R([b.vehicle_id, vl(b.vehicle_id), fmtD(b.bd_date), b.location, b.description, b.action_taken, b.status])) },
        { title: 'Incidents and damage', cols: ['Vehicle', 'Date', 'What happened', 'Damage', 'Est. cost', 'Action', 'Status'], imgs: true, rows: inc.map(i => Object.assign(R([i.vehicle_id, vl(i.vehicle_id), fmtD(i.inc_date), i.what_happened, i.description, i.est_cost == null ? '' : i.est_cost, i.action_taken, i.repair_status]), { imgs: Array.isArray(i.photos) ? i.photos : [] })) }
      ] };
    }
    if (id === 'hist') {
      const v = veh(RP.vid); if (!v) throw new Error('Choose a vehicle in the report options');
      const trips = await get('day_plan?select=*&order=plan_date.desc&or=(vehicle_id.eq.' + v.id + ',trailer_id.eq.' + v.id + ')&plan_date=gte.' + RP.from + '&plan_date=lte.' + RP.to);
      const f = P.faults.filter(x => x.vehicle_id === v.id), w = washInfo(v);
      return { title: 'Vehicle history: ' + vlabel(v), sub: kindOf(v) + (v.model ? ' · ' + v.model : '') + ' · ' + fitness(v, today).txt + ' · ' + rangeLbl(), hero: v, sections: [
        { title: 'Documents', cols: ['Document', 'Expires', 'Days left'], rows: expDocs().filter(d => d.asset_id === v.id).map(d => R([null, d.document_type, fmtD(d.expiry_date), d.left < 0 ? 'Expired ' + (-d.left) + 'd' : d.left])) },
        { title: 'Open faults', cols: ['Item', 'Severity', 'Problem', 'Cause', 'Accountable', 'Action', 'Reported', 'Status'], rows: f.filter(x => x.status === 'Open').map(x => R([null, x.item, x.severity, x.description, x.cause, x.accountable, x.action, fmtD(x.reported_date), 'Open' + (x.due_date ? ', do by ' + fmtD(x.due_date) : '')])) },
        { title: 'Repairs done (closed faults)', cols: ['Item', 'Severity', 'Problem', 'Accountable', 'Repair or action', 'Reported', 'Closed'], rows: f.filter(x => x.status !== 'Open').map(x => R([null, x.item, x.severity, x.description, x.accountable, x.closed_note || x.action, fmtD(x.reported_date), fmtD(x.closed_date)])) },
        { title: 'Breakdowns', cols: ['Date', 'Where', 'What happened', 'Action', 'Status'], rows: (P.bds || []).filter(b => b.vehicle_id === v.id).map(b => R([null, fmtD(b.bd_date), b.location, b.description, b.action_taken, b.status])) },
        { title: 'Incidents', cols: ['Date', 'What happened', 'Damage', 'Est. cost', 'Action', 'Status'], imgs: true, rows: (P.incs || []).filter(i => i.vehicle_id === v.id).map(i => Object.assign(R([null, fmtD(i.inc_date), i.what_happened, i.description, i.est_cost == null ? '' : i.est_cost, i.action_taken, i.repair_status]), { imgs: Array.isArray(i.photos) ? i.photos : [] })) },
        { title: 'Document movements', cols: ['Date', 'Document', 'Action', 'Person'], rows: papers().filter(r => r.vehicle_id === v.id).slice(0, 25).map(r => R([null, fmtD(r.log_date), r.doc, r.action, r.person])) },
        { title: 'Safety equipment', cols: ['Item', 'Present', 'Qty', 'Expiry', 'Checked'], rows: safeRows(v.id).map(x => R([null, x.item, x.present, x.qty == null ? '' : x.qty, x.expiry ? fmtD(x.expiry) : '', fmtD(x.checked_date)])) },
        { title: 'Washing', cols: ['Schedule', 'Last washed', 'Next due'], rows: w ? [R([null, washEvery(w.w), w.w.last_washed ? fmtD(w.w.last_washed) : 'never', fmtD(w.next)])] : [] },
        { title: 'Trips and assignments', cols: ['Date', 'Day driver', 'Night driver', 'Work', 'Km', 'Status'], rows: trips.map(a => R([null, fmtD(a.plan_date), dname(a.driver_ds_id), dname(a.driver_ns_id), [a.activity, [a.origin, a.destination].filter(Boolean).join(' \u2192 ')].filter(Boolean).join(': '), a.km == null ? '' : a.km, a.status || 'Planned'])) }] };
    }
    throw new Error('Unknown report');
  }
  async function runReport(id, mode) {
    if (loading) return toast('Still loading, try again in a moment.');
    const r = await buildReport(id);
    if (mode === 'print') return printReport(r);
    return excelReport(r);
  }
  /* ---- send a report: organised message, email, or the Excel file ---- */
  function reportText(r, max) {
    const L = ['*' + r.title.toUpperCase() + '*', r.sub || '', 'Sent ' + new Date().toLocaleString('en-GB'), ''];
    r.sections.forEach(s => {
      if (!s.rows.length && r.sections.length > 1) return;
      L.push('*' + (s.title || r.title) + '*' + (s.rows.length ? ' (' + s.rows.length + ')' : ''));
      if (!s.rows.length) L.push('None.');
      s.rows.slice(0, 40).forEach(x => {
        const parts = x.cells.map((c, i) => [s.cols[i], c]).filter(p => p[1] !== '' && p[1] != null && p[1] !== false);
        if (!parts.length) return; const [first, ...rest] = parts;
        L.push('\u2022 *' + first[1] + '*' + (rest.length ? ' \u2014 ' + rest.map(p => p[0] + ': ' + p[1]).join(' | ') : ''));
      });
      if (s.rows.length > 40) L.push('+' + (s.rows.length - 40) + ' more. Full list in the Excel file.');
      L.push('');
    });
    let t = L.join('\n').trim();
    if (max && t.length > max) t = t.slice(0, max).replace(/\n[^\n]*$/, '') + '\n...\n(Shortened. Send the Excel file for the full report.)';
    return t;
  }
  async function openSend(id) {
    if (loading) return toast('Still loading, try again in a moment.');
    const r = await buildReport(id), text = reportText(r), subj = r.title + ' ' + todayISO();
    let file = null, fail = '';
    openModal(`<h3>Send: ${esc(r.title)}</h3><div class="muted">${esc(r.sub || '')}</div>
      <label>Email to (optional)<input id="snTo" type="email" placeholder="name@company.com" value="${esc(localStorage.getItem('dp.mailto') || '')}"></label>
      <div class="row"><button class="btn primary" id="snWa" type="button">WhatsApp message</button><button class="btn primary" id="snMail" type="button">Email</button></div>
      <div class="row"><button class="btn" id="snX" type="button" disabled>Preparing Excel...</button><button class="btn" id="snCp" type="button">Copy message</button><button class="btn" id="snNo" type="button">Close</button></div>
      <div class="muted">Email opens your mail app with the summary. Use Share Excel on a phone to attach the full Excel in Gmail, WhatsApp or any app. On a computer the Excel downloads for you to attach.</div>`);
    $('#snNo').onclick = closeModal;
    const xb = $('#snX');
    excelBuild(r).then(f => { file = f; xb.disabled = false; xb.textContent = navigator.canShare ? 'Share Excel file' : 'Download Excel'; }, e => { fail = e.message || String(e); xb.textContent = 'Excel failed'; });
    const shareX = async () => {
      if (!file) return toast(fail || 'Excel is still preparing.');
      const f = new File([file.blob], file.name, { type: file.blob.type });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: subj, text: reportText(r, 900) }); return true; } catch (e) { if (e && e.name === 'AbortError') return true; } }
      download(file.name, file.blob); return false;
    };
    xb.onclick = shareX;
    $('#snWa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(reportText(r, 6000)), '_blank');
    $('#snCp').onclick = () => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Message copied'), () => toast('Could not copy'));
    $('#snMail').onclick = async () => {
      const to = $('#snTo').value.trim(); try { if (to) localStorage.setItem('dp.mailto', to); } catch (e) { /* ignore */ }
      if (file && navigator.canShare && navigator.canShare({ files: [new File([file.blob], file.name, { type: file.blob.type })] })) { await shareX(); return; }
      if (file) download(file.name, file.blob);
      location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(reportText(r, 1500) + (file ? '\n\nAttach the downloaded file: ' + file.name : ''));
    };
  }
  function printReport(r) {
    const ph = RP.photos;
    const tbl = s => {
      const hasPh = ph && s.rows.some(x => x.vid && veh(x.vid) && veh(x.vid).photo_url), n = s.cols.length + (hasPh ? 1 : 0);
      return `${s.title ? '<h2>' + esc(s.title) + '</h2>' : ''}<table><thead><tr>${hasPh ? '<th>Photo</th>' : ''}${s.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.length ? s.rows.map(x => { const v = x.vid ? veh(x.vid) : null; return `<tr>${hasPh ? `<td>${v && v.photo_url ? `<img class="ph" src="${esc(v.photo_url)}" alt="">` : ''}</td>` : ''}${x.cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>${ph && x.imgs && x.imgs.length ? `<tr><td colspan="${n}">${x.imgs.map(u => `<img class="ph2" src="${esc(u)}" alt="">`).join('')}</td></tr>` : ''}`; }).join('') : `<tr><td colspan="${n}">Nothing to report.</td></tr>`}</tbody></table>`;
    };
    const hero = r.hero ? `<div class="dp-hero">${ph && r.hero.photo_url ? `<img class="ph3" src="${esc(r.hero.photo_url)}" alt="">` : ''}<div><b>${esc(vlabel(r.hero))}</b><br>${esc(kindOf(r.hero))}${r.hero.model ? '<br>' + esc(r.hero.model) : ''}</div></div>` : '';
    const root = document.createElement('div'); root.id = 'dpPrint';
    root.innerHTML = `<h1>${esc(r.title)}</h1><p class="dp-sub">${esc(r.sub || '')}</p>${hero}${r.sections.map(tbl).join('')}<p class="dp-foot">Printed ${esc(new Date().toLocaleString('en-GB'))}</p>`;
    return printRoot(root);
  }
  async function printRoot(root) {
    document.body.appendChild(root); document.body.classList.add('dp-printing');
    const imgs = $$('img', root);
    await Promise.race([Promise.all(imgs.map(i => i.complete ? 1 : new Promise(res => { i.onload = i.onerror = res; }))), new Promise(res => setTimeout(res, 6000))]);
    const done = () => { document.body.classList.remove('dp-printing'); root.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50); setTimeout(done, 120000);
  }
  async function excelBuild(r) {
    await loadScript('exceljs.min.js');
    const wb = new ExcelJS.Workbook(), ph = RP.photos; let k = 0;
    for (const s of r.sections) {
      if (!s.rows.length && r.sections.length > 1) continue;
      const nm = ((s.title || r.title).replace(/[\[\]\*\?\/\\:]/g, ' ').slice(0, 28) + (k ? ' ' + (k + 1) : '')).trim() || 'Report'; k++;
      const ws = wb.addWorksheet(nm), usePh = ph && s.rows.length && s.rows.length <= 60 && s.rows.some(x => x.vid && veh(x.vid) && veh(x.vid).photo_url);
      const cols = (usePh ? ['Photo'] : []).concat(s.cols).concat(s.imgs ? ['Photos'] : []);
      styleSheet(ws, r.title, r.sub || '', cols, (usePh ? [14] : []).concat(s.cols.map(() => 20)).concat(s.imgs ? [40] : []));
      addBody(ws, s.rows.map(x => (usePh ? [''] : []).concat(x.cells).concat(s.imgs ? [(x.imgs || []).join('\n')] : [])));
      if (usePh) {
        for (let i = 0; i < s.rows.length; i++) {
          const v = s.rows[i].vid ? veh(s.rows[i].vid) : null; if (!v || !v.photo_url) continue;
          try { const resp = await fetch(v.photo_url); const buf = await resp.arrayBuffer(); const im = wb.addImage({ buffer: buf, extension: 'jpeg' }); ws.getRow(5 + i).height = 54; ws.addImage(im, { tl: { col: 0, row: 4 + i }, ext: { width: 70, height: 52 } }); } catch (e) { /* skip photo */ }
        }
      }
    }
    if (!k) wb.addWorksheet('Report');
    const buf = await wb.xlsx.writeBuffer();
    return { name: r.title.replace(/[^\w ]+/g, '') + ' ' + todayISO() + '.xlsx', blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
  }
  async function excelReport(r) { const f = await excelBuild(r); download(f.name, f.blob); }


  /* ---------- schedule: several days at once (rotation, planned trips, standby) ---------- */
  const SC = { from: addDays(todayISO(), 1), to: addDays(todayISO(), 3), tab: 'vehicles', kind: 'All', plan: [], abs: [], key: '', stale: true, busy: false, err: '' };
  const scKey = () => SC.from + '|' + SC.to;
  const scDays = () => { const o = []; for (let d = SC.from, n = 0; d <= SC.to && n < 14; d = addDays(d, 1), n++) o.push(d); return o; };
  const wkd = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
  const scOn = (d, sec) => SC.plan.filter(a => a.plan_date === d && rowSec(a) === (sec || SEC));
  const scAbsMap = d => { const m = {}; SC.abs.filter(a => a.plan_date === d).forEach(a => { m[a.driver_id] = a; }); return m; };
  const scAway = ['Grounded', 'Awaiting parts', 'In workshop'];
  function scVehOff(v) {
    if (openFaults(v.id).some(f => f.severity === 'Major')) return 'Unfit';
    if (scAway.includes(v.status)) return v.status;
    return '';
  }
  const scVehs = sec => P.vehicles.filter(v => !isTrailer(v) && secOfVeh(v) === (sec || SEC)).sort((a, b) => vlabel(a).localeCompare(vlabel(b), undefined, { numeric: true }));
  function scDay(d, on0, am0, sec0) {
    const sec = sec0 || SEC, on = on0 || scOn(d, sec), am = am0 || scAbsMap(d);
    const used = new Set(on.map(a => a.vehicle_id).filter(Boolean)), usedT = new Set(on.map(a => a.trailer_id).filter(Boolean));
    const busyD = new Set(); on.concat([...SC.plan, ...P.plan].filter(a => a.plan_date === d && rowSec(a) !== sec)).forEach(a => { if (a.driver_ds_id) busyD.add(a.driver_ds_id); if (a.driver_ns_id) busyD.add(a.driver_ns_id); });
    const vs = scVehs(sec), pool = secDrivers(sec);
    return {
      on, am, trips: on.filter(a => a.category === 'Trip').length, unconf: on.filter(a => a.status !== 'Confirmed').length,
      working: vs.filter(v => used.has(v.id)),
      sbV: vs.filter(v => !used.has(v.id) && !scVehOff(v)), offV: vs.filter(v => !used.has(v.id) && scVehOff(v)),
      freeTr: sec === 'Trucks' ? P.vehicles.filter(v => isTrailer(v) && !usedT.has(v.id)).length : 0,
      sbD: pool.filter(x => !am[x.id] && !busyD.has(x.id)), offD: pool.filter(x => am[x.id]), busyD
    };
  }
  function scHist(id) { // days worked in the 14 days before the range
    const lo = addDays(SC.from, -14), s = new Set();
    SC.plan.forEach(a => { if (a.plan_date >= lo && a.plan_date < SC.from && (a.driver_ds_id === id || a.driver_ns_id === id)) s.add(a.plan_date); });
    return s.size;
  }
  async function scLoad() {
    if (SC.busy) return; SC.busy = true; SC.stale = false; const key = scKey();
    try {
      const lo = addDays(SC.from, -14);
      const [plan, abs] = await Promise.all([get(`day_plan?select=*&order=id&plan_date=gte.${lo}&plan_date=lte.${SC.to}`), get(`day_absence?select=*&plan_date=gte.${SC.from}&plan_date=lte.${SC.to}`)]);
      SC.plan = plan; SC.abs = abs; SC.key = key; SC.err = '';
    } catch (e) { SC.err = e.message || String(e); }
    SC.busy = false; if (key !== scKey()) SC.stale = true; paintSched();
  }
  function scSet(from, to) {
    if (!from) return; if (!to || to < from) to = from; if (to > addDays(from, 13)) to = addDays(from, 13);
    SC.from = from; SC.to = to; SC.stale = true; paintSched();
  }
  const scWhat = a => [a.activity, [a.origin, a.destination].filter(Boolean).join(' \u2192 ')].filter(Boolean).join(': ') || a.category;
  const nmList = (arr, n) => arr.slice(0, n).map(x => x.name || vlabel(x)).join(', ') + (arr.length > n ? ' +' + (arr.length - n) : '');
  function paintSched() {
    const el = $('#view-sched'); if (!el || el.hidden) return;
    if (SC.stale && !SC.busy) scLoad();
    const days = scDays(), D = {}; days.forEach(d => { D[d] = scDay(d); });
    const fresh = SC.key === scKey();
    const tot = days.reduce((n, d) => n + D[d].on.length, 0), trips = days.reduce((n, d) => n + D[d].trips, 0);
    const today = todayISO();
    const dow = new Date(today + 'T00:00:00').getDay(), sat = dow === 6 || dow === 0 ? today : addDays(today, 6 - dow), sun = dow === 0 ? today : addDays(sat, 1);
    const span = days.length;
    const cards = days.map(d => { const x = D[d]; return `<div class="sc-day"><div class="sc-dh"><b>${esc(wkd(d))} ${esc(shortDate(d))}</b>${dayWord(d) ? chip(dayWord(d), 'info') : ''}</div>
      <div class="sc-ln"><b>${x.on.length}</b> planned${x.on.some(a => a.category === 'Reserved') ? ` (${x.on.filter(a => a.category === 'Reserved').length} reserved)` : ''}${x.trips ? ` (${x.trips} trip${x.trips > 1 ? 's' : ''})` : ''}${x.unconf ? ` <span class="muted">${x.unconf} not confirmed</span>` : ''}</div>
      <div class="sc-ln"><span class="pill ok">Standby vehicles ${x.sbV.length}</span> <span class="muted">${esc(nmList(x.sbV.map(v => ({ name: v.gcf_no || v.reg })), 99)) || 'none'}</span></div>
      <div class="sc-ln"><span class="pill info">Standby drivers ${x.sbD.length}</span> <span class="muted">${esc(nmList(x.sbD, 99)) || 'none'}</span></div>
      ${x.offD.length ? `<div class="sc-ln"><span class="pill warn">Off or sick ${x.offD.length}</span> <span class="muted">${esc(nmList(x.offD, 6))}</span></div>` : ''}
      ${x.offV.length ? `<div class="sc-ln"><span class="pill bad">Vehicles out ${x.offV.length}</span> <span class="muted">${esc(nmList(x.offV.map(v => ({ name: v.gcf_no || v.reg })), 6))}</span></div>` : ''}
      <div class="row"><button class="btn" data-sca="${d}" type="button">Add</button>${x.on.length && days.length > 1 ? `<button class="btn" data-scc="${d}" type="button">Copy to other days</button>` : ''}<button class="btn" data-scd="${d}" type="button">Open day</button></div></div>`; }).join('');
    let body = '';
    if (SC.tab === 'vehicles') {
      const kinds = SEC === 'Trucks' ? { Trucks: v => !isTrailer(v) && !isLV(v), Trailers: v => isTrailer(v), All: v => !isLV(v) } : { 'Light vehicles': v => isLV(v) };
      const kind = kinds[SC.kind] ? SC.kind : Object.keys(kinds)[Object.keys(kinds).length - 1];
      const list = P.vehicles.filter(kinds[kind]).sort((a, b) => vlabel(a).localeCompare(vlabel(b), undefined, { numeric: true }));
      const cell = (v, d) => {
        const as = D[d].on.filter(a => isTrailer(v) ? a.trailer_id === v.id : a.vehicle_id === v.id);
        if (as.length) return as.map(a => { const ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id), pr = isTrailer(v) ? veh(a.vehicle_id) : veh(a.trailer_id);
          return `<div class="sc-a" data-sce="${a.id}" data-d="${d}">${chip(a.category === 'Trip' ? 'Trip' : a.category.split(' ')[0], CAT_CLS[a.category] || 'mute')}${a.status === 'Confirmed' ? ' &#10003;' : ''}${!isTrailer(v) && scVehOff(v) ? ' ' + chip(scVehOff(v), 'bad') : ''} ${esc(scWhat(a))}<div class="muted">${isTrailer(v) ? (pr ? 'With ' + esc(vlabel(pr)) : '') : 'D: ' + esc(ds ? ds.name : '-') + ' · N: ' + esc(ns ? ns.name : '-') + (pr ? ' · +' + esc(vlabel(pr)) : '')}</div></div>`; }).join('');
        if (isTrailer(v)) return `<button class="sc-sb" data-sca="${d}" data-tr="${v.id}" type="button">Free</button>`;
        const off = scVehOff(v);
        return off ? `<button class="sc-sb sc-un" data-sca="${d}" data-v="${v.id}" type="button">${esc(off)}: use anyway +</button>` : `<button class="sc-sb" data-sca="${d}" data-v="${v.id}" type="button">Standby +</button>`;
      };
      body = `<div class="chips">${Object.keys(kinds).map(k => `<button class="chip${kind === k ? ' on' : ''}" data-sck="${k}" type="button">${esc(k)}</button>`).join('')}</div>
        <div class="dp-wrap"><table class="mini dp-tbl sc-tbl"><thead><tr><th>Vehicle</th>${days.map(d => `<th>${esc(wkd(d))} ${esc(shortDate(d))}</th>`).join('')}</tr></thead><tbody>
        ${list.map(v => `<tr><td><b>${esc(vlabel(v))}</b><div class="muted">${esc(kindOf(v))}${v.model ? ' ' + esc(v.model) : ''}</div></td>${days.map(d => `<td>${cell(v, d)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${days.length + 1}" class="muted">No vehicles.</td></tr>`}</tbody></table></div>`;
    } else {
      body = `<div class="muted">Rotation check: the Last 14 days column shows how many days each driver worked before this schedule. Use the Standby selector to mark a driver off, sick, absent or on leave.</div>
        <div class="dp-wrap"><table class="mini dp-tbl sc-tbl"><thead><tr><th>Driver</th><th>Last 14 days</th>${days.map(d => `<th>${esc(wkd(d))} ${esc(shortDate(d))}</th>`).join('')}</tr></thead><tbody>
        ${secDrivers().map(dr => `<tr><td><b>${esc(dr.name)}</b></td><td>${scHist(dr.id)}</td>${days.map(d => {
          const x = D[d], ab = x.am[dr.id], as = x.on.filter(a => a.driver_ds_id === dr.id || a.driver_ns_id === dr.id);
          const sel = `<select class="sc-ab${ab ? ' off' : ''}" data-sab="${d}|${dr.id}" aria-label="Status of ${esc(dr.name)} on ${esc(d)}"><option value="">Standby</option>${ABSENT.map(s => `<option${ab && ab.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select>`;
          if (as.length && !ab) return `<td>${as.map(a => { const v = veh(a.vehicle_id); return `<div class="sc-a" data-sce="${a.id}" data-d="${d}"><b>${esc(v ? vlabel(v) : a.activity || a.category)}</b> <span class="muted">${a.driver_ds_id === dr.id ? 'day' : 'night'}</span><div class="muted">${esc(scWhat(a))}</div></div>`; }).join('')}</td>`;
          return `<td>${sel}${ab && as.length ? '<div class="pill bad">Planned but ' + esc(ab.status.toLowerCase()) + '</div>' : ''}</td>`; }).join('')}</tr>`).join('') || `<tr><td colspan="${days.length + 2}" class="muted">No drivers yet.</td></tr>`}</tbody></table></div>`;
    }
    el.innerHTML = `
    ${secChips(null, 'data-ssec')}
    <div class="dp-bar"><span class="dp-title"><b>${esc(secTitle())} schedule</b> <span class="muted">${esc(shortDate(SC.from))}${span > 1 ? ' to ' + esc(shortDate(SC.to)) : ''} · ${span} day${span > 1 ? 's' : ''}</span></span>${SC.busy || !fresh ? '<span class="muted">Loading...</span>' : '<button class="link" id="scRe" type="button">Refresh</button>'}</div>
    <div class="chips"><button class="chip" data-scp="t1" type="button">Tomorrow</button><button class="chip" data-scp="t3" type="button">Next 3 days</button><button class="chip" data-scp="we" type="button">Weekend</button><button class="chip" data-scp="w1" type="button">Next 7 days</button></div>
    <div class="dp-bar"><button class="btn" id="scPrev" type="button" aria-label="Earlier">&#9664;</button><label class="muted">From <input type="date" id="scF" value="${esc(SC.from)}"></label><label class="muted">To <input type="date" id="scT" value="${esc(SC.to)}"></label><button class="btn" id="scNext" type="button" aria-label="Later">&#9654;</button></div>
    ${SC.err ? `<div class="fc warnbox"><b>${esc(SC.err)}</b></div>` : ''}
    <div class="tiles dash"><div class="tile"><b>${tot}</b><span>Assignments</span></div><div class="tile"><b>${trips}</b><span>Trips planned</span></div><div class="tile good"><b>${days.length ? Math.min(...days.map(d => D[d].sbV.length)) : 0}</b><span>Fewest standby vehicles</span></div><div class="tile ${days.some(d => D[d].offD.length) ? 'warn' : ''}"><b>${days.reduce((n, d) => n + D[d].offD.length, 0)}</b><span>Driver days off</span></div></div>
    <div class="sc-days">${cards}</div>
    <div class="row"><button class="btn primary" id="scFill" type="button">Fill empty day drivers (fair rotation)</button><button class="btn primary" id="scWa" type="button">WhatsApp</button><button class="btn" id="scCp" type="button">Copy text</button><button class="btn" id="scPr" type="button">Print or PDF</button></div>
    <div class="chips"><button class="chip${SC.tab === 'vehicles' ? ' on' : ''}" data-sct="vehicles" type="button">By vehicle</button><button class="chip${SC.tab === 'drivers' ? ' on' : ''}" data-sct="drivers" type="button">By driver</button></div>
    ${body}`;
    wireSched(el);
  }
  async function scEdit(d, id, pre) {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    date = d; if (P.date !== d) { loadAll(true); for (let i = 0; i < 40 && (P.date !== d || loading); i++) await new Promise(r => setTimeout(r, 100)); }
    if (P.date !== d) return toast('Still loading, try again in a moment.');
    openAssign(id, pre);
  }
  function wireSched(el) {
    $$('[data-ssec]', el).forEach(b => b.onclick = () => { setSec(b.dataset.ssec); paint(); });
    $$('[data-scp]', el).forEach(b => b.onclick = () => { const t = todayISO(), k = b.dataset.scp;
      if (k === 't1') scSet(addDays(t, 1), addDays(t, 1)); else if (k === 't3') scSet(addDays(t, 1), addDays(t, 3));
      else if (k === 'w1') scSet(addDays(t, 1), addDays(t, 7)); else { const w = new Date(t + 'T00:00:00').getDay(), s = w === 6 || w === 0 ? t : addDays(t, 6 - w); scSet(s, w === 0 ? t : addDays(s, 1)); } });
    $('#scF').onchange = e => scSet(e.target.value, SC.to); $('#scT').onchange = e => scSet(SC.from, e.target.value);
    const n = scDays().length;
    $('#scPrev').onclick = () => scSet(addDays(SC.from, -n), addDays(SC.from, -1)); $('#scNext').onclick = () => scSet(addDays(SC.to, 1), addDays(SC.to, n));
    const rl = $('#scRe'); if (rl) rl.onclick = () => { SC.stale = true; paintSched(); };
    $$('[data-sct]', el).forEach(b => b.onclick = () => { SC.tab = b.dataset.sct; paintSched(); });
    $$('[data-sck]', el).forEach(b => b.onclick = () => { SC.kind = b.dataset.sck; paintSched(); });
    $$('[data-sca]', el).forEach(b => b.onclick = () => { const pre = {}; if (b.dataset.v) pre.vehicle_id = b.dataset.v; if (b.dataset.tr) pre.trailer_id = b.dataset.tr; scEdit(b.dataset.sca, null, pre); });
    $$('[data-sce]', el).forEach(b => b.onclick = () => scEdit(b.dataset.d, +b.dataset.sce));
    $$('[data-scd]', el).forEach(b => b.onclick = () => { date = b.dataset.scd; loadAll(true); goto('plan'); });
    $$('[data-scc]', el).forEach(b => b.onclick = () => scCopy(b.dataset.scc));
    $$('[data-sab]', el).forEach(s => s.onchange = () => {
      const [d, id] = s.dataset.sab.split('|'), st = s.value;
      act(async () => {
        if (!st) { await api('DELETE', `day_absence?plan_date=eq.${d}&driver_id=eq.${id}`); SC.abs = SC.abs.filter(a => !(a.plan_date === d && a.driver_id === id)); }
        else { const r = await api('POST', 'day_absence?on_conflict=plan_date,driver_id', { plan_date: d, driver_id: id, status: st }, 'resolution=merge-duplicates,return=representation'); SC.abs = SC.abs.filter(a => !(a.plan_date === d && a.driver_id === id)).concat(r || []); }
        paintSched(); loadAll(true);
      });
    });
    $('#scFill').onclick = scFill; $('#scWa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(scText()), '_blank');
    $('#scCp').onclick = () => { const t = scText(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied. Paste into WhatsApp.'), () => { openModal('<h3>Copy this text</h3><textarea id="waT" rows="12" style="width:100%"></textarea><div class="row"><button class="btn" id="waX" type="button">Close</button></div>'); $('#waT').value = t; $('#waX').onclick = closeModal; }); };
    $('#scPr').onclick = scPrint;
  }
  /* copy one day to other days, shifting drivers so everyone rotates */
  function scCopy(d) {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    const rows = scOn(d); if (!rows.length) return toast('Nothing planned on ' + shortDate(d));
    const others = scDays().filter(x => x !== d);
    openModal(`<h3>Copy ${esc(longDate(d))}</h3><div class="muted">${rows.length} assignment${rows.length > 1 ? 's' : ''}. Days that already have a plan are not touched.</div>
      <div class="sc-pick">${others.map(x => { const n = scOn(x).length; return `<label><input type="checkbox" data-cd="${x}"${n ? ' disabled' : ' checked'}> ${esc(wkd(x))} ${esc(shortDate(x))}${n ? ` <span class="muted">(already has ${n})</span>` : ''}</label>`; }).join('')}</div>
      <label class="sc-rot"><input type="checkbox" id="cRot" checked> Rotate drivers: each copied day shifts drivers one place, so vehicles get different drivers</label>
      <div class="row"><button class="btn primary" id="cOk" type="button">Copy</button><button class="btn" id="cNo" type="button">Cancel</button></div>`);
    $('#cNo').onclick = closeModal;
    $('#cOk').onclick = () => {
      const picks = $$('[data-cd]').filter(c => c.checked).map(c => c.dataset.cd), rot = $('#cRot').checked;
      if (!picks.length) return toast('Tick at least one day');
      act(async () => {
        const keep = ['category', 'vehicle_id', 'trailer_id', 'activity', 'origin', 'destination', 'km', 'notes', 'section'];
        const dsL = rows.map(r => r.driver_ds_id), nsL = rows.map(r => r.driver_ns_id), pool = l => l.filter(Boolean);
        let made = 0, dropped = 0; const body = [];
        picks.forEach((t, j) => {
          const am = scAbsMap(t), k = j + 1;
          const pick = (l, i) => { const p = pool(l); if (!l[i]) return null; let id = l[i]; if (rot && p.length > 1) id = p[(p.indexOf(l[i]) + k) % p.length]; if (am[id]) { dropped++; return null; } return id; };
          rows.forEach((r, i) => { const o = { plan_date: t, status: 'Planned', created_by: who(), created_at: new Date().toISOString() }; keep.forEach(c => { o[c] = r[c]; }); o.driver_ds_id = pick(dsL, i); o.driver_ns_id = pick(nsL, i); body.push(o); made++; });
        });
        await api('POST', 'day_plan', body); closeModal(); SC.stale = true; await loadAll(true);
        toast(`${made} copied to ${picks.length} day${picks.length > 1 ? 's' : ''}.` + (dropped ? ` ${dropped} driver slot${dropped > 1 ? 's' : ''} left empty (off or sick).` : ''));
      });
    };
  }
  /* suggest day-shift drivers for assignments that have none, least-worked first */
  function scFill() {
    if (!canEdit()) return toast('Your role cannot edit the plan.');
    const use = {}; P.drivers.forEach(x => { use[x.id] = scHist(x.id); });
    const days = scDays(), props = [];
    days.forEach(d => scOn(d).forEach(a => { [a.driver_ds_id, a.driver_ns_id].forEach(id => { if (id) use[id] = (use[id] || 0) + 1; }); }));
    days.forEach(d => {
      const x = scDay(d), taken = new Set(x.busyD);
      x.on.filter(a => !a.driver_ds_id && a.vehicle_id && a.category !== 'Workshop / check').forEach(a => {
        const c = secDrivers().filter(p => !x.am[p.id] && !taken.has(p.id)).sort((p, q) => (use[p.id] || 0) - (use[q.id] || 0) || p.name.localeCompare(q.name))[0];
        if (!c) return; taken.add(c.id); use[c.id] = (use[c.id] || 0) + 1; props.push({ a, d, c });
      });
    });
    if (!props.length) return toast('Nothing to fill: every assignment has a day driver, or no drivers are free.');
    openModal(`<h3>Suggested day drivers</h3><div class="muted">Picked from drivers who are free that day, fewest days worked first. Nothing is saved until you apply.</div>
      <div class="dp-wrap"><table class="mini"><thead><tr><th>Day</th><th>Vehicle</th><th>Driver</th></tr></thead><tbody>${props.map(p => `<tr><td>${esc(wkd(p.d))} ${esc(shortDate(p.d))}</td><td>${esc(vlabel(veh(p.a.vehicle_id)))}</td><td><b>${esc(p.c.name)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="row"><button class="btn primary" id="fOk" type="button">Apply ${props.length}</button><button class="btn" id="fNo" type="button">Cancel</button></div>`);
    $('#fNo').onclick = closeModal;
    $('#fOk').onclick = () => act(async () => { for (const p of props) await api('PATCH', 'day_plan?id=eq.' + p.a.id, { driver_ds_id: p.c.id }); closeModal(); SC.stale = true; await loadAll(true); }, props.length + ' drivers assigned');
  }
  function scText() {
    return scDays().map(d => distText(d, scOn(d), scAbsMap(d), '*' + secTitle().toUpperCase() + ' SCHEDULE: ' + longDate(d).toUpperCase() + '*')).join('\n\n------------------\n\n');
  }
  function scPrint() {
    const root = document.createElement('div'); root.id = 'dpPrint';
    root.innerHTML = `<h1>${esc(secTitle())} schedule: ${esc(shortDate(SC.from))}${SC.to > SC.from ? ' to ' + esc(shortDate(SC.to)) : ''}</h1>` + scDays().map(d => { const x = scDay(d); return `<h2>${esc(longDate(d))}</h2>
      <table><thead><tr><th>Vehicle</th><th>Trailer</th><th>Day shift</th><th>Night shift</th><th>Work</th><th>Km</th></tr></thead><tbody>${x.on.length ? x.on.map(a => { const v = veh(a.vehicle_id), t = veh(a.trailer_id), ds = drv(a.driver_ds_id), ns = drv(a.driver_ns_id);
        return `<tr><td>${esc(v ? vlabel(v) : a.activity)}</td><td>${esc(t ? vlabel(t) : '')}</td><td>${esc(ds ? ds.name : '')}</td><td>${esc(ns ? ns.name : '')}</td><td>${esc(a.category)}: ${esc(scWhat(a))}</td><td>${a.km == null ? '' : esc(a.km)}</td></tr>`; }).join('') : '<tr><td colspan="6">Nothing planned.</td></tr>'}</tbody></table>
      <p><b>Standby vehicles:</b> ${esc(x.sbV.map(v => v.gcf_no || v.reg).join(', ') || 'none')}<br><b>Standby drivers:</b> ${esc(x.sbD.map(p => p.name).join(', ') || 'none')}${ABSENT.map(st => { const n = x.offD.filter(p => x.am[p.id].status === st); return n.length ? '<br><b>' + st + ':</b> ' + esc(n.map(p => p.name).join(', ')) : ''; }).join('')}</p>`; }).join('');
    printRoot(root);
  }

  /* ---------- wiring ---------- */
  const prevView = AR.onView, prevAuth = AR.onAuth;
  AR.onView = view => {
    if (prevView) prevView(view);
    if (['home', 'plan', 'sched', 'faults', 'papers', 'maint', 'incidents', 'fleet', 'safety', 'reports', 'actions'].includes(view)) { paint(); if ((P.date !== date || !P.at || Date.now() - Date.parse(P.at) > 60000)) loadAll(true); }
  };
  AR.onAuth = () => {
    if (prevAuth) prevAuth();
    if (true) loadAll(true); else { P = { vehicles: [], drivers: [], plan: [], abs: [], faults: [], checks: [], date: '', at: null }; try { localStorage.removeItem(CK); } catch (e) { /* ignore */ } paint(); }
  };
  // keep every device current: reload quietly when the app comes back to the front and once a minute, never while typing or in a dialog
  const soft = () => { if (document.hidden || loading || picking > Date.now()) return; const m = $('#modal'); if (m && !m.hidden) return; const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return; loadAll(true); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soft(); });
  window.addEventListener('focus', soft);
  setInterval(soft, 60000);
  window.addEventListener('online', () => { if ($('#view-plan').hidden === false || $('#view-faults').hidden === false || $('#view-papers').hidden === false || $('#view-home').hidden === false) loadAll(true); });
  paint();
  if ($('#view-home').hidden === false) loadAll(true);
})();
