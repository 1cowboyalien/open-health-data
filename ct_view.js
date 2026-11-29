/* Imaging → CT in the Library of the lab viewer (labs.html). Loaded after nm_view.js by make_lab_view.py, only when
   local/imaging/ct/ct.json exists (made outside this repo). Everything about the patient comes from CT_DATA, never from this code.
   Panels (same hooks as the other imaging panels):
     ct:dates = every CT on the shared time axis, one row per body part; color = hospital; hollow = report only (no images here)
     ct:pics  = our pictures from the image files: body scans as coronal slices (front to back), head scans as axial slices (bottom
                to top), all scans side by side and in step; soft tissue / lung (body) or brain / bone (head) window
     ct:dose  = radiation from each CT (and the CT part of each PET/CT): a rough effective dose in mSv from the scanner's DLP
   Data: CT_DATA = {scans: [{date, site, region, contrast, short, report, dlp?, dlp_src?, msv?, pic?: {a, b, kind, w, h, mm, n}}],
           petct: [{date, site, dlp, msv}], k: {region: factor}, n, note}
   Pictures are served by serve_viewer.py from local/imaging/<file> (.jpg). */
(() => {
  if (typeof CT_DATA === 'undefined' || !CT_DATA.scans || !CT_DATA.scans.length) return;
  const by = a => (a || []).slice().sort((x, y) => x.date < y.date ? -1 : 1);
  const S = by(CT_DATA.scans), PC = by(CT_DATA.petct);
  const ID = 'ct:dates', IDP = 'ct:pics', IDD = 'ct:dose';
  const REG = {head: 'Head', chest: 'Chest', 'chest-abdomen-pelvis': 'Chest · abdomen · pelvis', 'abdomen-pelvis': 'Abdomen · pelvis', arm: 'Arm'};
  const REGS = Object.keys(REG).filter(r => S.some(s => s.region === r));
  const PANELS = {[ID]: {title: 'CT · Scan dates', unit: S.length + ' scans · by body part', h0: 200},
                  [IDP]: {title: 'CT · Pictures', unit: 'slices from the image files', h0: 470},
                  [IDD]: {title: 'CT · Radiation dose', unit: 'rough mSv per scan', h0: 260}};
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const LONG = k => (SITE[k] && SITE[k].long) || k, SHORT = k => (SITE[k] && SITE[k].short) || k;
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const BODIES = new Map();
  const st = Object.assign({kind: 'body', win: 'a', mode: 'all', pick: '', slice: 0.45, play: false, total: false}, store.get('ct.view', {}));
  const save = () => store.set('ct.view', {kind: st.kind, win: st.win, mode: st.mode, pick: st.pick, slice: st.slice, play: st.play, total: st.total});

  function xAxis() {
    const TK = ticks();
    return {type: 'linear', min: 0, max: 100, afterFit: tEdge, afterBuildTicks: a => { a.ticks = TK.map(k => ({value: k.value})); },
      ticks: {color: css('--muted'), autoSkip: false, maxRotation: 0, callback: (v, i) => TK[i] ? TK[i].label : ''},
      grid: {color: c => { const k = TK[c.index]; return k && (k.year || k.brk) ? (k.brk ? css('--ink2') : css('--line')) : 'transparent'; }}};
  }
  const guide = {id: 'ctGuide', afterDatasetsDraw(c) { if (hoverX == null) return; const {ctx, chartArea: a, scales: {x}} = c, px = x.getPixelForValue(hoverX);
    if (px < a.left || px > a.right) return; ctx.save(); ctx.strokeStyle = css('--muted'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke(); ctx.restore(); }};
  const note = (body, txt) => { const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '4px'; n.textContent = txt; body.appendChild(n); return n; };
  const kill = id => { const c = charts.get(id); if (c) { c.destroy(); charts.delete(id); } };
  const btn = (t, tip, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip;
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : ''); b.setAttribute('aria-pressed', !!on);
    b.onclick = e => { e.stopPropagation(); fn(); save(); }; return b; };
  const barEl = () => { const b = document.createElement('div'); b.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:12px;margin-bottom:6px'; return b; };
  const doseTxt = s => s.dlp ? 'Radiation: DLP ' + s.dlp + ' mGy·cm (' + s.dlp_src + ') ≈ ' + s.msv + ' mSv (rough)' : 'Radiation dose: not in the files we have';
  const openPic = s => { if (!s.pic) return; st.kind = s.pic.kind; st.mode = 'one'; st.pick = s.date; save(); if (!sel.includes(IDP)) setLabSel([IDP], true); else MRD.refresh(IDP); };

  /* ================= Scan dates ================= */
  function drawDates(id, body) {
    kill(id); body.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + hOf(id, PANELS[id].h0) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'CT scan dates by body part');
    box.appendChild(cv); body.appendChild(box);
    const pts = S.map(s => ({x: pos(ms(s.date)), y: REGS.indexOf(s.region), s}));
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin],
      data: {datasets: [{data: pts, pointRadius: 7, pointHoverRadius: 9, borderWidth: 2,
        pointBackgroundColor: pts.map(p => p.s.pic ? srcColor(p.s.site) : '#fff'), pointBorderColor: pts.map(p => p.s.pic ? '#fff' : srcColor(p.s.site))}]},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null); ch.canvas.style.cursor = els.length && pts[els[0].index].s.pic ? 'pointer' : 'default'; },
        onClick: (e, els) => { if (els.length) openPic(pts[els[0].index].s); },
        plugins: {legend: {display: false}, tooltip: {displayColors: false, callbacks: {
          title: it => fd(it[0].raw.s.date) + ' · ' + LONG(it[0].raw.s.site),
          label: it => { const s = it.raw.s; return [REG[s.region] + (s.contrast ? ' · with contrast' : ' · no contrast'), s.short, doseTxt(s),
            s.pic ? 'Click: show its pictures' : 'Report only: the images are not in the files we have']; }}}},
        scales: {x: xAxis(), y: {min: -0.6, max: REGS.length - 0.4, reverse: true, afterFit: s => { s.width = YW; },
          afterBuildTicks: a => { a.ticks = REGS.map((_, i) => ({value: i})); },
          ticks: {color: css('--muted'), autoSkip: false, font: {size: 10}, callback: v => ({head: 'Head', chest: 'Chest', 'chest-abdomen-pelvis': 'C·A·P', 'abdomen-pelvis': 'Abd·pel', arm: 'Arm'})[REGS[v]] || ''},
          grid: {color: css('--line')}}}}});
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    note(body, 'One row per body part (C·A·P = chest, abdomen and pelvis). Color = hospital; hollow = we have the report but not the images. Click a scan to see its pictures.');
  }

  /* ================= Pictures ================= */
  const IMGS = {};
  const img = (file, cb) => { if (!IMGS[file]) { const i = new Image(); i.src = 'imaging/' + file; i.onload = () => cb(); IMGS[file] = i; } return IMGS[file]; };
  let cells = [], timer = null;
  function paint(c) {
    const p = c.s.pic, g = c.cv.getContext('2d'), W = c.cv.width, H = c.cv.height, k = Math.min(p.n - 1, Math.max(0, Math.round(st.slice * (p.n - 1))));
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const im = img(p[st.win], () => cells.forEach(paint));
    if (im.complete && im.naturalWidth) g.drawImage(im, k * p.w, 0, p.w, p.h, 0, 0, W, H);
  }
  function tick() { clearTimeout(timer); timer = null; const b = BODIES.get(IDP); if (!st.play || !b || !b.isConnected) return;
    st.slice = st.slice >= 1 ? 0 : Math.min(1, st.slice + 1 / 15); cells.forEach(paint); const r = b.querySelector('.ctsl'); if (r) r.value = st.slice;
    timer = setTimeout(tick, document.hidden ? 1000 : 260); }
  function drawPics(id, body) {
    body.innerHTML = ''; clearTimeout(timer); timer = null;
    const H = hOf(id, PANELS[id].h0), bar = barEl(), redraw = () => drawPics(id, body), head = st.kind === 'head';
    const kinds = ['body', 'head'].filter(k => S.some(s => s.pic && s.pic.kind === k));
    if (!kinds.includes(st.kind)) st.kind = kinds[0];
    const kb = document.createElement('span'); kb.style.cssText = 'display:inline-flex;gap:4px';
    kinds.forEach(k => kb.append(btn(k === 'body' ? 'Body' : 'Head', k === 'body' ? 'Chest, abdomen and pelvis scans' : 'Head scans', st.kind === k, () => { st.kind = k; st.mode = 'all'; redraw(); })));
    bar.append(kb);
    const wb = document.createElement('span'); wb.style.cssText = 'display:inline-flex;gap:4px;align-items:center;padding-left:8px;border-left:1px solid var(--line)';
    wb.append(btn(head ? 'Brain' : 'Soft tissue', head ? 'Brain window: grey and white matter, swelling, bleeding' : 'Soft-tissue window: organs, lymph nodes, vessels', st.win === 'a', () => { st.win = 'a'; redraw(); }),
              btn(head ? 'Bone' : 'Lung', head ? 'Bone window: the skull' : 'Lung window: lung tissue and nodules', st.win === 'b', () => { st.win = 'b'; redraw(); }));
    bar.append(wb);
    bar.append(btn(st.play ? '❚❚ Pause' : '▶ Step through', st.play ? 'Stop' : 'Step through the slices', false, () => { st.play = !st.play; redraw(); }));
    const sl = document.createElement('input'); sl.type = 'range'; sl.min = 0; sl.max = 1; sl.step = 1 / 15; sl.value = st.slice; sl.className = 'ctsl'; sl.style.width = '100px';
    sl.setAttribute('aria-label', head ? 'Slice: bottom to top' : 'Slice: front to back');
    sl.oninput = () => { st.play = false; st.slice = +sl.value; save(); cells.forEach(paint); };
    const sll = document.createElement('label'); sll.style.cssText = 'display:inline-flex;gap:4px;align-items:center'; sll.append(head ? 'bottom' : 'front', sl, head ? 'top' : 'back'); bar.append(sll);
    const list = S.filter(s => s.pic && s.pic.kind === st.kind && (st.mode === 'all' || s.date === st.pick));
    if (st.mode === 'one') { bar.append(btn('All scans', 'Every ' + st.kind + ' scan side by side', false, () => { st.mode = 'all'; redraw(); })); }
    body.appendChild(bar);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:safe center;flex-wrap:wrap;row-gap:8px';
    const p0 = (list[0] || {}).pic || {w: 200, h: 300}, wrapW = Math.max(200, (body.clientWidth || 600) - 4);
    let ch = Math.max(140, H - 90), cw = Math.round(ch * p0.w / p0.h);
    const per = list.length, fit = Math.floor((wrapW - 8 * (per - 1)) / per);
    if (cw > fit) { const two = Math.floor((wrapW - 8) / 2); cw = fit >= 80 || per === 1 ? fit : Math.min(cw, two); ch = Math.round(cw * p0.h / p0.w); }   // a phone: two per row
    cells = list.map(s => {
      const c = document.createElement('div'); c.style.cssText = 'flex:none;text-align:center;font-size:11px;line-height:1.3;width:' + cw + 'px';
      const cv = document.createElement('canvas'); cv.width = s.pic.w; cv.height = s.pic.h;
      cv.style.cssText = 'width:' + cw + 'px;height:' + ch + 'px;border-radius:4px;background:#000' + (st.mode === 'all' ? ';cursor:zoom-in' : '');
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'CT ' + (s.pic.kind === 'head' ? 'head' : 'body') + ' slice, ' + fd(s.date));
      if (st.mode === 'all') cv.onclick = () => { st.mode = 'one'; st.pick = s.date; save(); redraw(); };
      const cap = document.createElement('div'); cap.style.cssText = 'color:var(--muted)';
      const d1 = document.createElement('b'); d1.style.color = 'var(--ink)'; d1.textContent = fd(s.date);
      cap.append(d1, ' · ' + SHORT(s.site), document.createElement('br'), REG[s.region] + (s.contrast ? ' · contrast' : ''));
      if (st.mode === 'one' || cw >= 160) cap.append(document.createElement('br'), s.short);
      c.title = fd(s.date) + ' · ' + LONG(s.site) + '\n' + s.short + '\n' + doseTxt(s);
      c.append(cv, cap); row.appendChild(c); return {s, cv};
    });
    body.appendChild(row); cells.forEach(paint);
    note(body, (head ? 'Axial slices from the skull base to the top of the head, seen from her feet (her right on your left).'
      : 'Coronal slices from the front of the body to the back, head at the top (her right on your left). Same mm scale for every scan, lined up at the top of the liver (the dome of the right diaphragm), so the organs sit at the same height whatever part of the body each scan starts at; breathing can still move them by 1 to 3 cm.') +
      ' Our pictures from the image files, not the hospital\'s. ' + (head ? 'The slider puts every scan at the same distance below the top of the head.' : 'The slider moves every scan to the same relative depth, so the same organ may sit a little differently between scans.') +
      (st.mode === 'all' ? ' Click one to see it large.' : ''));
    if (st.play) timer = setTimeout(tick, 260);
    if (!body._ctRO) { let w0 = body.clientWidth; body._ctRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; drawPics(id, body); } }); body._ctRO.observe(body); }
  }

  /* ================= Radiation dose ================= */
  function drawDose(id, body) {
    kill(id); body.innerHTML = '';
    const bar = barEl();
    bar.append(btn('Each scan', 'The rough dose of each scan', !st.total, () => { st.total = false; drawDose(id, body); }),
               btn('Running total', 'All the CT radiation so far, added up over time', st.total, () => { st.total = true; drawDose(id, body); }));
    body.appendChild(bar);
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + Math.max(140, hOf(id, PANELS[id].h0) - 60) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'CT radiation dose per scan');
    box.appendChild(cv); body.appendChild(box);
    const CTC = '#3987e5', PETC = '#9b8bd6';
    const ev = S.filter(s => s.msv).map(s => ({d: s.date, v: s.msv, s, kind: 'CT'})).concat(PC.map(p => ({d: p.date, v: p.msv, s: p, kind: 'PET/CT (its CT part)'}))).sort((a, b) => a.d < b.d ? -1 : 1);
    let run = 0; const tot = ev.map(e => (run += e.v, {x: pos(ms(e.d)), y: Math.round(run * 10) / 10, e}));
    const ds = st.total ? [{type: 'line', label: 'Running total', data: tot, borderColor: CTC, backgroundColor: CTC, stepped: true, pointRadius: 3, borderWidth: 2}]
      : [{label: 'CT', data: ev.filter(e => e.kind === 'CT').map(e => ({x: pos(ms(e.d)), y: e.v, e})), backgroundColor: CTC, borderColor: CTC, pointStyle: 'rect', pointRadius: 6, showLine: false},
         {label: 'PET/CT (its CT part)', data: ev.filter(e => e.kind !== 'CT').map(e => ({x: pos(ms(e.d)), y: e.v, e})), backgroundColor: PETC, borderColor: PETC, pointStyle: 'rectRot', pointRadius: 6, showLine: false}];
    const stems = {id: 'ctStems', beforeDatasetsDraw(c) { if (st.total) return; const {ctx, scales: {x, y}} = c; ctx.save(); ctx.lineWidth = 3;
      c.data.datasets.forEach(d => { ctx.strokeStyle = d.borderColor; d.data.forEach(p => { const px = x.getPixelForValue(p.x); ctx.beginPath(); ctx.moveTo(px, y.getPixelForValue(0)); ctx.lineTo(px, y.getPixelForValue(p.y)); ctx.stroke(); }); }); ctx.restore(); }};
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin, stems], data: {datasets: ds},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null); },
        plugins: {legend: {display: !st.total, position: 'top', align: 'start', labels: {usePointStyle: true, boxWidth: 8, boxHeight: 8, font: {size: 11}, color: css('--ink')}},
          tooltip: {callbacks: {title: it => fd(it[0].raw.e.d) + ' · ' + LONG(it[0].raw.e.s.site),
            label: it => st.total ? 'Total so far ≈ ' + it.parsed.y + ' mSv' : it.raw.e.kind + ' ≈ ' + it.parsed.y + ' mSv (DLP ' + it.raw.e.s.dlp + ' mGy·cm)',
            afterLabel: it => it.raw.e.kind === 'CT' ? REG[it.raw.e.s.region] + ' · ' + it.raw.e.s.dlp_src : 'The CT used for the PET picture and its map; the tracer dose is separate'}}},
        scales: {x: xAxis(), y: {min: 0, afterFit: s => { s.width = YW; }, title: {display: true, text: 'mSv (rough)', color: css('--muted'), font: {size: 10}},
          ticks: {color: css('--muted')}, grid: {color: css('--line')}}}}});
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    const none = S.filter(s => !s.msv).length;
    note(body, 'Rough effective dose = the scanner\'s DLP × a standard adult factor for the body part (head ' + CT_DATA.k.head + ', chest ' + CT_DATA.k.chest + ', abdomen/pelvis ' + CT_DATA.k['abdomen-pelvis'] +
      '). Good for comparing scans, not an exact personal dose. CT only: the PET tracer, bone scans and MUGA add their own dose. ' + (none ? none + ' CT' + (none > 1 ? 's have' : ' has') + ' no dose in the files we have, so the total is a lower bound. ' : '') +
      'For scale (general knowledge): natural background radiation is about 3 mSv a year in the US.');
  }

  /* ================= plug into the viewer's hooks (after nm_view.js) ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => typeof id === 'string' && id.startsWith('ct:');
  const DRAW = {[ID]: drawDates, [IDP]: drawPics, [IDD]: drawDose};
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANELS[id].title : o.title(id);
  MRD.unit = id => mine(id) ? (id === IDP && st.mode === 'one' ? fd(st.pick) : PANELS[id].unit) : o.unit(id);
  MRD.h0 = id => mine(id) ? PANELS[id].h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body); DRAW[id](id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) DRAW[id](id, b); };

  /* Library: Imaging → CT (a group right after Brain MRI) */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !'imaging ct cat scan computed tomography chest abdomen pelvis head radiation dose msv dlp lung nodule'.includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (!S0) S0 = section(el, 'img', 'Imaging', '1 group', true, 'sec', q);
    else { const n = S0.querySelector(':scope>summary .n'); if (n && /group/.test(n.textContent)) n.textContent = (parseInt(n.textContent) + 1) + ' groups'; }
    const ids = [ID, IDP, IDD], k = ids.filter(i => sel.includes(i)).length;
    S0.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; if ((t === 'All' || t === 'None') && !b._ct) { const f = b.onclick; b._ct = true;
      b.onclick = e => { f(e); setLabSel(ids, t === 'All'); }; } });
    const G = section(S0, 'img:ct', 'CT', k ? k + '/' + ids.length : S.length + ' scans', true, 'grp', q);
    const after = [...S0.children].find(d => d.tagName === 'DETAILS' && d !== G && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'PET');
    if (after) S0.insertBefore(G, after);   // order: Brain MRI, CT, PET, Bone scan, MUGA (heart), Tracer doses
    panelBtns(G, 'CT panel', 'grp:ct', ids, 'CT');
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
    row(ID, 'Scan dates', S.length + ' · ' + REGS.length + ' body parts', 'Every CT on the timeline, one row per body part; the report\'s summary and the radiation dose on hover');
    row(IDP, 'Pictures', S.filter(s => s.pic).length + ' scans', 'Slices from the image files, every scan side by side and in step; soft tissue or lung (body), brain or bone (head)');
    row(IDD, 'Radiation dose', S.filter(s => s.msv).length + PC.length + ' scans', 'A rough effective dose (mSv) for each CT and the CT part of each PET/CT, or the running total');
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
