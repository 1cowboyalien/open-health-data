/* Drug test section in the Library of the lab viewer (labs.html). Used by make_lab_view.py when local/drugtest/drugtest.json exists.
   Everything about the patient (drugs, numbers, dates, wording, sources) comes from DRUG_DATA, never from this code.
   Panel drug:test = one lab test of many drugs on living tumor cells: a ranked list with a bar per drug (the lab's score),
   the half-effect dose, the share of cells alive at the top dose and a computed brain score. Click a row for the fitted
   dose curve and notes. Buttons: which drugs to list (views), sort order, find by name.
   Library: the panel row, then one row per view (All, Scored 20 or more, Drugs the patient has had, ...); each has "only".
   Data: DRUG_DATA = {title, unit, section (the Library section heading; 'Drug test' if absent), sample, signed, status, intro, warn, how:[[label,text]], score_help, ic50_help, viab_help,
     bbb_help, meas_help, curve_help, dup_help, not_tested, limits:[text], views:[[key,label,tip]], sources:[text], keywords,
     drugs:[{rank, n, dss, ic50 (mol/L), se, slope, ymin, ymax, viab (%), status, kind, bbb, mpo, taken?, note?, dup? (name of the other row when the drug is listed twice),
       meas? {k: 'human' | 'animal' | 'none', s: short label, t: what published studies measured about brain entry, src: sources}}]},
   made outside this repo (it holds health data). View keys understood here: all, top (dss >= 20), taken, fda, brain (bbb > 4), zero, dup (listed twice), meas (has meas).
   The "Measured" column and its sort button appear only when some drug has meas. */
