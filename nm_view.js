/* Imaging → Nuclear medicine in the Library of the lab viewer (labs.html): bone scans, MUGA heart scans, and every nuclear
   scan's tracer and dose. Loaded after pet_view.js by make_lab_view.py, only when local/imaging/nm/nm.json exists (made
   outside this repo). Everything about the patient (dates, hospitals, doses, report wording, numbers) comes from NM_DATA.
   Panels (same hooks as the PET and brain MRI panels):
     nm:dates = every nuclear scan (PET, bone scan, MUGA) on the shared time axis, height = tracer dose in mCi
     nm:bone  = whole-body bone scan pictures, front and back, all scans side by side on one mm scale
     nm:muga  = one averaged heartbeat from each MUGA, beating in step, with the scanner's own outline of the left
                ventricle and the count curve it gives (our EF from it next to the report's)
     nm:ef    = heart pumping (ejection fraction) over time: echo numbers from the lab tables, MUGA (report and ours)
   Data: NM_DATA = {scans: [{date, kind: pet|bone|muga, site, tracer, dose_mci, dose_note?, short}],
           bone: [{date, site, place, short, dose_mci, dose_note, tracer, pic: {file, w, h, views, mm}}],
           muga: [{date, site, short, dose_mci, ef_report, ef_ours, heart_rate, frames, size, px_mm, curve, es_frame, outlines, file}],
           echo: [{date, site, value, what, panel}], note}
   Pictures are served by serve_viewer.py from local/imaging/<file> (.jpg). */
