/* Imaging → Spine MRI in the Library of the lab viewer (labs.html).
   Loaded after the other imaging files by make_lab_view.py, only when local/imaging/spine/spine.json exists (made outside this repo
   by ../imaging/spine/build_spine.py). Everything about the patient (dates, hospitals, scanners, report wording, pictures) comes
   from SPINE_DATA, never from this code.
   Panels (same hooks as the other imaging panels):
     spine:dates  = every spine MRI visit on the shared time axis, one row per hospital; the report's summary on hover; click = slice viewer
     spine:viewer = a slice viewer of the whole spine, side view (front on the left, head at the top): each visit's regions joined top to
                    bottom by the scanner's own coordinates (cut at the middle of where two regions overlap), all visits side by side at
                    one mm scale; a slider moves every visit to the same distance right or left of the middle of the spine; kind of picture:
                    T1 after contrast (default), T2 (fluid bright), T1 before contrast; click a visit to see it alone and larger.
   Data: SPINE_DATA = {visits: [{date, site, hospital, field, model, exams, short, series: [{region, seq, desc, sprite, n, x: [mm per slice],
           y0, ztop, w, h, field, model, fat_sat}]}], seqs: [{key, label}], note}. A sprite holds a series' slices stacked top to bottom,
           w × h pixels each at 1 mm per pixel; served by serve_viewer.py from local/imaging/<sprite> (.jpg).
   window.spineOpen(date) lets the All imaging panel open a visit here. */
