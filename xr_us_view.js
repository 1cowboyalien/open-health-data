/* Imaging → X-ray and Imaging → Ultrasound in the Library of the lab viewer (labs.html).
   Loaded after the other imaging files by make_lab_view.py, only when local/imaging/xr_us/xr_us.json exists (made outside this repo
   by ../imaging/xr_us/build_xr_us.py). Everything about the patient (dates, hospitals, exam names, report wording, pictures) comes
   from XRUS_DATA, never from this code.
   One Library group per entry in XRUS_DATA.groups (key 'xr' = X-ray, 'us' = Ultrasound), each with two panels:
     <key>:dates = every study of that kind on the shared time axis, one row per kind (e.g. chest X-ray, port placement, mammogram;
                   abdomen, breast, arm veins, heart), coloured by hospital; filled = our pictures here, hollow = report only.
                   Click a study with pictures: show it in the Pictures panel.
     <key>:pics  = our pictures from the image files: one card per study (its first picture), click a card to see all its pictures
                   large: a date button for every study, ◀ ▶ / click / mouse wheel, ▶ Step through (every picture, then the next study),
                   Bright and Contrast sliders (screen only, CSS filter), each picture sized as it is drawn; a row filter; studies with no
                   pictures here are listed under the cards.
   Data: XRUS_DATA = {groups: [{key, title, rows: [{key, label}], studies: [{date, row, site, hospital, exam, short, reports, images,
           pics: [{f, w, h}], private?}]}], note}. private = an intimate exam listed without its pictures (the builder decides). Pictures are served by serve_viewer.py from local/imaging/<f> (.jpg).
   window.xrusOpen(kind, date) lets the All imaging panel open a study here. */