(() => {
  if (typeof NM_DATA === 'undefined' || !NM_DATA.scans || !NM_DATA.scans.length) return;
  const by = a => (a || []).slice().sort((x, y) => x.date < y.date ? -1 : 1);
  const SC = by(NM_DATA.scans), BN = by(NM_DATA.bone), MG = by(NM_DATA.muga), EC = by(NM_DATA.echo);
  const ID = 'nm:dates', IDB = 'nm:bone', IDH = 'nm:muga', IDE = 'nm:ef';
  const PANELS = {[ID]: {title: 'Nuclear scans · Tracer doses', unit: SC.length + ' scans · PET, bone, MUGA · mCi', h0: 230},
                  [IDB]: {title: 'Bone scan · Whole-body pictures', unit: BN.length + ' scans · front and back', h0: 470},
                  [IDH]: {title: 'MUGA (heart) · One heartbeat', unit: MG.length + ' scans · beating in step', h0: 330},
                  [IDE]: {title: 'MUGA (heart) · Pumping (EF) over time', unit: 'echo and MUGA · %', h0: 260}};
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const LONG = k => (SITE[k] && SITE[k].long) || k, SHORT = k => (SITE[k] && SITE[k].short) || k;
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const BODIES = new Map();
  const KIND = {pet: {label: 'FDG PET', color: '#3987e5', style: 'circle'}, bone: {label: 'Bone scan', color: '#8a6d3b', style: 'rect'}, muga: {label: 'MUGA (heart)', color: '#d0463c', style: 'triangle'}};
  const st = Object.assign({bview: 'both', bmode: 'all', bpick: BN.length ? BN[BN.length - 1].date : '', gain: 1, play: true, roi: true}, store.get('nm.view', {}));
  const save = () => store.set('nm.view', {bview: st.bview, bmode: st.bmode, bpick: st.bpick, gain: st.gain, play: st.play, roi: st.roi});

  function xAxis() {
    const TK = ticks();
    return {type: 'linear', min: 0, max: 100, afterFit: tEdge, afterBuildTicks: a => { a.ticks = TK.map(k => ({value: k.value})); },
      ticks: {color: css('--muted'), autoSkip: false, maxRotation: 0, callback: (v, i) => TK[i] ? TK[i].label : ''},
      grid: {color: c => { const k = TK[c.index]; return k && (k.year || k.brk) ? (k.brk ? css('--ink2') : css('--line')) : 'transparent'; }}};
  }
  const guide = {id: 'nmGuide', afterDatasetsDraw(c) { if (hoverX == null) return; const {ctx, chartArea: a, scales: {x}} = c, px = x.getPixelForValue(hoverX);
    if (px < a.left || px > a.right) return; ctx.save(); ctx.strokeStyle = css('--muted'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke(); ctx.restore(); }};
  const note = (body, txt) => { const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '4px'; n.textContent = txt; body.appendChild(n); return n; };
  const kill = id => { const c = charts.get(id); if (c) { c.destroy(); charts.delete(id); } };
  const btn = (t, tip, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip;
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : ''); b.setAttribute('aria-pressed', !!on);
    b.onclick = e => { e.stopPropagation(); fn(); save(); }; return b; };
  const barEl = () => { const b = document.createElement('div'); b.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:12px;margin-bottom:6px'; return b; };
  const show = id => { if (!sel.includes(id)) setLabSel([id], true); else MRD.refresh(id); };
  const doseTxt = s => s.dose_mci != null ? s.dose_mci + ' mCi' : 'dose not in the report';

  /* ================= Scans and doses ================= */
  function drawDates(id, body) {
    kill(id); body.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + hOf(id, PANELS[id].h0) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Nuclear scans: dates and tracer doses');
    box.appendChild(cv); body.appendChild(box);
    const ds = Object.keys(KIND).filter(k => SC.some(s => s.kind === k)).map(k => {
      const pts = SC.filter(s => s.kind === k).map(s => ({x: pos(ms(s.date)), y: s.dose_mci != null ? s.dose_mci : (s.pharmacy_mci || null), s}));
      return {label: KIND[k].label, data: pts, pointStyle: KIND[k].style, pointRadius: 7, pointHoverRadius: 9, borderColor: KIND[k].color, borderWidth: 2,
        pointBackgroundColor: pts.map(p => p.s.dose_mci != null ? KIND[k].color : '#fff')};
    });
    // a bone scan with no dose in its report: show it at the pharmacy's dispensed dose, hollow
    BN.forEach(b => { if (b.dose_mci == null && b.pharmacy_mci) { const d = ds.find(x => x.label === KIND.bone.label); const p = d && d.data.find(p => p.s.date === b.date); if (p) p.y = b.pharmacy_mci; } });
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin], data: {datasets: ds},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null); ch.canvas.style.cursor = els.length ? 'pointer' : 'default'; },
        onClick: (e, els, ch) => { if (!els.length) return; const s = ch.data.datasets[els[0].datasetIndex].data[els[0].index].s;
          if (s.kind === 'bone') { st.bmode = 'one'; st.bpick = s.date; save(); show(IDB); } else if (s.kind === 'muga') show(IDH); else show('pet:mip'); },
        plugins: {legend: {display: true, position: 'top', align: 'start', labels: {usePointStyle: true, boxWidth: 8, boxHeight: 8, font: {size: 11}, color: css('--ink')}},
          tooltip: {displayColors: false, callbacks: {
            title: it => fd(it[0].raw.s.date) + ' · ' + LONG(it[0].raw.s.site),
            label: it => { const s = it.raw.s; return [KIND[s.kind].label + ' · ' + s.tracer, 'Dose: ' + doseTxt(s) + (s.dose_note ? ' (' + s.dose_note + ')' : ''), s.short,
              'Click: show its ' + (s.kind === 'bone' ? 'bone scan picture' : s.kind === 'muga' ? 'heartbeat' : 'whole-body PET pictures')]; }}}},
        scales: {x: xAxis(), y: {min: 0, suggestedMax: 30, afterFit: s => { s.width = YW; }, title: {display: true, text: 'mCi', color: css('--muted'), font: {size: 10}},
          ticks: {color: css('--muted')}, grid: {color: css('--line')}}}}});
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    note(body, 'Each nuclear scan at the dose its report gives (hollow = not in the report; shown at the pharmacy\'s dispensed dose). ' +
      'PET uses F-18 FDG (a glucose look-alike); bone scans use Tc-99m MDP (sticks to bone that is rebuilding); MUGA uses Tc-99m attached to her own red blood cells. ' +
      'The doses are not comparable across tracers: Tc-99m gives off weaker, shorter-lived radiation per mCi than F-18. Click a scan to see its pictures.');
  }

  /* ================= Bone scan pictures ================= */
  const IMGS = {};
  const img = (file, cb) => { if (!IMGS[file]) { const i = new Image(); i.src = 'imaging/' + file; i.onload = () => cb(); IMGS[file] = i; } return IMGS[file]; };
  function paintBone(cv, b, view) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, p = b.pic;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const im = img(p.file, () => { if (cv.isConnected) paintBone(cv, b, view); });
    if (!im.complete || !im.naturalWidth) return;
    const vs = view === 'both' ? [0, 1] : [view === 'back' ? 1 : 0], w = W / vs.length;
    vs.forEach((v, k) => g.drawImage(im, v * p.w, 0, p.w, p.h, k * w, 0, w, H));
    if (st.gain !== 1) { const d = g.getImageData(0, 0, W, H), q = d.data, k = st.gain;
      for (let i = 0; i < q.length; i += 4) { const y = 255 - Math.min(255, (255 - q[i]) * k); q[i] = q[i + 1] = q[i + 2] = y; } g.putImageData(d, 0, 0); }
    if (view === 'both') { g.fillStyle = 'rgba(0,0,0,.45)'; g.font = Math.max(9, Math.round(W / 22)) + 'px sans-serif'; g.textAlign = 'center';
      g.fillText('front', w / 2, H - 6); g.fillText('back', w * 1.5, H - 6); }
  }
  function drawBone(id, body) {
    body.innerHTML = '';
    const H = hOf(id, PANELS[id].h0), bar = barEl(), redraw = () => drawBone(id, body);
    const vw = document.createElement('span'); vw.style.cssText = 'display:inline-flex;gap:4px;align-items:center';
    vw.append(btn('Front + back', 'Both views of each scan', st.bview === 'both', () => { st.bview = 'both'; redraw(); }),
              btn('Front', 'Front views only (seen facing her: her right on your left)', st.bview === 'front', () => { st.bview = 'front'; redraw(); }),
              btn('Back', 'Back views only (seen from behind: her right on your right)', st.bview === 'back', () => { st.bview = 'back'; redraw(); }));
    bar.append(vw, btn('All scans', 'Every bone scan side by side', st.bmode === 'all', () => { st.bmode = 'all'; redraw(); }),
               btn('One scan', 'One scan, large', st.bmode === 'one', () => { st.bmode = 'one'; redraw(); }));
    if (st.bmode === 'one') { const pk = document.createElement('select'); pk.setAttribute('aria-label', 'Bone scan date'); pk.style.fontSize = '11px';
      BN.forEach(b => { const o = document.createElement('option'); o.value = b.date; o.textContent = fd(b.date); o.selected = b.date === st.bpick; pk.appendChild(o); });
      pk.onchange = () => { st.bpick = pk.value; save(); redraw(); }; bar.append(pk); }
    const gl = document.createElement('label'); gl.style.cssText = 'display:inline-flex;gap:4px;align-items:center;padding-left:8px;border-left:1px solid var(--line)'; gl.textContent = 'Darker:';
    const gr = document.createElement('input'); gr.type = 'range'; gr.min = 0.5; gr.max = 3; gr.step = 0.1; gr.value = st.gain; gr.style.width = '80px'; gr.setAttribute('aria-label', 'Picture darkness');
    gr.oninput = () => { st.gain = +gr.value; save(); cells.forEach(c => paintBone(c.cv, c.b, st.bview)); };
    gl.appendChild(gr); bar.append(gl); body.appendChild(bar);
    const list = BN.filter(b => b.pic && (st.bmode === 'all' || b.date === st.bpick));
    const p0 = (list[0] || BN[0]).pic, nv = st.bview === 'both' ? 2 : 1;
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:safe center;overflow-x:auto;flex-wrap:wrap;row-gap:8px';
    const wrapW = Math.max(200, (body.clientWidth || 600) - 4), imgH = Math.max(140, H - 76);
    let ch = imgH, cw = Math.round(ch * p0.w * nv / p0.h);
    const fit = Math.floor((wrapW - 8 * (list.length - 1)) / list.length);
    if (cw > fit) { if (fit >= 75 * nv || list.length === 1) { cw = fit; ch = Math.round(cw * p0.h / (p0.w * nv)); } else { cw = Math.min(cw, wrapW); ch = Math.round(cw * p0.h / (p0.w * nv)); } }   // a phone: one scan per row
    const cells = list.map(b => {
      const c = document.createElement('div'); c.style.cssText = 'flex:none;text-align:center;font-size:11px;line-height:1.3;width:' + cw + 'px';
      const cv = document.createElement('canvas'); cv.width = p0.w * nv; cv.height = p0.h;
      cv.style.cssText = 'width:' + cw + 'px;height:' + ch + 'px;border:1px solid var(--line);border-radius:4px;background:#fff' + (st.bmode === 'all' ? ';cursor:zoom-in' : '');
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Whole-body bone scan, ' + fd(b.date));
      if (st.bmode === 'all') cv.onclick = () => { st.bmode = 'one'; st.bpick = b.date; save(); redraw(); };
      const cap = document.createElement('div'); cap.style.cssText = 'color:var(--muted)';
      const d1 = document.createElement('b'); d1.style.color = 'var(--ink)'; d1.textContent = fd(b.date);
      cap.append(d1, ' · ' + (b.place || SHORT(b.site)), document.createElement('br'), b.short);
      c.title = fd(b.date) + ' · ' + LONG(b.site) + '\n' + b.short + '\n' + b.tracer + ' · ' + doseTxt(b) + (b.dose_note ? ' (' + b.dose_note + ')' : '');
      c.append(cv, cap); row.appendChild(c); return {cv, b};
    });
    body.appendChild(row); cells.forEach(c => paintBone(c.cv, c.b, st.bview));
    note(body, 'Dark = more tracer = bone that is rebuilding faster. Normally darker: spine, pelvis, shoulders, knees, and the bladder and kidneys (the tracer leaves in urine). ' +
      'Bone scans are not in fixed units, so each scan is scaled by its own brightest bone; compare shapes and spots, not overall darkness. Same mm scale for every scan, lined up at the top of the head. ' +
      'Our pictures from the image files' + (st.bmode === 'all' ? '; click one to see it large.' : '.'));
    if (!body._nmRO) { let w0 = body.clientWidth; body._nmRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; drawBone(id, body); } }); body._nmRO.observe(body); }
  }

  /* ================= MUGA: one heartbeat ================= */
  let hcells = [], htimer = null, frame = 0;
  function paintHeart(c) {
    const m = c.m, g = c.cv.getContext('2d'), N = m.size, W = c.cv.width, k = W / N, f = ((frame % m.frames) + m.frames) % m.frames;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
    const im = img(m.file, () => hcells.forEach(paintHeart));
    if (im.complete && im.naturalWidth) { const s = im.naturalHeight; g.imageSmoothingEnabled = true; g.drawImage(im, f * s, 0, s, s, 0, 0, W, W); }
    if (st.roi && m.outlines && m.outlines[f]) { g.fillStyle = 'rgba(255,80,60,.9)'; m.outlines[f].forEach(([x, y]) => g.fillRect(x * k, y * k, k, k)); }
    // the count curve under the movie, with a dot at this frame
    const q = c.cu.getContext('2d'), w = c.cu.width, h = c.cu.height, pad = 4, cv = m.curve, lo = Math.min(...cv), x = i => pad + i * (w - 2 * pad) / (cv.length - 1), y = v => h - pad - (v - lo) / (1 - lo + 1e-9) * (h - 2 * pad);
    q.clearRect(0, 0, w, h); q.strokeStyle = css('--line'); q.beginPath(); q.moveTo(pad, y(1)); q.lineTo(w - pad, y(1)); q.moveTo(pad, y(lo)); q.lineTo(w - pad, y(lo)); q.stroke();
    q.strokeStyle = '#d0463c'; q.lineWidth = 2; q.beginPath(); cv.forEach((v, i) => i ? q.lineTo(x(i), y(v)) : q.moveTo(x(i), y(v))); q.stroke();
    q.fillStyle = css('--ink'); q.beginPath(); q.arc(x(f), y(cv[f]), 4, 0, 7); q.fill();
  }
  function htick() { clearTimeout(htimer); htimer = null; const b = BODIES.get(IDH); if (!st.play || !b || !b.isConnected) return;
    frame++; hcells.forEach(paintHeart);
    const hr = (MG[0] && MG[0].heart_rate) || 60, n = (MG[0] && MG[0].frames) || 24;
    htimer = setTimeout(htick, document.hidden ? 1000 : Math.max(30, 60000 / hr / n)); }
  function drawHeart(id, body) {
    body.innerHTML = ''; clearTimeout(htimer); htimer = null;
    const H = hOf(id, PANELS[id].h0), bar = barEl(), redraw = () => drawHeart(id, body);
    bar.append(btn(st.play ? '❚❚ Pause' : '▶ Play', st.play ? 'Stop the heartbeat' : 'Play the heartbeat', false, () => { st.play = !st.play; redraw(); }));
    const fr = document.createElement('input'); fr.type = 'range'; fr.min = 0; fr.max = ((MG[0] && MG[0].frames) || 24) - 1; fr.value = frame % (+fr.max + 1); fr.style.width = '90px'; fr.className = 'nmfr';
    fr.setAttribute('aria-label', 'Frame in the heartbeat'); fr.oninput = () => { st.play = false; frame = +fr.value; hcells.forEach(paintHeart); }; bar.append(fr);
    bar.append(btn(st.roi ? 'Outline on' : 'Outline off', 'The scanner\'s own outline of the left ventricle (main pumping chamber) on each frame', st.roi, () => { st.roi = !st.roi; redraw(); }));
    body.appendChild(bar);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:12px;justify-content:safe center;flex-wrap:wrap;row-gap:8px';
    const wrapW = Math.max(200, (body.clientWidth || 600) - 4);
    let side = Math.min(H - 150, Math.floor((wrapW - 12 * (MG.length - 1)) / MG.length)); if (side < 120) side = Math.min(H - 150, wrapW);
    side = Math.max(110, side);
    hcells = MG.map(m => {
      const c = document.createElement('div'); c.style.cssText = 'flex:none;text-align:center;font-size:11px;line-height:1.3;width:' + side + 'px';
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; cv.style.cssText = 'width:' + side + 'px;height:' + side + 'px;border-radius:4px;background:#000';
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'MUGA heartbeat movie, ' + fd(m.date));
      const cu = document.createElement('canvas'); cu.width = 2 * side; cu.height = 70; cu.style.cssText = 'width:' + side + 'px;height:35px;display:block;margin-top:3px';
      cu.setAttribute('role', 'img'); cu.setAttribute('aria-label', 'Counts in the left ventricle over one heartbeat');
      const cap = document.createElement('div'); cap.style.cssText = 'color:var(--muted)';
      const d1 = document.createElement('b'); d1.style.color = 'var(--ink)'; d1.textContent = fd(m.date);
      cap.append(d1, ' · ' + SHORT(m.site), document.createElement('br'), 'EF ' + m.ef_report + '% (report) · ' + m.ef_ours + '% (ours)', document.createElement('br'), 'heart rate ' + m.heart_rate + ' · ' + m.dose_mci + ' mCi');
      c.title = fd(m.date) + ' · ' + LONG(m.site) + '\n' + m.short + '\n' + m.tracer + ' · ' + m.dose_mci + ' mCi';
      c.append(cv, cu, cap); row.appendChild(c); return {m, cv, cu};
    });
    body.appendChild(row); hcells.forEach(paintHeart);
    note(body, 'One averaged heartbeat (' + ((MG[0] && MG[0].frames) || 24) + ' frames, built from hundreds of beats), seen from her front-left. The bright blob on the right is the left ventricle, the main pumping chamber; the red line is the scanner\'s own outline of it. ' +
      'The curve is the tracer counted inside the outline: highest when the chamber is full, lowest after it squeezes. Our EF = how much of the count it pushes out in one beat, using the scanner\'s outline and background region; it matches the report. Played at her heart rate during the scan.');
    if (st.play) htimer = setTimeout(htick, 60);
    if (!body._nmRO) { let w0 = body.clientWidth; body._nmRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; drawHeart(id, body); } }); body._nmRO.observe(body); }
  }

  /* ================= Heart pumping (EF) over time ================= */
  function drawEF(id, body) {
    kill(id); body.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + Math.max(140, hOf(id, PANELS[id].h0) - 30) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Heart ejection fraction over time, echo and MUGA');
    box.appendChild(cv); body.appendChild(box);
    const P = (d, v, extra) => Object.assign({x: pos(ms(d)), y: v, d}, extra);
    const main = EC.filter(e => !/MOD 2C/i.test(e.what)), twoC = EC.filter(e => /MOD 2C/i.test(e.what));
    const E = '#2e9e6e', M = '#d0463c';
    const ds = [
      {label: 'Echo (ultrasound)', data: main.map(e => P(e.date, e.value, {e})), borderColor: E, backgroundColor: E, pointRadius: 4, borderWidth: 2, showLine: true},
      {label: 'Echo, 2-chamber view', data: twoC.map(e => P(e.date, e.value, {e})), borderColor: E, backgroundColor: '#fff', pointRadius: 4, borderWidth: 2, showLine: false},
      {label: 'MUGA (report)', data: MG.map(m => P(m.date, m.ef_report, {m})), borderColor: M, backgroundColor: M, pointStyle: 'triangle', pointRadius: 6, borderWidth: 2, showLine: true},
      {label: 'MUGA (ours)', data: MG.map(m => P(m.date, m.ef_ours, {m})), borderColor: M, backgroundColor: '#fff', pointStyle: 'triangle', pointRadius: 6, borderWidth: 2, showLine: false}];
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin], data: {datasets: ds},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null); ch.canvas.style.cursor = els.length ? 'pointer' : 'default'; },
        onClick: (e, els, ch) => { if (els.length && ch.data.datasets[els[0].datasetIndex].data[els[0].index].m) show(IDH); },
        plugins: {legend: {display: true, position: 'top', align: 'start', labels: {usePointStyle: true, boxWidth: 8, boxHeight: 8, font: {size: 11}, color: css('--ink')}},
          tooltip: {callbacks: {title: it => fd(it[0].raw.d) + ' · ' + LONG((it[0].raw.e || it[0].raw.m).site),
            label: it => it.dataset.label + ': ' + it.parsed.y + '%',
            afterLabel: it => it.raw.e ? it.raw.e.what + ' · ' + it.raw.e.panel : it.raw.m.short}}},
        scales: {x: xAxis(), y: {suggestedMin: 40, suggestedMax: 75, afterFit: s => { s.width = YW; }, title: {display: true, text: 'EF %', color: css('--muted'), font: {size: 10}},
          ticks: {color: css('--muted')}, grid: {color: css('--line')}}}}});
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    note(body, 'Ejection fraction = the share of blood the left ventricle pushes out with each beat. It is watched because HER2 drugs can weaken the heart. Echo numbers come from the lab tables; MUGA from the reports and our own count. ' +
      'Echo and MUGA measure it differently, so a few points apart between them is expected; trends within one method are the fairer comparison.');
  }

  /* ================= plug into the viewer's hooks (after pet_view.js) ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => typeof id === 'string' && id.startsWith('nm:');
  const DRAW = {[ID]: drawDates, [IDB]: drawBone, [IDH]: drawHeart, [IDE]: drawEF};
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANELS[id].title : o.title(id);
  MRD.unit = id => mine(id) ? (id === IDB && st.bmode === 'one' ? fd(st.bpick) : PANELS[id].unit) : o.unit(id);
  MRD.h0 = id => mine(id) ? PANELS[id].h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body); DRAW[id](id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) DRAW[id](id, b); };

  /* Library: Imaging → one group per kind of scan (after Brain MRI and PET): Bone scan, MUGA (heart), and Tracer doses
     (every nuclear scan, so it gets its own group last) */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !'imaging nuclear medicine bone scan muga heart cardiac ejection fraction ef echo tracer dose mci technetium pet fdg'.includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    const groups = [
      BN.length && {key: 'bone', title: 'Bone scan', count: BN.length + ' scans', what: 'bone scan panel', rows: [
        [IDB, 'Whole-body pictures', BN.length + ' scans', 'Front and back whole-body bone scan pictures, every scan side by side on one scale; click one to see it large']]},
      MG.length && {key: 'muga', title: 'MUGA (heart)', count: MG.length + ' scans', what: 'heart panel', rows: [
        [IDH, 'One heartbeat', MG.length + ' scans', 'One averaged heartbeat from each MUGA, beating in step, with the left ventricle outline and our EF check'],
        [IDE, 'Heart pumping (EF)', 'echo + MUGA', 'Ejection fraction over time: echo (lab tables) and MUGA (report and ours)']]},
      {key: 'nmdose', title: 'Tracer doses', count: 'all ' + SC.length + ' nuclear scans', what: 'tracer dose panel', rows: [
        [ID, 'Scans and doses', SC.length + ' scans', 'Every nuclear scan (PET, bone scan, MUGA) on the timeline at its tracer dose; tracer and report summary on hover']]}].filter(Boolean);
    if (!S0) S0 = section(el, 'img', 'Imaging', groups.length + ' groups', true, 'sec', q);
    else { const n = S0.querySelector(':scope>summary .n'); if (n && /group/.test(n.textContent)) n.textContent = (parseInt(n.textContent) + groups.length) + ' groups'; }
    const all = groups.flatMap(g => g.rows.map(r => r[0]));
    S0.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; if ((t === 'All' || t === 'None') && !b._nm) { const f = b.onclick; b._nm = true;
      b.onclick = e => { f(e); setLabSel(all, t === 'All'); }; } });
    groups.forEach(g => {
      const ids = g.rows.map(r => r[0]), k = ids.filter(i => sel.includes(i)).length, gk = 'grp:' + g.key;
      const G = section(S0, 'img:' + g.key, g.title, k ? k + '/' + ids.length : g.count, true, 'grp', q);
      const s = G.firstChild;
      if (ids.length > 1) {
        s.insertBefore(miniBtn('All', 'Show every ' + g.what, () => setLabSel(ids, true)), s.lastChild);
        s.insertBefore(miniBtn('None', 'Hide every ' + g.what, () => setLabSel(ids, false)), s.lastChild);
      }
      s.insertBefore(groupOnlyBtn(g.what, gk, ids, soloLab && soloLab.key === gk, !!(soloLab && ids.some(i => soloLab.key === 'id:' + i)), () => onlyLab(gk, ids, g.title)), s.lastChild);
      g.rows.forEach(([id, label, count, tip]) => {
        const d = document.createElement('div'); d.className = 't';
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(id); cb.setAttribute('aria-label', 'Compare ' + PANELS[id].title);
        cb.onclick = e => { e.stopPropagation(); setLabSel([id], cb.checked); };
        const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip;
        const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
        const only = onlyBtn('Show only ' + PANELS[id].title + ' (deselect the others)', () => onlyLab('id:' + id, [id], PANELS[id].title), soloLab && soloLab.key === 'id:' + id);
        d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([id], cb.checked); };
        G.appendChild(d);
      });
    });
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