(() => {
  if (typeof SPINE_DATA === 'undefined' || !SPINE_DATA.visits || !SPINE_DATA.visits.length) return;
  const V = SPINE_DATA.visits.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const ID = 'spine:dates', IDV = 'spine:viewer';
  const PANELS = {[ID]: {title: 'Spine MRI · Scan dates', unit: V.length + ' visits', h0: 110},
                  [IDV]: {title: 'Spine MRI · Slice viewer', unit: 'side view · whole spine', h0: 560}};
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const SHORT = (k, h) => (SITE[k] && SITE[k].short) || h || k;
  const SITES = [...new Set(V.map(v => v.site))];
  const SEQS = SPINE_DATA.seqs || [{key: 'post', label: 'T1 after contrast'}];
  const st = Object.assign({seq: 'post', off: 0, mode: 'all', pick: V[V.length - 1].date}, store.get('spine.view', {}), {play: false});
  const save = () => store.set('spine.view', {seq: st.seq, off: st.off, mode: st.mode, pick: st.pick});
  const BODIES = new Map(), IMGS = new Map();
  let cells = [], timer = null;
  const kill = id => { const c = charts.get(id); if (c) { c.destroy(); charts.delete(id); } };
  const note = (body, txt) => { const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '6px'; n.textContent = txt; body.appendChild(n); return n; };
  const btn = (t, tip, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip; b.setAttribute('aria-pressed', !!on);
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : ''); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const sprite = s => { let im = IMGS.get(s.sprite); if (!im) { im = new Image(); im.src = '/imaging/' + s.sprite; IMGS.set(s.sprite, im); } return im; };

  function xAxis() {
    const TK = ticks();
    return {type: 'linear', min: 0, max: 100, afterFit: tEdge, afterBuildTicks: a => { a.ticks = TK.map(k => ({value: k.value})); },
      ticks: {color: css('--muted'), autoSkip: false, maxRotation: 0, callback: (v, i) => TK[i] ? TK[i].label : ''},
      grid: {color: c => { const k = TK[c.index]; return k && (k.year || k.brk) ? (k.brk ? css('--ink2') : css('--line')) : 'transparent'; }}};
  }
  const guide = {id: 'spineGuide', afterDatasetsDraw(c) { if (hoverX == null) return; const {ctx, chartArea: a, scales: {x}} = c, px = x.getPixelForValue(hoverX);
    if (px < a.left || px > a.right) return; ctx.save(); ctx.strokeStyle = css('--muted'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke(); ctx.restore(); }};
  const wrap = (t, n) => { const out = []; let line = ''; String(t).split(/\s+/).forEach(w => { if (line && (line + ' ' + w).length > n) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; });
    if (line) out.push(line); return out; };
  const fit = (lines, ch) => { const n = Math.max(24, Math.min(76, Math.floor(((ch && ch.width) || 900) / 6.6) - 5)); return lines.reduce((o, l) => o.concat(String(l).length > n ? wrap(l, n) : [l]), []); };
  const fieldTxt = v => (v.field ? v.field + 'T' : '') + (v.model ? ' ' + v.model : '');

  function open(date) {
    st.mode = 'one'; st.pick = date; save();
    if (!sel.includes(IDV)) setLabSel([IDV], true); else MRD.refresh(IDV);
    setTimeout(() => { const w = document.querySelector(`.cmp[data-id="${IDV}"]`); if (w) w.scrollIntoView({block: 'start', behavior: 'smooth'}); }, 80);
  }
  window.spineOpen = date => V.some(v => v.date === date) ? () => open(date) : null;

  /* ================= Scan dates ================= */
  function drawDates(id, body) {
    kill(id); body.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + hOf(id, PANELS[id].h0) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Spine MRI dates by hospital');
    box.appendChild(cv); body.appendChild(box);
    const pts = V.map(v => ({x: pos(ms(v.date)), y: SITES.indexOf(v.site), v}));
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin],
      data: {datasets: [{data: pts, parsing: true, pointRadius: p => p.raw && p.raw.v.field >= 3 ? 8 : 6, pointHoverRadius: 10,
        pointBackgroundColor: p => p.raw ? srcColor(p.raw.v.site) : '#888', pointBorderColor: '#fff', pointBorderWidth: 2}]},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null); ch.canvas.style.cursor = els.length ? 'pointer' : 'default'; },
        onClick: (e, els, ch) => { if (els.length) open(ch.data.datasets[0].data[els[0].index].v.date); },
        plugins: {legend: {display: false}, tooltip: {displayColors: false, callbacks: {
          title: it => fd(it[0].raw.v.date) + ' · ' + it[0].raw.v.hospital,
          label: it => { const v = it.raw.v; return fit([fieldTxt(v), v.exams.join(' · ')].concat(v.short ? [v.short] : [], ['Click: open it in the slice viewer']), it.chart); }}}},
        scales: {x: xAxis(),
          y: {min: -0.6, max: SITES.length - 0.4, reverse: true, afterFit: s => { s.width = YW; },
            afterBuildTicks: a => { a.ticks = SITES.map((_, i) => ({value: i})); },
            ticks: {color: css('--muted'), autoSkip: false, padding: 2, font: {size: 9}, callback: v => SHORT(SITES[v]).slice(0, 8)},
            grid: {color: css('--line'), drawTicks: false}}}}});
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    note(body, 'Larger point = 3T scanner, smaller = 1.5T. Colour = hospital. Click a visit to open it in the slice viewer.');
  }

  /* ================= Slice viewer ================= */
  // one visit's picture of the whole spine for the chosen kind, at the chosen distance from the middle (st.off mm, + = her left)
  function layout(v) {
    const S = v.series.filter(s => s.seq === st.seq).sort((a, b) => b.ztop - a.ztop);
    if (!S.length) return null;
    const med = a => { const b = a.slice().sort((p, q) => p - q); return b[Math.floor(b.length / 2)]; };
    const mid = med(S.map(s => med(s.x)));
    const y0 = Math.min(...S.map(s => s.y0)), y1 = Math.max(...S.map(s => s.y0 + s.w)), top = Math.max(...S.map(s => s.ztop)), bot = Math.min(...S.map(s => s.ztop - s.h));
    // where two regions overlap, each is shown down to (or from) the middle of the overlap, so no black edge covers the other
    const cut = S.map((s, i) => { const nx = S[i + 1]; return nx && nx.ztop > s.ztop - s.h ? (nx.ztop + (s.ztop - s.h)) / 2 : s.ztop - s.h; });
    return {S, mid, y0, W: Math.round(y1 - y0), top, H: Math.round(top - bot), cut};
  }
  function paint(cell) {
    const L = cell.L, cv = cell.cv, g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    const want = L.mid + st.off;
    L.S.forEach((s, i) => {
      let k = 0, best = 1e9; s.x.forEach((x, j) => { const d = Math.abs(x - want); if (d < best) { best = d; k = j; } });
      if (best > 3) return;   // this region's slices do not reach that far to the side
      const im = sprite(s); if (!im.complete || !im.naturalWidth) { im.addEventListener('load', () => paint(cell), {once: true}); return; }
      const from = i ? Math.max(0, Math.round(s.ztop - L.cut[i - 1])) : 0, to = Math.round(Math.min(s.h, s.ztop - L.cut[i]));
      if (to <= from) return;
      g.drawImage(im, 0, k * s.h + from, s.w, to - from, Math.round(s.y0 - L.y0), Math.round(L.top - s.ztop) + from, s.w, to - from);
    });
  }
  function tick() { clearTimeout(timer); timer = null; const b = BODIES.get(IDV); if (!st.play || !b || !b.isConnected) return;
    st.off = st.off >= 24 ? -24 : st.off + 2; const sl = b.querySelector('input.spsl'); if (sl) sl.value = st.off;
    const lab = b.querySelector('.spoff'); if (lab) lab.textContent = offTxt(); cells.forEach(paint); timer = setTimeout(tick, 220); }
  const offTxt = () => st.off === 0 ? 'middle' : Math.abs(st.off) + ' mm to her ' + (st.off > 0 ? 'left' : 'right');

  function drawViewer(id, body) {
    body.innerHTML = ''; clearTimeout(timer); timer = null;
    const redraw = () => drawViewer(id, body);
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:6px';
    const one = st.mode === 'one' ? V.find(v => v.date === st.pick) : null;
    if (one) bar.append(btn('◀ All visits', 'Every spine MRI side by side', false, () => { st.mode = 'all'; save(); redraw(); }));
    const sb = document.createElement('span'); sb.style.cssText = 'display:inline-flex;gap:4px;flex-wrap:wrap';
    SEQS.forEach(q => sb.append(btn(q.label, q.key === 'post' ? 'T1 pictures after the contrast injection: what radiologists check for spread along the spinal cord and its lining'
      : q.key === 't2' ? 'T2 pictures: fluid (the spinal fluid) bright; STIR or fat-suppressed at some visits' : 'T1 pictures before contrast: anatomy and bone marrow', st.seq === q.key, () => { st.seq = q.key; save(); redraw(); })));
    bar.append(sb);
    bar.append(btn(st.play ? '❚❚ Pause' : '▶ Step through', st.play ? 'Stop' : 'Move from her right side to her left side and back', false, () => { st.play = !st.play; redraw(); }));
    const sl = document.createElement('input'); sl.type = 'range'; sl.min = -24; sl.max = 24; sl.step = 1; sl.value = st.off; sl.className = 'spsl'; sl.style.width = '110px';
    sl.setAttribute('aria-label', 'Side to side: her right to her left');
    const lab = document.createElement('span'); lab.className = 'spoff'; lab.style.cssText = 'font-size:11px;color:var(--muted);min-width:96px'; lab.textContent = offTxt();
    sl.oninput = () => { st.play = false; st.off = +sl.value; save(); lab.textContent = offTxt(); cells.forEach(paint); };
    const sll = document.createElement('label'); sll.style.cssText = 'display:inline-flex;gap:4px;align-items:center;font-size:11px'; sll.append('her right', sl, 'her left', lab);
    bar.append(sll, btn('Middle', 'Back to the middle of the spine', st.off === 0, () => { st.off = 0; save(); redraw(); }));
    body.appendChild(bar);
    const list = (one ? [one] : V).map(v => ({v, L: layout(v)})).filter(x => x.L);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:safe center;flex-wrap:wrap;row-gap:10px';
    const Hmax = Math.max(...list.map(x => x.L.H)), Wsum = list.reduce((a, x) => a + x.L.W, 0);
    const wrapW = Math.max(200, (body.clientWidth || 600) - 4), H0 = Math.max(220, hOf(id, PANELS[id].h0) - 110);
    let k = Math.min(H0 / Hmax, (wrapW - 8 * (list.length - 1)) / Wsum, one ? 2 : 1.2);
    if (!one && k * Hmax < 240 && list.length > 1) k = Math.min((wrapW - 8) / 2 / Math.max(...list.map(x => x.L.W)), H0 / Hmax);   // a phone: two per row
    cells = list.map(({v, L}) => {
      const c = document.createElement('div'); c.style.cssText = 'flex:none;text-align:center;font-size:11px;line-height:1.3;width:' + Math.round(L.W * k) + 'px';
      const cv = document.createElement('canvas'); cv.width = L.W; cv.height = L.H;
      cv.style.cssText = 'width:' + Math.round(L.W * k) + 'px;height:' + Math.round(L.H * k) + 'px;border-radius:4px;background:#000' + (one ? '' : ';cursor:zoom-in');
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Spine MRI side view, ' + fd(v.date));
      if (!one) cv.onclick = () => { st.mode = 'one'; st.pick = v.date; save(); redraw(); };
      const cap = document.createElement('div'); cap.style.cssText = 'color:var(--muted)';
      const d1 = document.createElement('b'); d1.style.color = 'var(--ink)'; d1.textContent = fd(v.date);
      const descs = [...new Set(L.S.map(s => s.desc))].join(' + ');
      cap.append(d1, ' · ' + SHORT(v.site, v.hospital) + ' · ' + (v.field ? v.field + 'T' : ''), document.createElement('br'), descs);
      if (one || k * L.W >= 200) cap.append(document.createElement('br'), v.short);
      c.title = fd(v.date) + ' · ' + v.hospital + ' · ' + fieldTxt(v) + '\n' + descs + (v.short ? '\n' + v.short : '') + (one ? '' : '\nClick: see it alone, larger');
      c.append(cv, cap); row.appendChild(c); return {v, L, cv};
    });
    body.appendChild(row); cells.forEach(paint);
    note(body, (SPINE_DATA.note || '') + (one ? '' : ' Click a visit to see it alone, larger.'));
    if (st.play) timer = setTimeout(tick, 220);
    if (!body._spRO) { let w0 = body.clientWidth; body._spRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; drawViewer(id, body); } }); body._spRO.observe(body); }
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID || id === IDV;
  const DRAW = {[ID]: drawDates, [IDV]: drawViewer};
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANELS[id].title : o.title(id);
  MRD.unit = id => mine(id) ? (id === IDV && st.mode === 'one' ? fd(st.pick) : PANELS[id].unit) : o.unit(id);
  MRD.h0 = id => mine(id) ? PANELS[id].h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body); DRAW[id](id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) DRAW[id](id, b); };

  /* Library: Imaging → Spine MRI (a group under the Imaging heading the brain MRI file makes) */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !'imaging spine mri back neck cord leptomeningeal sagittal slice viewer scan dates t1 t2 stir contrast'.includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (!S0) S0 = section(el, 'img', 'Imaging', '0 groups', true, 'sec', q);
    const n0 = S0.querySelector(':scope>summary .n'); if (n0 && /group/.test(n0.textContent)) n0.textContent = (parseInt(n0.textContent) + 1) + ' groups';
    const ids = [ID, IDV], k = ids.filter(i => sel.includes(i)).length;
    S0.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; if ((t === 'All' || t === 'None') && !b._spine) { const f = b.onclick; b._spine = true;
      b.onclick = e => { f(e); setLabSel(ids, t === 'All'); }; } });
    const G = section(S0, 'img:spine', 'Spine MRI', k ? k + '/' + ids.length : V.length + ' visits', true, 'grp', q);
    const s = G.firstChild;
    s.insertBefore(miniBtn('All', 'Show every spine MRI panel', () => setLabSel(ids, true)), s.lastChild);
    s.insertBefore(miniBtn('None', 'Hide every spine MRI panel', () => setLabSel(ids, false)), s.lastChild);
    s.insertBefore(groupOnlyBtn('spine MRI panel', 'grp:spine', ids, soloLab && soloLab.key === 'grp:spine', !!(soloLab && soloLab.key.startsWith('id:spine:')), () => onlyLab('grp:spine', ids, 'Spine MRI')), s.lastChild);
    const row = (id, label, count, tip) => {
      const d = document.createElement('div'); d.className = 't';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(id); cb.setAttribute('aria-label', 'Compare ' + PANELS[id].title);
      cb.onclick = e => { e.stopPropagation(); setLabSel([id], cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
      const only = onlyBtn('Show only ' + PANELS[id].title + ' (deselect the others)', () => onlyLab('id:' + id, [id], PANELS[id].title), soloLab && soloLab.key === 'id:' + id);
      d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([id], cb.checked); };
      G.appendChild(d);
    };
    row(ID, 'Scan dates', V.length + ' visits', 'Every spine MRI on the timeline, one row per hospital; the report\'s summary on hover');
    row(IDV, 'Slice viewer', 'whole spine', 'Side view of the whole spine for every visit side by side; T1 after contrast, T2 or T1 before contrast; a slider moves from her right side to her left');
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