(() => {
  if (typeof XRUS_DATA === 'undefined' || !XRUS_DATA.groups) return;
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const SITE = Object.fromEntries(((typeof IMG_DATA !== 'undefined' && IMG_DATA.sites) || []).map(s => [s.key, s]));
  const SHORT = (k, h) => (SITE[k] && SITE[k].short) || h || k;
  const SHORTROW = {chest: 'Chest', port: 'Port', mammo: 'Mammo', other: 'Other', abdomen: 'Abdomen', breast: 'Breast', veins: 'Arm veins', heart: 'Heart'};
  const tidy = t => String(t || '').replace(/[-=_*]{4,}/g, ' ').replace(/\s{2,}/g, ' ').trim();   // report text keeps its divider lines
  const G = XRUS_DATA.groups.filter(g => g.studies && g.studies.length).map(g => {
    const S = g.studies.map(s => Object.assign({}, s, {short: tidy(s.short)})).sort((a, b) => a.date < b.date ? -1 : 1);
    const st = Object.assign({row: '', mode: 'all', pick: '', i: 0, b: 100, c: 100}, store.get(g.key + '.view', {}));
    return {g, S, st, ID: g.key + ':dates', IDP: g.key + ':pics', LABEL: Object.fromEntries(g.rows.map(r => [r.key, r.label])),
      save() { store.set(g.key + '.view', {row: st.row, mode: st.mode, pick: st.pick, i: st.i, b: st.b, c: st.c}); }};
  });
  if (!G.length) return;
  const PANELS = {};
  G.forEach(x => {
    const np = x.S.filter(s => s.pics.length).length;
    PANELS[x.ID] = {x, kind: 'dates', title: x.g.title + ' · Scan dates', unit: x.S.length + ' studies · ' + (x.S.length - np) + ' report only', h0: 40 + 24 * x.g.rows.length};
    PANELS[x.IDP] = {x, kind: 'pics', title: x.g.title + ' · Pictures', unit: np + ' studies with pictures', h0: 420};
  });
  const BODIES = new Map();
  const kill = id => { const c = charts.get(id); if (c) { c.destroy(); charts.delete(id); } };
  const note = (body, txt) => { const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '6px'; n.textContent = txt; body.appendChild(n); return n; };
  const btn = (t, tip, on, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = tip; b.setAttribute('aria-pressed', !!on);
    b.style.cssText = 'font-size:11px;padding:1px 8px;line-height:17px' + (on ? ';outline:1px solid var(--accent)' : ''); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const wrap = (t, n) => { const out = []; let line = ''; String(t).split(/\s+/).forEach(w => { if (line && (line + ' ' + w).length > n) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; });
    if (line) out.push(line); return out; };
  const fit = (lines, ch) => { const n = Math.max(24, Math.min(76, Math.floor(((ch && ch.width) || 900) / 6.6) - 5)); return lines.reduce((o, l) => o.concat(String(l).length > n ? wrap(l, n) : [l]), []); };
  const src = p => '/imaging/' + p.f;

  function xAxis() {
    const TK = ticks();
    return {type: 'linear', min: 0, max: 100, afterFit: tEdge, afterBuildTicks: a => { a.ticks = TK.map(k => ({value: k.value})); },
      ticks: {color: css('--muted'), autoSkip: false, maxRotation: 0, callback: (v, i) => TK[i] ? TK[i].label : ''},
      grid: {color: c => { const k = TK[c.index]; return k && (k.year || k.brk) ? (k.brk ? css('--ink2') : css('--line')) : 'transparent'; }}};
  }
  const guide = {id: 'xrusGuide', afterDatasetsDraw(c) { if (hoverX == null) return; const {ctx, chartArea: a, scales: {x}} = c, px = x.getPixelForValue(hoverX);
    if (px < a.left || px > a.right) return; ctx.save(); ctx.strokeStyle = css('--muted'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke(); ctx.restore(); }};

  // show one study large in its group's Pictures panel
  function openStudy(x, s) {
    x.st.mode = 'one'; x.st.pick = s.date + '|' + s.row; x.st.i = 0; x.st.row = ''; x.save();
    if (!sel.includes(x.IDP)) setLabSel([x.IDP], true); else MRD.refresh(x.IDP);
    setTimeout(() => { const w = document.querySelector(`.cmp[data-id="${x.IDP}"]`); if (w) w.scrollIntoView({block: 'start', behavior: 'smooth'}); }, 80);
  }

  /* ================= Scan dates ================= */
  function drawDates(id, body) {
    const x = PANELS[id].x, rows = x.g.rows.map(r => r.key);
    kill(id); body.innerHTML = '';
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + hOf(id, PANELS[id].h0) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', x.g.title + ' studies by kind and date');
    box.appendChild(cv); body.appendChild(box);
    const pts = x.S.map(s => ({x: pos(ms(s.date)), y: rows.indexOf(s.row), s}));
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin],
      data: {datasets: [{data: pts, parsing: true, pointRadius: p => p.raw && p.raw.s.pics.length ? 7 : 5, pointHoverRadius: 9,
        pointBackgroundColor: p => p.raw && p.raw.s.pics.length ? srcColor(p.raw.s.site) : css('--bg') || '#fff',
        pointBorderColor: p => p.raw ? (p.raw.s.pics.length ? '#fff' : srcColor(p.raw.s.site)) : '#888',
        pointBorderWidth: p => p.raw && p.raw.s.pics.length ? 1 : 2}]},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null);
          ch.canvas.style.cursor = els.length && ch.data.datasets[0].data[els[0].index].s.pics.length ? 'pointer' : 'default'; },
        onClick: (e, els, ch) => { if (!els.length) return; const s = ch.data.datasets[0].data[els[0].index].s; if (s.pics.length) openStudy(x, s); },
        plugins: {legend: {display: false}, tooltip: {displayColors: false, callbacks: {
          title: it => fd(it[0].raw.s.date) + ' · ' + it[0].raw.s.hospital,
          label: it => { const s = it.raw.s;
            return fit([x.LABEL[s.row] + ': ' + s.exam].concat(s.short ? [s.short] : [],
              [s.pics.length ? s.pics.length + ' of our pictures (' + s.images + ' image files) · click to see them' : s.private ? 'pictures on file, kept off the site (private exam)' : s.images ? s.images + ' image files, none we can show' : 'report only: pictures not on file (request on CD)']), it.chart); }}}},
        scales: {x: xAxis(),
          y: {min: -0.6, max: rows.length - 0.4, reverse: true, afterFit: s => { s.width = YW; },
            afterBuildTicks: a => { a.ticks = rows.map((_, i) => ({value: i})); },
            ticks: {color: css('--muted'), autoSkip: false, padding: 2, font: {size: 9}, callback: v => SHORTROW[rows[v]] || (x.LABEL[rows[v]] || '').slice(0, 8)},
            grid: {color: css('--line'), drawTicks: false}}}}});
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    note(body, 'Filled = our pictures here (click to see them) · hollow = report only. Colour = hospital.');
  }

  /* ================= Pictures ================= */
  // ▶ Step through: every picture of the open study, then on to the next study with pictures (in the row filter), round again
  const PLAY = {on: null, t: null};
  const stopPlay = () => { clearTimeout(PLAY.t); PLAY.t = null; PLAY.on = null; };
  function stepPlay(id, x, body) {
    if (PLAY.on !== id || !body.isConnected || x.st.mode !== 'one') return stopPlay();
    const st = x.st, order = x.S.filter(s => s.pics.length && (!st.row || s.row === st.row)), j = order.findIndex(s => s.date + '|' + s.row === st.pick);
    const one = order[j] || x.S.find(s => s.date + '|' + s.row === st.pick);
    if (one && st.i + 1 < one.pics.length) st.i++; else if (order.length) { const nx = order[(j + 1) % order.length]; st.pick = nx.date + '|' + nx.row; st.i = 0; }
    x.save(); drawPics(id, body); PLAY.t = setTimeout(() => stepPlay(id, x, body), 1600);
  }
  function drawPics(id, body) {
    const x = PANELS[id].x, st = x.st;
    body.innerHTML = '';
    const withPics = x.S.filter(s => s.pics.length);
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:6px';
    const redraw = () => drawPics(id, body);
    const one = st.mode === 'one' ? withPics.find(s => s.date + '|' + s.row === st.pick) : null;
    if (one) {
      const n = one.pics.length; st.i = Math.max(0, Math.min(n - 1, st.i || 0));
      const order = withPics.filter(s => !st.row || s.row === st.row || s === one);
      const pick = s => { st.pick = s.date + '|' + s.row; st.i = 0; x.save(); redraw(); };
      // every study with pictures as a date button, so any one is a click away
      bar.append(btn('◀ All studies', 'Back to every study with pictures', false, () => { stopPlay(); st.mode = 'all'; x.save(); redraw(); }));
      order.forEach(s => bar.append(btn(fd(s.date).replace(/^(\w+) (\d+), (\d+)$/, '$1 $3'), fd(s.date) + ' · ' + s.hospital + '\n' + x.LABEL[s.row] + ': ' + s.exam + ' · ' + s.pics.length + ' pictures',
        s === one, () => { stopPlay(); pick(s); })));
      body.appendChild(bar);
      const bar2 = document.createElement('div'); bar2.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:6px';
      const go = d => { st.i = (st.i + d + n) % n; x.save(); redraw(); };
      bar2.append(btn('◀', 'Previous picture', false, () => { stopPlay(); go(-1); }),
        Object.assign(document.createElement('span'), {textContent: (st.i + 1) + ' / ' + n, style: 'font-size:11px;color:var(--muted);min-width:42px;text-align:center'}),
        btn('▶', 'Next picture', false, () => { stopPlay(); go(1); }),
        btn(PLAY.on === id ? '❚❚' : '▶ Step through', PLAY.on === id ? 'Stop' : 'Show every picture in turn, then the next study', false, () => {
          if (PLAY.on === id) stopPlay(); else { stopPlay(); PLAY.on = id; PLAY.t = setTimeout(() => stepPlay(id, x, body), 1600); } redraw(); }));
      // brightness and contrast change only how the picture is shown (CSS filter), never the file
      const slider = (label, key, tip) => { const l = document.createElement('label'); l.title = tip;
        l.style.cssText = 'font-size:11px;color:var(--muted);display:flex;align-items:center;gap:3px;margin-left:6px';
        const r = document.createElement('input'); r.type = 'range'; r.min = 40; r.max = 220; r.step = 5; r.value = st[key]; r.style.width = '80px'; r.setAttribute('aria-label', label);
        r.oninput = () => { st[key] = +r.value; x.save(); const im = body.querySelector('img.xrusbig'); if (im) im.style.filter = filt(); }; l.append(label, r); return l; };
      bar2.append(slider('Bright', 'b', 'Brightness of the picture on screen'), slider('Contrast', 'c', 'Contrast of the picture on screen'),
        btn('Reset', 'Normal brightness and contrast', false, () => { st.b = 100; st.c = 100; x.save(); redraw(); }));
      body.appendChild(bar2);
      const cap = document.createElement('div'); cap.style.cssText = 'font-size:12px;margin-bottom:6px';
      const b = document.createElement('b'); b.textContent = fd(one.date) + ' · ' + one.hospital; cap.append(b, ' · ' + x.LABEL[one.row] + ': ' + one.exam);
      if (one.short) { const p = document.createElement('div'); p.className = 'sub'; p.textContent = one.short; cap.appendChild(p); }
      body.appendChild(cap);
      // sized for this picture each time it is drawn (tall and wide pictures both fit)
      const p = one.pics[st.i], H = Math.max(420, hOf(id, PANELS[id].h0) - 180, p.h > 1.6 * p.w ? 560 : 0), W = Math.max(200, (body.clientWidth || 600) - 4);
      const k = Math.min(W / p.w, H / p.h, 2.5);
      const im = document.createElement('img'); im.className = 'xrusbig'; im.src = src(p); im.alt = x.g.title + ' picture ' + (st.i + 1) + ' of ' + n + ', ' + fd(one.date);
      im.style.cssText = 'display:block;margin:0 auto;background:#000;border-radius:4px;width:' + Math.round(p.w * k) + 'px;height:' + Math.round(p.h * k) + 'px;filter:' + filt();
      im.onclick = () => { stopPlay(); go(1); }; im.style.cursor = n > 1 ? 'pointer' : 'default';
      im.addEventListener('wheel', e => { if (n < 2) return; e.preventDefault(); stopPlay(); go(e.deltaY > 0 ? 1 : -1); }, {passive: false});
      body.appendChild(im);
      const strip = document.createElement('div'); strip.style.cssText = 'display:flex;gap:4px;overflow-x:auto;margin-top:6px;padding-bottom:2px';
      one.pics.forEach((q, i) => { const t = document.createElement('img'); t.src = src(q); t.alt = 'picture ' + (i + 1);
        t.style.cssText = 'flex:none;height:54px;border-radius:3px;cursor:pointer;background:#000;' + (i === st.i ? 'outline:2px solid var(--accent)' : 'opacity:.75');
        t.onclick = () => { stopPlay(); st.i = i; x.save(); redraw(); }; strip.appendChild(t); });
      body.appendChild(strip);
      note(body, (XRUS_DATA.note || '') + ' Click the picture, ▶ or the mouse wheel over it for the next one; Bright and Contrast change only the screen.');
      if (!body._xrusRO) { let w0 = body.clientWidth; body._xrusRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; drawPics(id, body); } }); body._xrusRO.observe(body); }
      function filt() { return 'brightness(' + st.b + '%) contrast(' + st.c + '%)'; }
      return;
    }
    const rowsWith = x.g.rows.filter(r => withPics.some(s => s.row === r.key));
    if (st.row && !rowsWith.some(r => r.key === st.row)) st.row = '';
    bar.append(btn('All', 'Every study with pictures', !st.row, () => { st.row = ''; x.save(); redraw(); }));
    rowsWith.forEach(r => bar.append(btn(r.label, 'Only ' + r.label.toLowerCase(), st.row === r.key, () => { st.row = r.key; x.save(); redraw(); })));
    body.appendChild(bar);
    const list = withPics.filter(s => !st.row || s.row === st.row);
    const grid = document.createElement('div'); grid.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
    const W = Math.max(200, (body.clientWidth || 600) - 4), cw = W < 420 ? Math.floor((W - 8) / 2) : 170;
    list.forEach(s => {
      const c = document.createElement('div'); c.style.cssText = 'flex:none;width:' + cw + 'px;font-size:11px;line-height:1.3;cursor:zoom-in';
      c.title = fd(s.date) + ' · ' + s.hospital + '\n' + s.exam + (s.short ? '\n' + s.short : '') + '\nClick: see all ' + s.pics.length + ' pictures';
      const im = document.createElement('img'); im.src = src(s.pics[0]); im.alt = x.g.title + ', ' + fd(s.date); im.loading = 'lazy';
      im.style.cssText = 'display:block;width:100%;height:' + Math.round(cw * 0.78) + 'px;object-fit:contain;background:#000;border-radius:4px';
      const cap = document.createElement('div'); cap.style.cssText = 'color:var(--muted);margin-top:2px';
      const b = document.createElement('b'); b.style.color = 'var(--ink)'; b.textContent = fd(s.date);
      cap.append(b, ' · ' + SHORT(s.site, s.hospital), document.createElement('br'), x.LABEL[s.row] + ' · ' + s.pics.length + ' picture' + (s.pics.length > 1 ? 's' : ''));
      c.append(im, cap); c.onclick = () => openStudy(x, s); grid.appendChild(c);
    });
    body.appendChild(grid);
    const none = x.S.filter(s => !s.pics.length && (!st.row || s.row === st.row));
    if (none.length) note(body, 'No pictures here for: ' + none.map(s => fd(s.date) + ' ' + (SHORTROW[s.row] || s.row).toLowerCase() + ' (' + SHORT(s.site, s.hospital) + (s.private ? ', pictures kept private' : s.images ? ', images we cannot show' : ', report only') + ')').join(' · ') + '.');
    note(body, (XRUS_DATA.note || '') + ' Click a study to see all its pictures large.');
    if (!body._xrusRO) { let w0 = body.clientWidth; body._xrusRO = new ResizeObserver(() => { const w = body.clientWidth; if (w && Math.abs(w - w0) > 8 && body.isConnected) { w0 = w; drawPics(id, body); } }); body._xrusRO.observe(body); }
  }

  // the All imaging panel asks here first: a study of this kind with pictures opens in its group's Pictures panel
  const KIND_GROUP = {xray: 'xr', ir: 'xr', breast: null, us_body: 'us', echo: 'us', vessel: 'us'};
  window.xrusOpen = (kind, date, exam) => {
    const keys = kind === 'breast' ? (/mam/i.test(exam || '') ? ['xr', 'us'] : ['us', 'xr']) : kind === 'ir' ? ['xr', 'us'] : [KIND_GROUP[kind]];
    for (const k of keys) { const x = G.find(y => y.g.key === k); const s = x && x.S.find(y => y.date === date && y.pics.length); if (s) return () => openStudy(x, s); }
    return null;
  };

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => !!PANELS[id];
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANELS[id].title : o.title(id);
  MRD.unit = id => { if (!mine(id)) return o.unit(id); const P = PANELS[id], st = P.x.st;
    return P.kind === 'pics' && st.mode === 'one' && st.pick ? fd(st.pick.split('|')[0]) : P.unit; };
  MRD.h0 = id => mine(id) ? PANELS[id].h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body); (PANELS[id].kind === 'dates' ? drawDates : drawPics)(id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) (PANELS[id].kind === 'dates' ? drawDates : drawPics)(id, b); };

  /* Library: Imaging → X-ray, Imaging → Ultrasound (groups under the Imaging heading the brain MRI file makes) */
  MRD.section = (el, q) => {
    o.section(el, q);
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    G.forEach(x => {
      const words = 'imaging pictures scan dates ' + x.g.title.toLowerCase() + ' ' + x.g.rows.map(r => r.label.toLowerCase()).join(' ') + (x.g.key === 'xr' ? ' xray x-ray radiograph fluoroscopy port mammogram' : ' ultrasound sonogram echo doppler');
      if (q && !words.includes(q)) return;
      if (!S0) S0 = section(el, 'img', 'Imaging', '0 groups', true, 'sec', q);
      const n0 = S0.querySelector(':scope>summary .n'); if (n0 && /group/.test(n0.textContent)) n0.textContent = (parseInt(n0.textContent) + 1) + ' groups';
      const ids = [x.ID, x.IDP], k = ids.filter(i => sel.includes(i)).length;
      S0.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent, tag = '_xrus_' + x.g.key; if ((t === 'All' || t === 'None') && !b[tag]) { const f = b.onclick; b[tag] = true;
        b.onclick = e => { f(e); setLabSel(ids, t === 'All'); }; } });
      const Gd = section(S0, 'img:' + x.g.key, x.g.title, k ? k + '/' + ids.length : x.S.length + ' studies', true, 'grp', q);
      const s = Gd.firstChild, key = 'grp:' + x.g.key;
      s.insertBefore(miniBtn('All', 'Show every ' + x.g.title + ' panel', () => setLabSel(ids, true)), s.lastChild);
      s.insertBefore(miniBtn('None', 'Hide every ' + x.g.title + ' panel', () => setLabSel(ids, false)), s.lastChild);
      s.insertBefore(groupOnlyBtn(x.g.title + ' panel', key, ids, soloLab && soloLab.key === key, !!(soloLab && soloLab.key.startsWith('id:' + x.g.key + ':')), () => onlyLab(key, ids, x.g.title)), s.lastChild);
      const row = (id, label, count, tip) => {
        const d = document.createElement('div'); d.className = 't';
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(id); cb.setAttribute('aria-label', 'Compare ' + PANELS[id].title);
        cb.onclick = e => { e.stopPropagation(); setLabSel([id], cb.checked); };
        const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip;
        const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
        const only = onlyBtn('Show only ' + PANELS[id].title + ' (deselect the others)', () => onlyLab('id:' + id, [id], PANELS[id].title), soloLab && soloLab.key === 'id:' + id);
        d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([id], cb.checked); };
        Gd.appendChild(d);
      };
      const np = x.S.filter(t => t.pics.length).length;
      row(x.ID, 'Scan dates', x.S.length + ' · ' + x.g.rows.length + ' kinds', 'Every ' + x.g.title.toLowerCase() + ' study on the timeline, one row per kind (' + x.g.rows.map(r => r.label.toLowerCase()).join(', ') + '); the report\'s summary on hover');
      row(x.IDP, 'Pictures', np + ' studies', 'Our pictures from the image files, one card per study; click a card to see all its pictures large');
    });
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
