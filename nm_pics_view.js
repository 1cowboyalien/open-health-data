/* Imaging → Bone scan / MUGA (heart) → All pictures in the Library of the lab viewer (labs.html).
   Loaded after nm_view.js by make_lab_view.py, only when local/imaging/nm/pics/nmp.json exists (made outside this repo by
   ../imaging/nm/build_nm_pics.py). Everything about the patient (dates, report wording, pictures) comes from NMP_DATA, never from
   this code.
   Bone scans and MUGA heart scans are flat pictures, not slices, so this is a picture viewer: pick a scan by its date, then step
   through every picture of it (whole body, close-ups, other angles, the scanner's analysis pictures) with ◀ ▶, the small pictures,
   the mouse wheel or ▶ Step through; Darker makes faint uptake easier to see. Panels nmp:bone and nmp:muga share the code; each
   has a row in its own Library group (made by nm_view.js), or its own group when that is missing.
   Data: NMP_DATA = {scans: [{date, kind: bone|muga, site, short, pics: [{file, name, what, view, minutes, mm, w, h}]}], note};
         pictures (uptake dark on white) are served by serve_viewer.py from local/imaging/<file> (.jpg). */
(() => {
  if (typeof NMP_DATA === 'undefined' || !NMP_DATA.scans || !NMP_DATA.scans.length) return;
  const ALL = NMP_DATA.scans.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const KINDS = {bone: {id: 'nmp:bone', group: 'Bone scan', title: 'Bone scan · All pictures', what: 'bone scans'},
                 muga: {id: 'nmp:muga', group: 'MUGA (heart)', title: 'MUGA (heart) · All pictures', what: 'heart scans'}};
  const K = Object.keys(KINDS).filter(k => ALL.some(s => s.kind === k));
  if (!K.length) return;
  const IDS = Object.fromEntries(K.map(k => [KINDS[k].id, k]));
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const SHORT = k => (SITE[k] && SITE[k].short) || k, LONG = k => (SITE[k] && SITE[k].long) || k;
  const S = k => ALL.filter(s => s.kind === k);
  const st = Object.assign({}, ...K.map(k => ({[k]: {date: S(k)[S(k).length - 1].date, i: 0}})), {dark: 1}, store.get('nmp.view', {}));
  K.forEach(k => { if (!st[k] || !S(k).some(s => s.date === st[k].date)) st[k] = {date: S(k)[S(k).length - 1].date, i: 0}; });
  const save = () => store.set('nmp.view', Object.assign({dark: st.dark}, ...K.map(k => ({[k]: st[k]}))));
  const BODIES = new Map(), IMGS = new Map(); let timer = null, playing = null;
  const img = src => { let im = IMGS.get(src); if (!im) { im = new Image(); im.src = '/imaging/' + src; IMGS.set(src, im); } return im; };
  const btn = (t, tip, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip; b.setAttribute('aria-pressed', !!on);
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : ''); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const scan = k => S(k).find(s => s.date === st[k].date) || S(k)[S(k).length - 1];
  const cur = k => { const s = scan(k); return Math.max(0, Math.min(s.pics.length - 1, st[k].i || 0)); };

  // display size for one picture: fits the panel width and height; a whole body (four times taller than wide) gets more height
  const fit = (cv, p, body) => { const H = Math.max(200, hOf(body._nmpId, 560) - 200, p.h > 2 * p.w ? 620 : 0), W = Math.max(200, (body.clientWidth || 600) - 4),
    z = Math.min(H / p.h, W / p.w, 3); cv.style.width = Math.round(p.w * z) + 'px'; cv.style.height = Math.round(p.h * z) + 'px'; };
  function paint(k) {
    const b = BODIES.get(KINDS[k].id); if (!b || !b.isConnected) return;
    const cv = b.querySelector('canvas.nmpc'); if (!cv) return;
    const s = scan(k), i = cur(k), p = s.pics[i], im = img(p.file), g = cv.getContext('2d', {willReadFrequently: true});
    if (cv.width !== p.w || cv.height !== p.h) { cv.width = p.w; cv.height = p.h; }
    fit(cv, p, b);
    if (!im.complete || !im.naturalWidth) { g.fillStyle = '#fff'; g.fillRect(0, 0, p.w, p.h); im.addEventListener('load', () => paint(k), {once: true}); return; }
    g.drawImage(im, 0, 0, p.w, p.h);
    if (st.dark > 1) {   // darker: uptake (darkness) times the slider, white stays white
      const d = g.getImageData(0, 0, p.w, p.h), a = d.data, kk = st.dark;
      for (let q = 0; q < a.length; q += 4) { const v = 255 - Math.min(255, (255 - a[q]) * kk); a[q] = a[q + 1] = a[q + 2] = v; }
      g.putImageData(d, 0, 0);
    }
    const cap = b.querySelector('.nmpcap');
    if (cap) { cap.innerHTML = ''; const t = document.createElement('b'); t.style.color = 'var(--ink)'; t.textContent = p.name;
      cap.append(t, p.view ? ' · ' + p.view : '', ' · ' + (i + 1) + ' of ' + s.pics.length, document.createElement('br'),
        p.what + (p.minutes ? ' · counted for ' + (p.minutes < 1 ? Math.round(p.minutes * 60) + ' s' : p.minutes + ' min') : '') + (p.mm ? ' · ' + p.mm + ' mm a pixel' : '')); }
    b.querySelectorAll('.nmpth').forEach((t, j) => { t.style.outline = j === i ? '2px solid var(--accent)' : 'none'; });
  }
  const go = (k, i) => { const n = scan(k).pics.length; st[k].i = ((i % n) + n) % n; save(); paint(k); };
  function stop() { clearTimeout(timer); timer = null; playing = null; }
  function tick() { if (!playing) return; const b = BODIES.get(KINDS[playing].id); if (!b || !b.isConnected) return stop(); go(playing, cur(playing) + 1); timer = setTimeout(tick, 1400); }

  function draw(id, body) {
    const k = IDS[id]; BODIES.set(id, body); body.innerHTML = '';
    if (playing === k) { clearTimeout(timer); timer = setTimeout(tick, 1400); }
    const hu = body.closest('.cmp'), hs = hu && hu.querySelector('.cmph .u'); if (hs) hs.textContent = MRD.unit(id);   // the title bar names the scan on screen
    const redraw = () => draw(id, body), s = scan(k), list = S(k);
    const row = mb => { const d = document.createElement('div'); d.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:' + mb + 'px'; body.appendChild(d); return d; };
    const bar = row(4);
    list.forEach(x => bar.append(btn(fd(x.date), fd(x.date) + ' · ' + LONG(x.site) + ' · ' + x.pics.length + ' pictures\n' + x.short,
      x.date === st[k].date, () => { st[k] = {date: x.date, i: 0}; save(); redraw(); })));
    const bar2 = row(6);
    bar2.append(btn('◀', 'Previous picture', false, () => { stop(); go(k, cur(k) - 1); }),
      btn(playing === k ? '❚❚' : '▶ Step through', playing === k ? 'Stop' : 'Show every picture in turn', false, () => { if (playing === k) stop(); else { stop(); playing = k; timer = setTimeout(tick, 1400); } redraw(); }),
      btn('▶', 'Next picture', false, () => { stop(); go(k, cur(k) + 1); }));
    const lab = document.createElement('label'); lab.style.cssText = 'font-size:11px;color:var(--muted);display:flex;align-items:center;gap:4px;margin-left:8px';
    const dk = document.createElement('input'); dk.type = 'range'; dk.min = 1; dk.max = 4; dk.step = 0.25; dk.value = st.dark; dk.style.width = '90px'; dk.setAttribute('aria-label', 'Darker');
    dk.oninput = () => { st.dark = +dk.value; save(); paint(k); };
    lab.append('Darker', dk); bar2.append(lab);
    // the scan's pictures, small, in order
    const th = document.createElement('div'); th.style.cssText = 'display:flex;gap:4px;overflow-x:auto;padding:2px;margin-bottom:6px';
    s.pics.forEach((p, j) => { const t = document.createElement('img'); t.className = 'nmpth'; t.src = '/imaging/' + p.file; t.alt = p.name + (p.view ? ', ' + p.view : '');
      t.title = p.name + (p.view ? ' · ' + p.view : ''); t.style.cssText = 'height:58px;width:auto;flex:none;background:#fff;border-radius:3px;cursor:pointer';
      t.onclick = () => { stop(); go(k, j); }; th.appendChild(t); });
    body.appendChild(th);
    const p = s.pics[cur(k)]; body._nmpId = id;
    const cv = document.createElement('canvas'); cv.className = 'nmpc'; cv.width = p.w; cv.height = p.h;
    cv.style.cssText = 'display:block;margin:0 auto;background:#fff;border-radius:4px'; fit(cv, p, body);
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', KINDS[k].group + ' picture, ' + fd(s.date));
    cv.addEventListener('wheel', e => { e.preventDefault(); stop(); go(k, cur(k) + (e.deltaY > 0 ? 1 : -1)); }, {passive: false});
    body.appendChild(cv);
    const cap = document.createElement('div'); cap.className = 'nmpcap'; cap.style.cssText = 'text-align:center;font-size:11px;line-height:1.35;margin-top:4px;color:var(--muted)';
    body.appendChild(cap);
    const r = document.createElement('div'); r.style.cssText = 'text-align:center;font-size:11px;margin-top:2px';
    r.textContent = fd(s.date) + ' · ' + SHORT(s.site) + ' · report: ' + s.short;
    body.appendChild(r);
    const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '6px'; n.textContent = NMP_DATA.note || '';
    body.appendChild(n);
    paint(k);
    if (!body._nmpRO) { let w0 = body.clientWidth; body._nmpRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; draw(id, body); } }); body._nmpRO.observe(body); }
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id in IDS;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? KINDS[IDS[id]].title : o.title(id);
  MRD.unit = id => mine(id) ? fd(scan(IDS[id]).date) + ' · ' + scan(IDS[id]).pics.length + ' pictures' : o.unit(id);
  MRD.h0 = id => mine(id) ? 560 : o.h0(id);
  MRD.panel = (id, body) => mine(id) ? draw(id, body) : o.panel(id, body);
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) draw(id, b); };
  window.nmpOpen = date => { const s = ALL.find(x => x.date === date); if (!s) return null; const id = KINDS[s.kind].id;
    return () => { st[s.kind] = {date, i: 0}; save(); if (!sel.includes(id)) setLabSel([id], true); else MRD.refresh(id);
      setTimeout(() => { const w = document.querySelector(`.cmp[data-id="${id}"]`); if (w) w.scrollIntoView({block: 'start', behavior: 'smooth'}); }, 80); }; };

  /* Library: an "All pictures" row in Imaging → Bone scan and → MUGA (heart) (made by nm_view.js) */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !'imaging nuclear medicine bone scan muga heart pictures all views close-up skull chest pelvis'.includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (!S0) S0 = section(el, 'img', 'Imaging', '0 groups', true, 'sec', q);
    K.forEach(k => {
      const id = KINDS[k].id;
      let G = [...S0.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === KINDS[k].group);
      if (!G) G = section(S0, 'img:nmp' + k, KINDS[k].group, S(k).length + ' scans', true, 'grp', q);
      [G, S0].forEach(D => D.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; const tag = '_nmp' + k;
        if ((t === 'All' || t === 'None') && !b[tag]) { const f = b.onclick; b[tag] = true; b.onclick = e => { f(e); setLabSel([id], t === 'All'); }; } }));
      const d = document.createElement('div'); d.className = 't';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(id); cb.setAttribute('aria-label', 'Compare ' + KINDS[k].title);
      cb.onclick = e => { e.stopPropagation(); setLabSel([id], cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = 'All pictures';
      nm.title = 'Every picture of each ' + KINDS[k].what.replace(/s$/, '') + ': whole body or heart, close-ups and other angles; step through them one by one';
      const n = document.createElement('span'); n.className = 'n'; n.textContent = S(k).reduce((a, s) => a + s.pics.length, 0) + ' pictures';
      const only = onlyBtn('Show only ' + KINDS[k].title + ' (deselect the others)', () => onlyLab('id:' + id, [id], KINDS[k].title), soloLab && soloLab.key === 'id:' + id);
      d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([id], cb.checked); };
      G.appendChild(d);
    });
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
