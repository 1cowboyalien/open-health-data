/* Tissue cut plan (its own Library section; panel 'l02:cut'): a self-contained 3D model page, shown inside the viewer.
   Built in only if local/l02cut/l02cut.json exists (L02CUT_DATA, made outside this repo):
     {section?, title?, sub?, note?, version?}   (all wording about the patient lives there, not here)
   The page itself is served at /l02-cut/ and its saved settings at /l02-cut/state (serve_viewer.py), read-only:
   the model switches its own controls off and re-reads the settings every few seconds, so it always shows the
   view last saved on the home site. Turning the model by dragging still works.
   Not a time panel. The frame is kept between viewer redraws so the 3D model is not reloaded each time. */
(() => {
  const SID = 'l02:cut', mine = id => id === SID;
  const NAME = L02CUT_DATA.section || 'Tissue cut plan';
  const TITLE = L02CUT_DATA.title || NAME;
  const SUB = L02CUT_DATA.sub || 'read-only 3D model';
  let FRAME = null, _body = null;
  const BODY = () => (_body && _body.isConnected ? _body : null);

  if (!document.getElementById('lcCss')) { const st = document.createElement('style'); st.id = 'lcCss';
    st.textContent = '.lc-wrap{display:flex;flex-direction:column;gap:6px;height:100%}.lc-frame{flex:none;width:100%;height:min(860px,86vh);min-height:420px;border:1px solid var(--line);border-radius:8px;background:#fff}' +
      '.lc-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:11.5px;color:var(--muted)}.lc-bar a{color:var(--accent)}' +
      '.lc-note{font-size:11.5px;line-height:1.4;color:var(--muted);max-width:90ch}';
    document.head.append(st); }

  function frame() {
    if (FRAME) return FRAME;
    const f = document.createElement('iframe'); f.className = 'lc-frame'; f.src = '/l02-cut/'; f.loading = 'lazy';
    f.title = TITLE; f.setAttribute('referrerpolicy', 'no-referrer');
    FRAME = f; return f;
  }

  function draw(body) {
    _body = body;
    if (FRAME && FRAME.parentNode && FRAME.parentNode.parentNode === body) return;   // already showing: leave the model alone
    const w = document.createElement('div'); w.className = 'lc-wrap';
    const bar = document.createElement('div'); bar.className = 'lc-bar';
    bar.innerHTML = '<span>Follows the settings saved on the home site · controls are off here · drag to turn the model</span>' +
      '<a href="/l02-cut/" target="_blank" rel="noopener">Open on its own page ↗</a>';
    w.append(bar, frame());
    if (L02CUT_DATA.note) { const n = document.createElement('div'); n.className = 'lc-note'; n.textContent = L02CUT_DATA.note; w.append(n); }
    body.innerHTML = ''; body.append(w);
  }

  /* ---------- plug into the viewer's hooks ---------- */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? TITLE : o.title(id);
  MRD.unit = id => mine(id) ? SUB : o.unit(id);
  MRD.h0 = id => mine(id) ? 900 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); draw(body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); if (BODY()) draw(BODY()); };
  MRD.section = (el, q) => {
    o.section(el, q);
    const words = ('tissue cut plan slicing slice slices surgery resection specimen lab labs 3d model ' + NAME + ' ' + TITLE).toLowerCase();
    if (q && !words.includes(q)) return;
    const SEC = section(el, 'l02cut', NAME, '1 model', false, 'sec', q);
    if (typeof panelBtns === 'function') panelBtns(SEC, 'tissue cut plan panel', 'grp:l02cut', [SID], NAME);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(SID); cb.setAttribute('aria-label', 'Show ' + NAME);
    cb.onclick = e => { e.stopPropagation(); setLabSel([SID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = TITLE; nm.title = SUB;
    const only = onlyBtn('Show only ' + NAME + ' (deselect the others)', () => onlyLab('id:' + SID, [SID], NAME), soloLab && soloLab.key === 'id:' + SID);
    const cnt = document.createElement('span'); cnt.className = 'n'; cnt.textContent = L02CUT_DATA.version || '3D';
    d.append(cb, nm, only, cnt); d.onclick = () => { cb.checked = !cb.checked; setLabSel([SID], cb.checked); }; SEC.append(d);
  };
  const saved = store.get('selected', []);
  if (saved.includes(SID) && !sel.includes(SID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