(() => {
  const D = DRUG_DATA, ID = 'drug:test';
  if (!D || !D.drugs || !D.drugs.length) return;
  const PANEL = {title: D.title, unit: D.unit, h0: 720};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const V = Object.assign({view: 'all', sort: 'dss', q: '', open: []}, store.get('drug.view', {}));
  const save = () => store.set('drug.view', V);
  const MAXS = Math.max(40, ...D.drugs.map(d => d.dss));
  const TEST = {all: () => true, top: d => d.dss >= 20, taken: d => !!d.taken, fda: d => /fda approved/i.test(d.status), brain: d => d.bbb != null && d.bbb > 4, zero: d => d.dss === 0, dup: d => !!d.dup, meas: d => !!d.meas};
  const HASM = D.drugs.some(d => d.meas), MORD = {human: 0, animal: 1, none: 2};
  const VIEWS = (D.views || [['all', 'All drugs', '']]).filter(v => TEST[v[0]]);
  if (!TEST[V.view] || !VIEWS.some(v => v[0] === V.view)) V.view = VIEWS[0][0];
  const count = k => D.drugs.filter(TEST[k]).length;
  const SORTS = [['dss', 'Score'], ['ic50', 'Half-effect dose'], ['viab', 'Cells left alive'], ['bbb', 'Brain score']].concat(HASM ? [['meas', 'Measured in brain']] : [], [['n', 'Name']]);
  const CMP = {dss: (a, b) => a.rank - b.rank, ic50: (a, b) => (a.ic50 == null ? 9e99 : a.ic50) - (b.ic50 == null ? 9e99 : b.ic50),
    viab: (a, b) => (a.viab == null ? 999 : a.viab) - (b.viab == null ? 999 : b.viab), bbb: (a, b) => (b.bbb == null ? -1 : b.bbb) - (a.bbb == null ? -1 : a.bbb), n: (a, b) => a.n.localeCompare(b.n),
    meas: (a, b) => (a.meas ? MORD[a.meas.k] : 9) - (b.meas ? MORD[b.meas.k] : 9) || a.rank - b.rank};
  const dose = m => m == null ? '–' : m > 1e-4 ? 'above tested range' : m < 1e-9 ? (m * 1e9).toFixed(2) + ' nM' : m < 1e-7 ? (m * 1e9).toFixed(1) + ' nM' : m < 1e-6 ? Math.round(m * 1e9) + ' nM' : (m * 1e6).toFixed(1) + ' µM';
  const pct = v => v == null ? '–' : Math.round(Math.max(0, Math.min(100, v))) + '%';
  const col = d => d.taken ? '#e2711d' : /fda approved/i.test(d.status) ? '#2f6fb0' : '#98a1ad';
  let BODY = null;
  const redraw = () => { if (BODY && BODY.isConnected) draw(ID, BODY); };

  if (!document.getElementById('drugCss')) { const st = document.createElement('style'); st.id = 'drugCss';
    st.textContent =
      '.drg-warn{font-size:12px;border:1px solid var(--line);border-left:3px solid #e0a020;border-radius:4px;padding:5px 9px;margin:0 0 7px;color:var(--ink2);line-height:1.45}' +
      '.drg-intro{font-size:12.5px;color:var(--ink2);margin:0 0 7px;line-height:1.45}' +
      '.drg-how{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px;margin:0 0 9px}.drg-how div{border:1px solid var(--line);border-radius:7px;padding:5px 9px;font-size:12px;line-height:1.35}' +
      '.drg-how b{display:block;font-size:10.5px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.03em}' +
      '.drg-bar{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12px;margin-bottom:6px}.drg-bar .lab{color:var(--muted);font-size:11px;margin-left:6px}.drg-bar .lab:first-child{margin-left:0}' +
      '.drg-b{font-size:11px;padding:2px 9px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer;white-space:nowrap}' +
      '.drg-b.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}' +
      '.drg-q{font-size:12px;padding:2px 8px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);width:150px!important;flex:0 0 150px;min-width:0;margin:0}' +
      '.drg-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:var(--ink2);margin:0 0 6px}.drg-leg span{display:flex;align-items:center;gap:5px}.drg-leg i{width:11px;height:11px;border-radius:2px}' +
      '.drg-list{border:1px solid var(--line);border-radius:7px;overflow:auto;max-height:430px}' +
      '.drg-r,.drg-h{display:grid;grid-template-columns:34px minmax(120px,2.1fr) minmax(70px,2fr) 44px 118px 62px 52px;gap:0 8px;align-items:center;padding:3px 9px;font-size:12px}' +
      '.drg-h{position:sticky;top:0;background:var(--card);border-bottom:1px solid var(--line);font-size:10.5px;color:var(--muted);font-weight:600;z-index:1}.drg-h span,.drg-r .num{text-align:right}' +
      '.drg-r{border-bottom:1px solid var(--line);cursor:pointer}.drg-r:hover{background:rgba(127,127,127,.09)}.drg-r .rk{color:var(--muted);font-size:11px}' +
      '.drg-r .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.drg-r.tk .nm{font-weight:700;color:#e2711d}' +
      '.drg-r .d2{font-size:9.5px;font-weight:700;border:1px solid #b8860b;color:#b8860b;border-radius:3px;padding:0 3px;margin-right:5px;vertical-align:1px}' +
      '.drg-r .bw{height:11px;background:rgba(127,127,127,.13);border-radius:2px;overflow:hidden}.drg-r .bw i{display:block;height:100%;border-radius:2px}' +
      '.drg-m .drg-r,.drg-m .drg-h{grid-template-columns:34px minmax(120px,2.1fr) minmax(60px,1.7fr) 44px 118px 62px 52px 78px}.drg-h .c8{text-align:left}' +
      '.drg-r .c8{font-size:11px;white-space:nowrap;color:var(--muted)}.drg-r .c8.mh{color:#1e8449;font-weight:700}.drg-r .c8.ma{color:var(--ink2)}.drg-x .ms{margin-top:4px}.drg-x .ms i{color:var(--muted)}' +
      '.drg-r .num{font-variant-numeric:tabular-nums;white-space:nowrap}.drg-r .hi{color:#c0392b;font-weight:600}' +
      '.drg-x{border-bottom:1px solid var(--line);padding:7px 12px 10px 43px;font-size:12.5px;line-height:1.45;display:flex;flex-wrap:wrap;gap:8px 18px;background:rgba(127,127,127,.05)}' +
      '.drg-x .tx{flex:1 1 240px;min-width:0}.drg-x .tk{color:#e2711d;font-weight:600}.drg-x .nt{margin-top:4px;padding:4px 7px;border-radius:5px;background:rgba(224,160,32,.16)}' +
      '.drg-x svg{flex:0 0 auto;max-width:100%}.drg-x .cap{font-size:10.5px;color:var(--muted);max-width:300px}' +
      '.drg-foot{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.5;border-top:1px solid var(--line);padding-top:7px}.drg-foot code{font-size:10.5px}' +
      '.drg-narrow .drg-r,.drg-narrow .drg-h,.drg-narrow .drg-m .drg-r,.drg-narrow .drg-m .drg-h{grid-template-columns:26px minmax(90px,1.7fr) minmax(40px,1fr) 38px;gap:0 6px}.drg-narrow .c5,.drg-narrow .c6,.drg-narrow .c7,.drg-narrow .c8{display:none}.drg-narrow .drg-x{padding-left:12px}' +
      '@media (max-width:760px){.drg-r,.drg-h,.drg-m .drg-r,.drg-m .drg-h{grid-template-columns:26px minmax(90px,1.7fr) minmax(40px,1fr) 38px;gap:0 6px}.drg-r .c5,.drg-r .c6,.drg-r .c7,.drg-r .c8,.drg-h .c5,.drg-h .c6,.drg-h .c7,.drg-h .c8{display:none}.drg-x{padding-left:12px}}';
    document.head.append(st); }

  /* the lab's fitted dose curve: y = Ymin + Ymax / (1 + (x / IC50)^slope), x from 0.1 nM to 100 µM on a log axis */
  function curve(d) {
    const W = 300, H = 150, L = 34, R = 8, T = 8, B = 26, x0 = -10, x1 = -4;
    if (d.ic50 == null || d.slope == null || d.ymax == null) return '';
    const X = lg => L + (lg - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - Math.max(0, Math.min(125, v)) / 125) * (H - T - B);
    const f = lg => (d.ymin || 0) + d.ymax / (1 + Math.pow(Math.pow(10, lg) / d.ic50, d.slope));
    let p = ''; for (let i = 0; i <= 120; i++) { const lg = x0 + (x1 - x0) * i / 120, y = f(lg); if (!isFinite(y)) continue; p += (p ? 'L' : 'M') + X(lg).toFixed(1) + ' ' + Y(y).toFixed(1); }
    const li = Math.log10(d.ic50), tick = [[-10, '0.1 nM'], [-8, '10 nM'], [-6, '1 µM'], [-4, '100 µM']];
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Fitted dose curve for ' + esc(d.n) + '">' +
      [0, 50, 100].map(v => '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--line)"/><text x="' + (L - 4) + '" y="' + (Y(v) + 3) + '" text-anchor="end" font-size="9" fill="var(--muted)">' + v + '%</text>').join('') +
      tick.map(t => '<line x1="' + X(t[0]) + '" x2="' + X(t[0]) + '" y1="' + (H - B) + '" y2="' + (H - B + 3) + '" stroke="var(--muted)"/><text x="' + X(t[0]) + '" y="' + (H - B + 13) + '" text-anchor="middle" font-size="9" fill="var(--muted)">' + t[1] + '</text>').join('') +
      (li > x0 && li < x1 ? '<line x1="' + X(li) + '" x2="' + X(li) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--muted)" stroke-dasharray="3 3"/>' : '') +
      '<path d="' + p + '" fill="none" stroke="' + col(d) + '" stroke-width="2"/>' +
      '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 2) + '" text-anchor="middle" font-size="9" fill="var(--muted)">dose →   (cells alive, % of untreated)</text></svg>';
  }

  function rows() {
    const q = (V.q || '').trim().toLowerCase();
    return D.drugs.filter(TEST[V.view]).filter(d => !q || (d.n + ' ' + d.kind).toLowerCase().includes(q)).sort(CMP[V.sort] || CMP.dss);
  }

  function fill(listEl) {
    const R = rows();
    listEl.innerHTML = '<div class="drg-h"><span style="text-align:left">Rank</span><span style="text-align:left">Drug</span><span style="text-align:left" title="' + esc(D.score_help) + '">Score (longer = stronger effect)</span>' +
      '<span title="' + esc(D.score_help) + '">Score</span><span class="c5" title="' + esc(D.ic50_help) + '">Half-effect dose</span><span class="c6" title="' + esc(D.viab_help) + '">Alive at top</span><span class="c7" title="' + esc(D.bbb_help) + '">Brain</span>' + (HASM ? '<span class="c8" title="' + esc(D.meas_help || '') + '">Measured</span>' : '') + '</div>';
    if (!R.length) { const e = document.createElement('div'); e.className = 'drg-r'; e.style.cursor = 'auto'; e.innerHTML = '<span></span><span class="nm" style="grid-column:2/-1;color:var(--muted)">No drug matches.</span>'; listEl.append(e); return; }
    R.forEach(d => {
      const r = document.createElement('div'); r.className = 'drg-r' + (d.taken ? ' tk' : ''); r.tabIndex = 0; r.setAttribute('role', 'button'); r.dataset.n = d.n;
      r.title = d.n + ' · ' + d.kind + (d.taken ? '\n' + d.taken : '') + (d.dup ? '\nListed twice: also as ' + d.dup : '') + '\nClick for the dose curve and notes';
      r.innerHTML = '<span class="rk">' + d.rank + '</span><span class="nm">' + (d.dup ? '<b class="d2" title="' + esc(D.dup_help || 'Listed twice on this panel') + '">×2</b>' : '') + esc(d.n) + '</span><span class="bw"><i style="width:' + Math.max(d.dss > 0 ? 1.5 : 0, d.dss / MAXS * 100).toFixed(1) + '%;background:' + col(d) + '"></i></span>' +
        '<span class="num">' + (+d.dss.toFixed(1)) + '</span><span class="num c5">' + dose(d.ic50) + '</span><span class="num c6">' + pct(d.viab) + '</span><span class="num c7' + (d.bbb > 4 ? ' hi' : '') + '">' + (d.bbb == null ? '–' : d.bbb.toFixed(1)) + '</span>' +
        (HASM ? '<span class="c8' + (d.meas ? d.meas.k === 'human' ? ' mh' : d.meas.k === 'animal' ? ' ma' : '' : '') + '"' + (d.meas ? ' title="' + esc(d.meas.t) + '"' : '') + '>' + (d.meas ? esc(d.meas.s) : '–') + '</span>' : '');
      const tog = () => { V.open = V.open.includes(d.n) ? V.open.filter(n => n !== d.n) : V.open.concat(d.n); save(); fill(listEl); };
      r.onclick = tog; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(); } };
      listEl.append(r);
      if (V.open.includes(d.n)) { const x = document.createElement('div'); x.className = 'drg-x';
        x.innerHTML = '<div class="tx"><b>' + esc(d.n) + '</b> · ' + esc(d.kind) + ' · ' + esc(d.status) +
          (d.taken ? '<div class="tk">' + esc(d.taken) + '</div>' : '') +
          '<div>Rank ' + d.rank + ' of ' + D.drugs.length + ' · score ' + (+d.dss.toFixed(1)) + ' · half-effect dose ' + dose(d.ic50) + ' · ' + pct(d.viab) + ' of cells alive at the top dose · brain score ' + (d.bbb == null ? 'not available' : d.bbb.toFixed(1) + (d.bbb > 4 ? ' (likely to cross)' : '')) + '</div>' +
          (d.meas ? '<div class="ms"><b>Measured brain entry (published studies):</b> ' + esc(d.meas.t) + (d.meas.src ? ' <i>' + esc(d.meas.src) + '</i>' : '') + '</div>' : HASM ? '<div class="ms"><i>Measured brain entry: not looked up.</i></div>' : '') +
          (d.note ? '<div class="nt">' + esc(d.note) + '</div>' : '') + '</div>' +
          '<div>' + curve(d) + '<div class="cap">' + esc(D.curve_help || '') + '</div></div>';
        listEl.append(x); }
    });
  }

  function draw(id, body) {
    BODY = body; body.innerHTML = '';
    body.classList.toggle('drg-narrow', body.clientWidth > 0 && body.clientWidth < 560);
    const btn = (txt, on, fn, tip) => { const b = document.createElement('button'); b.className = 'drg-b' + (on ? ' on' : ''); b.textContent = txt; if (tip) b.title = tip; b.onclick = fn; return b; };
    const lab = t => { const s = document.createElement('span'); s.className = 'lab'; s.textContent = t; return s; };
    const warn = document.createElement('div'); warn.className = 'drg-warn';
    warn.innerHTML = (D.signed ? '' : '<b>' + esc(D.status) + '</b> ') + esc(D.warn || '');
    const intro = document.createElement('div'); intro.className = 'drg-intro'; intro.textContent = D.intro || '';
    const how = document.createElement('div'); how.className = 'drg-how';
    how.innerHTML = (D.how || []).map(h => '<div><b>' + esc(h[0]) + '</b>' + esc(h[1]) + '</div>').join('');
    body.append(warn, intro, how);
    const listEl = document.createElement('div'); listEl.className = 'drg-list' + (HASM ? ' drg-m' : '');
    const bar = document.createElement('div'); bar.className = 'drg-bar'; bar.append(lab('Show'));
    VIEWS.forEach(v => bar.append(btn(v[1] + ' (' + count(v[0]) + ')', V.view === v[0], () => { V.view = v[0]; save(); redraw(); list(); }, v[2])));
    const bar2 = document.createElement('div'); bar2.className = 'drg-bar'; bar2.append(lab('Sort by'));
    SORTS.forEach(s => bar2.append(btn(s[1], V.sort === s[0], () => { V.sort = s[0]; save(); redraw(); })));
    const q = document.createElement('input'); q.className = 'drg-q'; q.type = 'search'; q.placeholder = 'Find a drug'; q.value = V.q || ''; q.setAttribute('aria-label', 'Find a drug by name or kind');
    q.oninput = () => { V.q = q.value; save(); fill(listEl); };
    bar2.append(lab('Find'), q);
    if (V.open.length) bar2.append(btn('Close all', false, () => { V.open = []; save(); fill(listEl); redraw(); }));
    const leg = document.createElement('div'); leg.className = 'drg-leg';
    leg.innerHTML = '<span><i style="background:#e2711d"></i>The patient has had it</span><span><i style="background:#2f6fb0"></i>FDA approved</span><span><i style="background:#98a1ad"></i>Investigational or other</span>' +
      '<span title="' + esc(D.bbb_help) + '">Brain score in red = above 4</span>' +
      (HASM ? '<span title="' + esc(D.meas_help || '') + '"><b style="color:#1e8449">Human</b>Measured column: level measured in human brain tumor</span>' : '') +
      (D.drugs.some(d => d.dup) ? '<span title="' + esc(D.dup_help || '') + '"><b style="font-size:9.5px;border:1px solid #b8860b;color:#b8860b;border-radius:3px;padding:0 3px">×2</b>Listed twice on the panel</span>' : '');
    body.append(bar, bar2, leg, listEl);
    fill(listEl);
    const foot = document.createElement('div'); foot.className = 'drg-foot';
    foot.innerHTML = (D.not_tested ? '<div><b>' + esc(D.not_tested) + '</b></div>' : '') +
      (D.limits || []).map(t => '<div>• ' + esc(t) + '</div>').join('') +
      '<div style="margin-top:4px">' + esc(D.score_help || '') + ' ' + esc(D.ic50_help || '') + ' ' + esc(D.bbb_help || '') + (HASM ? ' ' + esc(D.meas_help || '') : '') + '</div>' +
      (D.sources && D.sources.length ? '<div style="margin-top:4px">Sources: ' + D.sources.map(s => '<code>' + esc(s) + '</code>').join(' · ') + '</div>' : '');
    body.append(foot);
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANEL.title : o.title(id);
  MRD.unit = id => mine(id) ? PANEL.unit : o.unit(id);
  MRD.h0 = id => mine(id) ? PANEL.h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); draw(id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); redraw(); };

  /* Library: Drug test -> the panel, then one row per view of it */
  MRD.section = (el, q) => {
    o.section(el, q);
    const hay = ((D.keywords || '') + ' ' + D.title + ' ' + VIEWS.map(v => v[1]).join(' ') + ' ' + D.drugs.map(d => d.n).join(' ')).toLowerCase();
    if (q && !hay.includes(q)) return;
    const NAME = D.section || 'Drug test';
    const SEC = section(el, 'drug', NAME, D.drugs.length + ' drugs', false, 'sec', q);
    panelBtns(SEC, NAME + ' panel', 'grp:drug', [ID], NAME);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(ID); cb.setAttribute('aria-label', 'Show ' + D.title);
    cb.onclick = e => { e.stopPropagation(); setLabSel([ID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = D.title; nm.title = (D.intro || '') + (D.signed ? '' : '\n' + D.status);
    const n = document.createElement('span'); n.className = 'n'; n.textContent = D.signed ? 'signed' : 'unsigned';
    d.append(cb, nm, onlyBtn('Show only ' + D.title + ' (deselect the others)', () => onlyLab('id:' + ID, [ID], D.title), soloLab && soloLab.key === 'id:' + ID), n);
    d.onclick = () => { cb.checked = !cb.checked; setLabSel([ID], cb.checked); };
    SEC.append(d);
    VIEWS.forEach(v => {
      const e = document.createElement('div'); e.className = 't'; e.title = v[2] + '\nClick: open the panel on this list';
      const on = sel.includes(ID) && V.view === v[0];
      const rb = document.createElement('input'); rb.type = 'checkbox'; rb.checked = on; rb.setAttribute('aria-label', 'List ' + v[1]);
      const go = () => { V.view = v[0]; save(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } };
      rb.onclick = ev => { ev.stopPropagation(); go(); };
      const nm2 = document.createElement('span'); nm2.className = 'nm'; nm2.textContent = '↳ ' + v[1]; nm2.style.paddingLeft = '12px';
      const c = document.createElement('span'); c.className = 'n'; c.textContent = count(v[0]);
      const ok = 'item:drug:' + v[0];
      const only = onlyBtn('Show only the ' + NAME + ' panel, on this list', () => { if (!(soloLab && soloLab.key === ok)) { V.view = v[0]; save(); } onlyLab(ok, [ID], NAME + ' · ' + v[1]); }, soloLab && soloLab.key === ok);
      e.append(rb, nm2, only, c); e.onclick = go; SEC.append(e);
    });
  };

  const saved = store.get('selected', []);
  if (saved.includes(ID) && !sel.includes(ID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
