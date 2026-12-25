/* Imaging → PET → Slice viewer in the Library of the lab viewer (labs.html).
   Loaded after pet_view.js (and the CT files) by make_lab_view.py, only when local/imaging/pet/viewer/ptv.json exists (made outside
   this repo by ../imaging/pet/build_pet_viewer.py). Everything about the patient (dates, hospitals, report wording, numbers,
   pictures) comes from PTV_DATA, never from this code.
   Panel ptv:viewer = one PET/CT at a time, every slice (spacing from the data): pick the scan by its date, the plane (Axial = across
   the body seen from her feet; Front; Side), what to show (PET over CT, PET alone = dark is more sugar uptake as in the whole-body
   pictures, CT alone) and the scale (SUV 0–top for every scan, SUV 0–20 for the brain, or ÷ liver: each scan scaled so its liver matches the median liver,
   as in pet_view.js). The slider, ◀ ▶, the mouse wheel over the picture or ▶ Step through move through the slices; pointing at
   (or tapping) the picture shows the SUV there. Switching scans or planes keeps the same relative position.
   Data: PTV_DATA = {scans: [{date, site, scanner, short, liver, wait_min, ct, suv_top, planes: {axial|coronal|sagittal: {n, w, h, mm, step,
           strips: {p|c: [jpg, …]}}}}], suv_max, enc: 'sqrt', note}. A strip holds up to 40 slices stacked top to bottom (w × h each);
           PET grey g means SUV = suv_max · (g/255)²; CT grey is a soft-tissue window. Served by serve_viewer.py from local/imaging/<strip>. */
