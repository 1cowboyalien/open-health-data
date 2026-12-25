/* Signalling web (its own Library section; panel 'pw:web'): a self-contained 3D page shown inside the viewer — every
   mutated gene in the tumor, every protein two or more of those genes are published to touch, and the lines between
   them, so you can see where separate mutations meet on the same pathway.
   Built in only if local/pathways/pathways.json exists (PATHWAYS_DATA, made outside this repo):
     {section?, title?, sub?, note?, count?, keywords?, hint?, views?: [[key, label, tip]]}
   (all wording about the patient lives there and in the page, not here)
   The page itself is served read-only at /pathway-web/ (serve_viewer.py = local/pathways/page.html). A view key is
   passed to the page as its address hash (/pathway-web/?embed=1#<key>); the page follows hash changes without reloading.
   Library: the panel row, then one row per view; each has "only".
   Not a time panel. The frame is kept between viewer redraws so the page is not reloaded each time. */
(() => {
  const D = PATHWAYS_DATA || {}, SID = 'pw:web', mine = id => id === SID;
  const NAME = D.section || 'Signalling web';
  const TITLE = D.title || NAME;
  const SUB = D.sub || 'where the mutations meet';
  const VIEWS = (D.views || []).filter(v => v && /^[a-z0-9_-]+$/i.test(v[0]));
  const V = Object.assign({view: VIEWS.length ? VIEWS[0][0] : ''}, store.get('pw.view', {}));
  if (VIEWS.length && !VIEWS.some(v => v[0] === V.view)) V.view = VIEWS[0][0];
  const save = () => store.set('pw.view', V);
  const AT = '/pathway-web/?embed=1';
  let FRAME = null, _body = null;
  const BODY = () => (_body && _body.isConnected ? _body : null);

  if (!document.getElementById('pwCss')) { const st = document.createElement('style'); st.id = 'pwCss';
    st.textContent = '.pw-wrap{display:flex;flex-direction:column;gap:6px;height:100%}.pw-frame{flex:none;width:100%;height:min(860px,86vh);min-height:460px;border:1px solid var(--line);border-radius:8px;background:#0c1016}' +
      '.pw-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:11.5px;color:var(--muted)}.pw-bar a{color:var(--accent)}' +
      '.pw-note{font-size:11.5px;line-height:1.4;color:var(--muted);max-width:90ch}';
    document.head.append(st); }

  function frame() {
    if (FRAME) return FRAME;
    const f = document.createElement('iframe'); f.className = 'pw-frame'; f.src = AT + (V.view ? '#' + V.view : ''); f.loading = 'lazy';
    f.title = TITLE; f.setAttribute('referrerpolicy', 'no-referrer');
    FRAME = f; return f;
  }
  /* show one view: a hash change only, so the page is not reloaded */
  function setView(k) {
    V.view = k; save();
    if (!FRAME) return;
    FRAME.src = AT + '#' + k;   // only the hash differs: no reload; and a frame put back by a viewer redraw opens on this view
  }

  function draw(body) {
    _body = body;
    if (FRAME && FRAME.parentNode && FRAME.parentNode.parentNode === body) return;   // already showing: leave the page alone
    const w = document.createElement('div'); w.className = 'pw-wrap';
    const bar = document.createElement('div'); bar.className = 'pw-bar';
    const s = document.createElement('span'); s.textContent = D.hint || 'Drag to turn · scroll or pinch to zoom · tap a ball to read it';
    const a = document.createElement('a'); a.href = '/pathway-web/'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open on its own page ↗';
    bar.append(s, a);
    w.append(bar, frame());
    if (D.note) { const n = document.createElement('div'); n.className = 'pw-note'; n.textContent = D.note; w.append(n); }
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
    const words = ('signalling signaling pathway pathways web network interactions overlap shared partners omnipath 3d graph genes ' + (D.keywords || '') + ' ' + NAME + ' ' + TITLE + ' ' + VIEWS.map(v => v[1]).join(' ')).toLowerCase();
    if (q && !words.includes(q)) return;
    const SEC = section(el, 'pathways', NAME, VIEWS.length ? VIEWS.length + ' views' : '1 page', false, 'sec', q);
    if (typeof panelBtns === 'function') panelBtns(SEC, NAME + ' panel', 'grp:pathways', [SID], NAME);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(SID); cb.setAttribute('aria-label', 'Show ' + NAME);
    cb.onclick = e => { e.stopPropagation(); setLabSel([SID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = TITLE; nm.title = SUB;
    const only = onlyBtn('Show only ' + NAME + ' (deselect the others)', () => onlyLab('id:' + SID, [SID], NAME), soloLab && soloLab.key === 'id:' + SID);
    const cnt = document.createElement('span'); cnt.className = 'n'; cnt.textContent = D.count || '3D';
    d.append(cb, nm, only, cnt); d.onclick = () => { cb.checked = !cb.checked; setLabSel([SID], cb.checked); }; SEC.append(d);
    /* one row per view: click = open the panel on that view; "only" = this panel alone, on that view */
    VIEWS.forEach(v => {
      const r = document.createElement('div'); r.className = 't'; r.style.paddingLeft = '22px';
      const on = sel.includes(SID) && V.view === v[0];
      const dot = document.createElement('span'); dot.textContent = on ? '●' : '○'; dot.style.cssText = 'width:14px;text-align:center;font-size:10px;color:var(--muted)';
      const n2 = document.createElement('span'); n2.className = 'nm'; n2.textContent = v[1]; if (v[2]) n2.title = v[2];
      const ok = 'item:pw:' + v[0];
      const o2 = onlyBtn('Show only the ' + NAME + ' panel, on ' + v[1], () => { if (!(soloLab && soloLab.key === ok)) setView(v[0]); onlyLab(ok, [SID], NAME + ' · ' + v[1]); }, soloLab && soloLab.key === ok);
      r.append(dot, n2, o2);
      r.onclick = () => { setView(v[0]); if (!sel.includes(SID)) setLabSel([SID], true); else list(); };
      SEC.append(r);
    });
  };
  const saved = store.get('selected', []);
  if (saved.includes(SID) && !sel.includes(SID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
