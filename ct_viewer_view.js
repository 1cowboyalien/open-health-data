/* Imaging → CT → Body slice viewer in the Library of the lab viewer (labs.html).
   Loaded after ct_view.js by make_lab_view.py, only when local/imaging/ct/viewer/ctv.json exists (made outside this repo by
   ../imaging/ct/build_ct_viewer.py). Everything about the patient (dates, hospitals, report wording, pictures) comes from CTV_DATA,
   never from this code.
   Panel ctv:viewer = one body CT at a time, every slice (one each 4.5 mm, from the data): pick the scan by its date, the plane (Axial = across the body
   seen from her feet; Front; Side) and the window (Soft tissue; Lung on chest scans); the slider, ◀ ▶, the mouse wheel over the
   picture or ▶ Step through move through the slices. Scans are lined up at the top of the liver (scan.dome, found by the builder):
   switching scans in the axial plane keeps the same level relative to it, and the front and side views share one frame in which
   it sits on the same row for every scan. Switching planes (and scans in the front and side views) keeps the same relative position.
   Its Library row goes into the CT group that ct_view.js makes (or its own "Body CT" group when that is missing).
   Data: CTV_DATA = {scans: [{date, site, region, contrast, short, wins, planes: {axial|coronal|sagittal: {n, w, h, mm, step,
           strips: {a|b: [jpg, …]}}}, dome?}], note}. dome = the row of the top of the liver in the front and side
           pictures (head end first, planes.coronal.mm a pixel); the axial slice there is dome × mm / step. A strip holds up to 40 slices stacked top to bottom (w × h each); served by
           serve_viewer.py from local/imaging/<strip> (.jpg). */