(() => {
  if (typeof PTV_DATA === 'undefined' || !PTV_DATA.scans || !PTV_DATA.scans.length) return;
  const S = PTV_DATA.scans.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const ID = 'ptv:viewer', CHUNK = 40, MAX = PTV_DATA.suv_max || 25;
  const TOP = (typeof PET_DATA !== 'undefined' && PET_DATA.suv_top) || 6;
  const REF = (() => { const l = S.map(s => s.liver).filter(Boolean).sort((a, b) => a - b); return l[Math.floor(l.length / 2)] || 2.5; })();
  const PANEL = {title: 'PET · Slice viewer', unit: S.length + ' scans · every ' + S[0].planes.axial.step + ' mm', h0: 600};
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const SHORT = k => (SITE[k] && SITE[k].short) || k, LONG = k => (SITE[k] && SITE[k].long) || k;
  const PLANES = [['axial', 'Axial', 'Across the body, seen from her feet (her right on your left)'], ['coronal', 'Front', 'Front view, slices from front to back (her right on your left)'],
                  ['sagittal', 'Side', 'Side view, slices from her right side to her left (front on the left)']];
  const SHOWS = [['fused', 'PET over CT', 'Sugar uptake in colour over the low-dose CT taken with it'], ['pet', 'PET alone', 'Sugar uptake only: white = none, black = the top of the scale'],
                 ['ct', 'CT alone', 'The low-dose CT taken with the PET (for its corrections; not the diagnostic CT)']];
  const st = Object.assign({date: S[S.length - 1].date, plane: 'coronal', show: 'fused', scale: 'suv', f: 0.5}, store.get('ptv.view', {}), {play: false});
  const save = () => store.set('ptv.view', {date: st.date, plane: st.plane, show: st.show, scale: st.scale, f: st.f});
  const IMGS = new Map(); let BODY = null, timer = null, SUVS = null;
  const img = src => { let im = IMGS.get(src); if (!im) { im = new Image(); im.src = '/imaging/' + src; IMGS.set(src, im); } return im; };
  const btn = (t, tip, on, fn, off) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip; b.setAttribute('aria-pressed', !!on); b.disabled = !!off;
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : '') + (off ? ';opacity:.4' : ''); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const scan = () => S.find(s => s.date === st.date) || S[S.length - 1];
  const P = () => scan().planes[st.plane];
  const idx = () => Math.max(0, Math.min(P().n - 1, Math.round(st.f * (P().n - 1))));
  const BRAIN = 20;   // brain scale: normal grey matter is far above the body scale, so a spot in the brain shows only on a taller scale
  const kOf = s => st.scale === 'liver' && s.liver ? REF / s.liver : 1;      // SUV × k is what the colours show
  const top = () => st.scale === 'brain' ? BRAIN : TOP;
  const where = () => { const p = P(), i = idx(), mm = Math.round(i * p.step);
    return (i + 1) + ' of ' + p.n + ' · ' + (st.plane === 'axial' ? mm + ' mm below the top of the scan' : st.plane === 'coronal' ? mm + ' mm from the front' : mm + ' mm from her right side'); };
  const SUV = new Float32Array(256).map((_, g) => MAX * (g / 255) ** 2);
  // colour for uptake in the fused picture: dark red → red → orange → yellow → white; transparent at the bottom of the scale
  const LO = 0.2;   // colour starts at a fifth of the scale (SUV 1.2 on 0–6), so normal blood and liver are only lightly tinted
  const HOT = t => [Math.min(255, 80 + 400 * t), Math.max(0, Math.min(255, 420 * (t - 0.35))), Math.max(0, Math.min(255, 600 * (t - 0.75)))];
  const slice = (src, i, p, g) => { const im = img(src); if (!im.complete || !im.naturalWidth) return im; g.drawImage(im, 0, (i % CHUNK) * p.h, p.w, p.h, 0, 0, p.w, p.h); return null; };

  function paint() {
    const b = BODY; if (!b || !b.isConnected) return;
    const cv = b.querySelector('canvas.ptvc'); if (!cv) return;
    const s = scan(), p = P(), i = idx(), j = Math.floor(i / CHUNK), g = cv.getContext('2d', {willReadFrequently: true});
    if (cv.width !== p.w || cv.height !== p.h) { cv.width = p.w; cv.height = p.h; }
    const need = st.show === 'ct' ? ['c'] : st.show === 'pet' ? ['p'] : ['p', 'c'];
    const wait = need.map(k => img(p.strips[k][j])).filter(im => !im.complete || !im.naturalWidth);
    if (wait.length) { g.fillStyle = '#000'; g.fillRect(0, 0, p.w, p.h); wait.forEach(im => im.addEventListener('load', paint, {once: true})); return; }
    const k = kOf(s), T = top();
    let pd = null;
    if (need.includes('p')) { slice(p.strips.p[j], i, p, g); pd = g.getImageData(0, 0, p.w, p.h); const v = new Uint8Array(p.w * p.h); for (let q = 0; q < v.length; q++) v[q] = pd.data[q * 4]; SUVS = {w: p.w, h: p.h, d: v}; } else SUVS = null;   // a copy: PET alone recolours pd
    if (st.show === 'pet') {
      const d = pd.data; for (let q = 0; q < d.length; q += 4) { const v = 255 * (1 - Math.min(1, SUV[d[q]] * k / T)); d[q] = d[q + 1] = d[q + 2] = v; }
      g.putImageData(pd, 0, 0);
    } else {
      slice(p.strips.c[j], i, p, g);
      if (st.show === 'fused') {
        const cd = g.getImageData(0, 0, p.w, p.h), c = cd.data, d = pd.data, lo = LO;
        for (let q = 0; q < c.length; q += 4) { const t = Math.min(1, SUV[d[q]] * k / T); if (t <= lo) continue;
          const a = Math.min(1, (t - lo) / 0.4) * 0.8, h = HOT(t); c[q] += (h[0] - c[q]) * a; c[q + 1] += (h[1] - c[q + 1]) * a; c[q + 2] += (h[2] - c[q + 2]) * a; }
        g.putImageData(cd, 0, 0);
      }
    }
    const lab = b.querySelector('.ptvpos'); if (lab) lab.textContent = where();
    const sl = b.querySelector('input.ptvsl'); if (sl && +sl.value !== i) sl.value = i;
    [i - CHUNK, i + CHUNK].forEach(jj => { if (jj >= 0 && jj < p.n) need.forEach(kk => img(p.strips[kk][Math.floor(jj / CHUNK)])); });
  }
  const go = i => { const n = P().n; st.f = n > 1 ? Math.max(0, Math.min(n - 1, i)) / (n - 1) : 0; save(); paint(); };
  function tick() { clearTimeout(timer); timer = null; if (!st.play || !BODY || !BODY.isConnected) return; const n = P().n, i = idx(); go(i >= n - 1 ? 0 : i + 1); timer = setTimeout(tick, 180); }
  function pointAt(e, cv) {
    const out = BODY && BODY.querySelector('.ptvsuv'); if (!out) return;
    if (!SUVS || e.type === 'pointerleave') { out.textContent = SUVS ? 'Point at the picture to see the SUV there' : ''; return; }
    const r = cv.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * SUVS.w), y = Math.floor((e.clientY - r.top) / r.height * SUVS.h);
    if (x < 0 || y < 0 || x >= SUVS.w || y >= SUVS.h) return;
    // the strongest point within 2 pixels (4 mm), so a small bright spot is not missed by a pointer one pixel off
    let m = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < SUVS.w && yy < SUVS.h) m = Math.max(m, SUV[SUVS.d[yy * SUVS.w + xx]]); }
    out.textContent = 'SUV here ≈ ' + (m >= MAX - 0.05 ? MAX + ' or more' : m.toFixed(1)) + (scan().liver ? ' (liver ' + scan().liver.toFixed(1) + ')' : '') + ' · rough: the 2 mm grid and picture compression soften it';
  }

  function draw(id, body) {
    BODY = body; body.innerHTML = ''; clearTimeout(timer); timer = null;
    const hu = body.closest('.cmp'), hs = hu && hu.querySelector('.cmph .u'); if (hs) hs.textContent = MRD.unit(id);   // the title bar names the scan on screen
    const redraw = () => draw(id, body), s = scan();
    const row = mb => { const d = document.createElement('div'); d.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:' + mb + 'px'; body.appendChild(d); return d; };
    const sep = () => { const x = document.createElement('span'); x.style.cssText = 'width:1px;height:16px;background:var(--line);margin:0 4px'; return x; };
    const bar = row(4);
    S.forEach(x => bar.append(btn(fd(x.date).replace(/^(\w+) (\d+), (\d+)$/, '$1 $3'), fd(x.date) + ' · ' + LONG(x.site) + (x.scanner ? ' · ' + x.scanner : '') + '\n' + x.short,
      x.date === st.date, () => { st.date = x.date; save(); redraw(); })));
    const bar2 = row(4);
    PLANES.forEach(([k, t, tip]) => bar2.append(btn(t, tip, st.plane === k, () => { st.plane = k; save(); redraw(); })));
    bar2.append(sep());
    SHOWS.forEach(([k, t, tip]) => bar2.append(btn(t, tip, st.show === k, () => { st.show = k; save(); redraw(); })));
    const bar3 = row(6);
    bar3.append(btn('SUV 0–' + TOP, 'The same SUV scale for every scan (top colour = SUV ' + TOP + ' or more)', st.scale === 'suv', () => { st.scale = 'suv'; save(); redraw(); }, st.show === 'ct'),
      btn('SUV 0–' + BRAIN + ' (brain)', 'A taller scale for the brain, which takes up much more sugar than the body normally: shows spots inside it (top colour = SUV ' + BRAIN + ' or more)', st.scale === 'brain', () => { st.scale = 'brain'; save(); redraw(); }, st.show === 'ct'),
      btn('÷ liver', 'Each scan scaled by its own liver (our 3 cm ball), so a longer wait or a weight change shifts it less', st.scale === 'liver', () => { st.scale = 'liver'; save(); redraw(); }, st.show === 'ct' || !s.liver));
    bar3.append(sep(), btn('◀', 'Previous slice', false, () => { st.play = false; go(idx() - 1); }),
      btn(st.play ? '❚❚' : '▶ Step through', st.play ? 'Stop' : 'Move through every slice', false, () => { st.play = !st.play; redraw(); }),
      btn('▶', 'Next slice', false, () => { st.play = false; go(idx() + 1); }));
    const sl = document.createElement('input'); sl.type = 'range'; sl.min = 0; sl.max = P().n - 1; sl.step = 1; sl.value = idx(); sl.className = 'ptvsl';
    sl.style.cssText = 'width:100%;max-width:520px;display:block;margin:0 auto 4px'; sl.setAttribute('aria-label', 'Slice');
    sl.oninput = () => { st.play = false; go(+sl.value); };
    body.appendChild(sl);
    const p = P(), H = Math.max(200, hOf(id, PANEL.h0) - 190), W = Math.max(200, (body.clientWidth || 600) - 4), k = Math.min(H / p.h, W / p.w, 3);
    const cv = document.createElement('canvas'); cv.className = 'ptvc'; cv.width = p.w; cv.height = p.h;
    cv.style.cssText = 'display:block;margin:0 auto;background:#000;border-radius:4px;cursor:crosshair;width:' + Math.round(p.w * k) + 'px;height:' + Math.round(p.h * k) + 'px';
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'PET ' + st.plane + ' slice, ' + fd(s.date));
    cv.addEventListener('wheel', e => { e.preventDefault(); st.play = false; go(idx() + (e.deltaY > 0 ? 1 : -1)); }, {passive: false});
    ['pointermove', 'pointerdown', 'pointerleave'].forEach(t => cv.addEventListener(t, e => pointAt(e, cv)));
    body.appendChild(cv);
    const cap = document.createElement('div'); cap.style.cssText = 'text-align:center;font-size:11px;line-height:1.35;margin-top:4px;color:var(--muted)';
    const b1 = document.createElement('b'); b1.style.color = 'var(--ink)'; b1.textContent = fd(s.date);
    const pos = document.createElement('span'); pos.className = 'ptvpos';
    const suv = document.createElement('div'); suv.className = 'ptvsuv'; suv.style.minHeight = '15px';
    suv.textContent = st.show === 'ct' || matchMedia('(hover: none)').matches ? '' : 'Point at the picture to see the SUV there';
    cap.append(b1, ' · ' + SHORT(s.site) + (s.wait_min ? ' · ' + s.wait_min + ' min after the injection' : '') + ' · ', pos, document.createElement('br'), (() => { const x = document.createElement('span'); x.className = 'nfHide'; x.textContent = s.short || ''; return x; })(), suv);   // the summary sentence hides with the panel's notes
    body.appendChild(cap);
    const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '6px';
    n.textContent = (st.show === 'ct' ? '' : st.scale === 'liver' && s.liver ? 'Scaled by this scan\'s liver (to a liver of ' + REF.toFixed(1) + '). '
      : 'Same scale for every scan: ' + (st.show === 'pet' ? 'white = SUV 0, black = ' : 'colour starts near SUV ' + (top() * LO).toFixed(1) + ', white = ') + top() + ' or more. ')
      + (PTV_DATA.note || '') + ' Use the slider, ◀ ▶, or the mouse wheel over the picture.';
    body.appendChild(n);
    paint();
    if (st.play) timer = setTimeout(tick, 180);
    if (!body._ptvRO) { let w0 = body.clientWidth; body._ptvRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; draw(id, body); } }); body._ptvRO.observe(body); }
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANEL.title : o.title(id);
  MRD.unit = id => mine(id) ? fd(scan().date) + ' · ' + SHORT(scan().site) : o.unit(id);
  MRD.h0 = id => mine(id) ? PANEL.h0 : o.h0(id);
  MRD.panel = (id, body) => mine(id) ? draw(id, body) : o.panel(id, body);
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); if (BODY && BODY.isConnected) draw(id, BODY); };
  window.ptvOpen = date => S.some(s => s.date === date) ? () => { st.date = date; save(); if (!sel.includes(ID)) setLabSel([ID], true); else MRD.refresh(ID);
    setTimeout(() => { const w = document.querySelector(`.cmp[data-id="${ID}"]`); if (w) w.scrollIntoView({block: 'start', behavior: 'smooth'}); }, 80); } : null;

  /* Library: a row in Imaging → PET (made by pet_view.js), or its own group when that is missing */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !'imaging pet fdg sugar suv slice viewer axial front side fused ct liver scan'.includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (!S0) S0 = section(el, 'img', 'Imaging', '0 groups', true, 'sec', q);
    let G = [...S0.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'PET');
    if (!G) { G = section(S0, 'img:ptv', 'PET', S.length + ' scans', true, 'grp', q);
      const n0 = S0.querySelector(':scope>summary .n'); if (n0 && /group/.test(n0.textContent)) n0.textContent = (parseInt(n0.textContent) + 1) + ' groups'; }
    // the PET group's and the Imaging heading's All / None also show / hide this panel
    [G, S0].forEach(D => D.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; if ((t === 'All' || t === 'None') && !b._ptv) { const f = b.onclick; b._ptv = true;
      b.onclick = e => { f(e); setLabSel([ID], t === 'All'); }; } }));
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(ID); cb.setAttribute('aria-label', 'Compare ' + PANEL.title);
    cb.onclick = e => { e.stopPropagation(); setLabSel([ID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = 'Slice viewer';
    nm.title = 'Scroll through every slice of one PET/CT: axial, front or side view; PET over CT, PET alone or CT alone; SUV under the pointer';
    const n = document.createElement('span'); n.className = 'n'; n.textContent = S.length + ' scans';
    const only = onlyBtn('Show only ' + PANEL.title + ' (deselect the others)', () => onlyLab('id:' + ID, [ID], PANEL.title), soloLab && soloLab.key === 'id:' + ID);
    d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([ID], cb.checked); };
    G.appendChild(d);
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