(() => {
  if (typeof CTV_DATA === 'undefined' || !CTV_DATA.scans || !CTV_DATA.scans.length) return;
  const S = CTV_DATA.scans.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const ID = 'ctv:viewer', CHUNK = 40;
  const PANEL = {title: 'CT · Body slice viewer', unit: S.length + ' body scans · every ' + S[0].planes.axial.step + ' mm', h0: 560};
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const SHORT = k => (SITE[k] && SITE[k].short) || k, LONG = k => (SITE[k] && SITE[k].long) || k;
  const REG = {'chest-abdomen-pelvis': 'chest, abdomen, pelvis', chest: 'chest', 'abdomen-pelvis': 'abdomen, pelvis'};
  const PLANES = [['axial', 'Axial', 'Across the body, seen from her feet (her right on your left)'], ['coronal', 'Front', 'Front view, slices from front to back (her right on your left)'],
                  ['sagittal', 'Side', 'Side view, slices from her right side to her left (front on the left)']];
  const st = Object.assign({date: S[S.length - 1].date, plane: 'axial', win: 'a', f: 0.35}, store.get('ctv.view', {}), {play: false});
  const save = () => store.set('ctv.view', {date: st.date, plane: st.plane, win: st.win, f: st.f});
  const IMGS = new Map(); let BODY = null, timer = null;
  const img = src => { let im = IMGS.get(src); if (!im) { im = new Image(); im.src = '/imaging/' + src; IMGS.set(src, im); } return im; };
  const btn = (t, tip, on, fn, off) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip; b.setAttribute('aria-pressed', !!on); b.disabled = !!off;
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : '') + (off ? ';opacity:.4' : ''); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const scan = () => S.find(s => s.date === st.date) || S[S.length - 1];
  const P = () => scan().planes[st.plane];
  const idx = () => Math.max(0, Math.min(P().n - 1, Math.round(st.f * (P().n - 1))));
  // the top of the liver: mm below the top of a scan's pictures (null when the builder did not find it)
  const domeMm = s => s.dome == null ? null : s.dome * s.planes.coronal.mm;
  const level = (s, i) => i * s.planes.axial.step - domeMm(s);   // an axial slice's mm below the top of the liver (negative = above)
  // front and side views: one frame for every scan, the top of the liver on the same row (a scan without it sits at the top)
  const UP = Math.max(0, ...S.map(s => s.dome == null ? 0 : s.dome));
  const off = s => s.dome == null ? 0 : UP - s.dome;
  const FRAME = Object.fromEntries(['coronal', 'sagittal'].map(k => [k, {w: Math.max(...S.map(s => s.planes[k].w)), h: Math.max(...S.map(s => off(s) + s.planes[k].h))}]));
  const dims = () => st.plane === 'axial' ? {w: P().w, h: P().h} : FRAME[st.plane];
  const pickScan = date => {   // in the axial plane, stay at the same level relative to the top of the liver (nearest slice the new scan has)
    const a = scan(), b = S.find(s => s.date === date); if (!b) return;
    if (st.plane === 'axial' && a.dome != null && b.dome != null && a !== b) {
      if (st.lv == null) st.lv = level(a, idx());   // the level asked for, kept across switches so rounding to whole slices does not drift
      const n = b.planes.axial.n, j = Math.max(0, Math.min(n - 1, Math.round((st.lv + domeMm(b)) / b.planes.axial.step)));
      st.f = n > 1 ? j / (n - 1) : 0; }
    st.date = date; };
  const where = () => { const p = P(), i = idx(), mm = Math.round(i * p.step), s = scan();
    if (st.plane === 'axial' && s.dome != null) { const lv = level(s, i), cm = Math.abs(lv) / 10;
      return (i + 1) + ' of ' + p.n + ' · ' + (Math.abs(lv) < 3 ? 'at the top of the liver' : (cm < 10 ? cm.toFixed(1) : Math.round(cm)) + ' cm ' + (lv < 0 ? 'above' : 'below') + ' the top of the liver'); }
    return (i + 1) + ' of ' + p.n + ' · ' + (st.plane === 'axial' ? mm + ' mm below the top of the scan' : st.plane === 'coronal' ? mm + ' mm from the front' : mm + ' mm from her right side'); };

  function paint() {
    const b = BODY; if (!b || !b.isConnected) return;
    const cv = b.querySelector('canvas.ctvc'); if (!cv) return;
    const p = P(), i = idx(), win = scan().wins.includes(st.win) ? st.win : 'a', im = img(p.strips[win][Math.floor(i / CHUNK)]);
    const g = cv.getContext('2d'), D = dims(), x0 = Math.floor((D.w - p.w) / 2), y0 = st.plane === 'axial' ? 0 : off(scan());
    if (cv.width !== D.w || cv.height !== D.h) { cv.width = D.w; cv.height = D.h; }
    g.fillStyle = '#000'; g.fillRect(0, 0, D.w, D.h);
    if (!im.complete || !im.naturalWidth) { im.addEventListener('load', paint, {once: true}); return; }
    g.drawImage(im, 0, (i % CHUNK) * p.h, p.w, p.h, x0, y0, p.w, p.h);
    const lab = b.querySelector('.ctvpos'); if (lab) lab.textContent = where();
    const sl = b.querySelector('input.ctvsl'); if (sl && +sl.value !== i) sl.value = i;
    // fetch the neighbouring strips ahead, so scrolling does not wait
    [i - CHUNK, i + CHUNK].forEach(j => { if (j >= 0 && j < p.n) img(p.strips[win][Math.floor(j / CHUNK)]); });
  }
  const go = i => { const n = P().n; st.f = n > 1 ? Math.max(0, Math.min(n - 1, i)) / (n - 1) : 0; st.lv = null; save(); paint(); };   // a slice chosen by hand sets a new level
  function tick() { clearTimeout(timer); timer = null; if (!st.play || !BODY || !BODY.isConnected) return; const n = P().n, i = idx(); go(i >= n - 1 ? 0 : i + 1); timer = setTimeout(tick, 180); }

  function draw(id, body) {
    BODY = body; body.innerHTML = ''; clearTimeout(timer); timer = null;
    const hu = body.closest('.cmp'), hs = hu && hu.querySelector('.cmph .u'); if (hs) hs.textContent = MRD.unit(id);   // the title bar names the scan on screen
    const redraw = () => draw(id, body), s = scan();
    if (!s.wins.includes(st.win)) st.win = 'a';
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:4px';
    S.forEach(x => bar.append(btn(fd(x.date).replace(/^(\w+) (\d+), (\d+)$/, '$1 $3'), fd(x.date) + ' · ' + LONG(x.site) + ' · ' + (REG[x.region] || x.region) + '\n' + x.short,
      x.date === st.date, () => { pickScan(x.date); save(); redraw(); })));
    body.appendChild(bar);
    const bar2 = document.createElement('div'); bar2.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:6px';
    PLANES.forEach(([k, t, tip]) => bar2.append(btn(t, tip, st.plane === k, () => { st.plane = k; st.lv = null; save(); redraw(); })));
    const sep = document.createElement('span'); sep.style.cssText = 'width:1px;height:16px;background:var(--line);margin:0 4px'; bar2.append(sep);
    bar2.append(btn('Soft tissue', 'Soft-tissue window: organs, lymph nodes, vessels', st.win === 'a', () => { st.win = 'a'; save(); redraw(); }),
      btn('Lung', s.wins.includes('b') ? 'Lung window: lung tissue and nodules' : 'Lung window: chest scans only', st.win === 'b', () => { st.win = 'b'; save(); redraw(); }, !s.wins.includes('b')));
    const sep2 = sep.cloneNode(); bar2.append(sep2);
    bar2.append(btn('◀', 'Previous slice', false, () => { st.play = false; go(idx() - 1); }),
      btn(st.play ? '❚❚' : '▶ Step through', st.play ? 'Stop' : 'Move through every slice', false, () => { st.play = !st.play; redraw(); }),
      btn('▶', 'Next slice', false, () => { st.play = false; go(idx() + 1); }));
    body.appendChild(bar2);
    const sl = document.createElement('input'); sl.type = 'range'; sl.min = 0; sl.max = P().n - 1; sl.step = 1; sl.value = idx(); sl.className = 'ctvsl';
    sl.style.cssText = 'width:100%;max-width:520px;display:block;margin:0 auto 4px'; sl.setAttribute('aria-label', 'Slice');
    sl.oninput = () => { st.play = false; go(+sl.value); };
    body.appendChild(sl);
    const p = dims(), H = Math.max(200, hOf(id, PANEL.h0) - 150), W = Math.max(200, (body.clientWidth || 600) - 4), k = Math.min(H / p.h, W / p.w, 2.2);
    const cv = document.createElement('canvas'); cv.className = 'ctvc'; cv.width = p.w; cv.height = p.h;
    cv.style.cssText = 'display:block;margin:0 auto;background:#000;border-radius:4px;width:' + Math.round(p.w * k) + 'px;height:' + Math.round(p.h * k) + 'px';
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'CT ' + st.plane + ' slice, ' + fd(s.date));
    cv.addEventListener('wheel', e => { e.preventDefault(); st.play = false; go(idx() + (e.deltaY > 0 ? 1 : -1)); }, {passive: false});
    body.appendChild(cv);
    const cap = document.createElement('div'); cap.style.cssText = 'text-align:center;font-size:11px;line-height:1.35;margin-top:4px;color:var(--muted)';
    const b1 = document.createElement('b'); b1.style.color = 'var(--ink)'; b1.textContent = fd(s.date);
    const pos = document.createElement('span'); pos.className = 'ctvpos';
    cap.append(b1, ' · ' + SHORT(s.site) + ' · ' + (REG[s.region] || s.region) + (s.contrast ? ' · contrast' : '') + ' · ', pos, document.createElement('br'), (() => { const x = document.createElement('span'); x.className = 'nfHide'; x.textContent = s.short || ''; return x; })());   // the summary sentence hides with the panel's notes
    body.appendChild(cap);
    const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '6px';
    n.textContent = (CTV_DATA.note || '') + (S.some(x => x.dome != null) ? ' Scans are lined up at the top of the liver (the dome of the right diaphragm): choosing another date in the axial view stays at the same level, and the front and side views put it at the same height. Breathing can still move organs by 1 to 3 cm.' : '') +
      ' Use the slider, ◀ ▶, or the mouse wheel over the picture.';
    body.appendChild(n);
    paint();
    if (st.play) timer = setTimeout(tick, 180);
    if (!body._ctvRO) { let w0 = body.clientWidth; body._ctvRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; draw(id, body); } }); body._ctvRO.observe(body); }
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANEL.title : o.title(id);
  MRD.unit = id => mine(id) ? fd(scan().date) + ' · ' + (REG[scan().region] || scan().region) : o.unit(id);
  MRD.h0 = id => mine(id) ? PANEL.h0 : o.h0(id);
  MRD.panel = (id, body) => mine(id) ? draw(id, body) : o.panel(id, body);
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); if (BODY && BODY.isConnected) draw(id, BODY); };
  window.ctvOpen = date => S.some(s => s.date === date) ? () => { pickScan(date); save(); if (!sel.includes(ID)) setLabSel([ID], true); else MRD.refresh(ID);
    setTimeout(() => { const w = document.querySelector(`.cmp[data-id="${ID}"]`); if (w) w.scrollIntoView({block: 'start', behavior: 'smooth'}); }, 80); } : null;

  /* Library: a row in Imaging → CT (made by ct_view.js), or its own group when that is missing */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !'imaging ct body slice viewer axial chest abdomen pelvis lung soft tissue scan'.includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (!S0) S0 = section(el, 'img', 'Imaging', '0 groups', true, 'sec', q);
    let G = [...S0.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'CT');
    if (!G) { G = section(S0, 'img:ctv', 'Body CT', S.length + ' scans', true, 'grp', q);
      const n0 = S0.querySelector(':scope>summary .n'); if (n0 && /group/.test(n0.textContent)) n0.textContent = (parseInt(n0.textContent) + 1) + ' groups'; }
    // the CT group's and the Imaging heading's All / None also show / hide this panel
    [G, S0].forEach(D => D.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; if ((t === 'All' || t === 'None') && !b._ctv) { const f = b.onclick; b._ctv = true;
      b.onclick = e => { f(e); setLabSel([ID], t === 'All'); }; } }));
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(ID); cb.setAttribute('aria-label', 'Compare ' + PANEL.title);
    cb.onclick = e => { e.stopPropagation(); setLabSel([ID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = 'Body slice viewer';
    nm.title = 'Scroll through every slice of one body CT: axial, front or side view; soft-tissue or lung window';
    const n = document.createElement('span'); n.className = 'n'; n.textContent = S.length + ' scans';
    const only = onlyBtn('Show only ' + PANEL.title + ' (deselect the others)', () => onlyLab('id:' + ID, [ID], PANEL.title), soloLab && soloLab.key === 'id:' + ID);
    d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([ID], cb.checked); };
    G.appendChild(d);
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
