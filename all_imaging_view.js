/* Imaging → All imaging in the Library of the lab viewer (labs.html): every imaging study of every kind on the shared time axis.
   Loaded after imaging_view.js (and the PET / nuclear medicine files when present) by make_lab_view.py, only when
   local/imaging/studies.json exists (made outside this repo by ../imaging/all_studies_export.py).
   Everything about the patient (dates, hospitals, exam names, report wording, image counts) comes from STUDY_DATA, never from this code.
   Panel (same hooks as the brain MRI and PET panels, so it gets the same ⤒ ↑ ↓ ⤓ − + × controls and Compare stacking):
     imgall:dates = one row per kind of scan (brain MRI, head CT, spine MRI, PET, body CT, ultrasound, breast, echo, X-ray, …),
                    one point per study, coloured by hospital. Filled = pictures on file; hollow = report only;
                    square = pictures with no report on file. Hover: exam, the report's short impression, image count.
                    Click a brain MRI we measured: open it in the slice viewer. Click a PET, nuclear or CT scan: show its own panels.
   Library: an "All imaging" group under Imaging with the panel row and one row per kind of scan (tick = shown in the panel;
   "only" = only that kind). Hidden kinds are kept in localStorage labs.imgall.view.
   Data: STUDY_DATA = {kinds: [{key, label}], studies: [{date, kind, site, hospital, part, exam, short, reports, images}], note, made} */
(() => {
  if (typeof STUDY_DATA === 'undefined' || !STUDY_DATA.studies || !STUDY_DATA.studies.length) return;
  const ST = STUDY_DATA.studies.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const ALLK = STUDY_DATA.kinds.filter(k => ST.some(s => s.kind === k.key));
  const ID = 'imgall:dates';
  const PANELS = {[ID]: {title: 'All imaging · Scan dates', unit: ST.length + ' studies · every kind', h0: 40 + 21 * ALLK.length}};
  // short row labels for the 46 px label column (the hover box and the Library carry the full name)
  const SHORTK = {mri_brain: 'Brain MR', ct_head: 'Head CT', mri_spine: 'Spine MR', pet: 'PET', nm: 'Nuc med', ct_body: 'Body CT', mri_body: 'Body MR',
    us_body: 'Abd US', breast: 'Breast', echo: 'Echo', vessel: 'Vessels', xray: 'X-ray', ir: 'IR'};
  const LABEL = Object.fromEntries(ALLK.map(k => [k.key, k.label]));
  const fd = d => new Date(ms(d)).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const st = Object.assign({hidden: []}, store.get('imgall.view', {}));
  const save = () => store.set('imgall.view', {hidden: st.hidden});
  const shown = () => ALLK.filter(k => !st.hidden.includes(k.key));
  const BODIES = new Map();
  const kill = id => { const c = charts.get(id); if (c) { c.destroy(); charts.delete(id); } };
  const measured = d => !!(typeof IMG_DATA !== 'undefined' && (IMG_DATA.viewer_scans || []).some(s => s.date === d));

  /* hover-box text: wrapped by hand to what fits across the chart (the chart library does not wrap; a phone chart is narrow) */
  const wrap = (t, n) => { const out = []; let line = ''; String(t).split(/\s+/).forEach(w => { if (line && (line + ' ' + w).length > n) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; });
    if (line) out.push(line); return out; };
  const fit = (lines, ch) => { const n = Math.max(24, Math.min(76, Math.floor(((ch && ch.width) || 900) / 6.6) - 5)); return lines.reduce((o, l) => o.concat(String(l).length > n ? wrap(l, n) : [l]), []); };

  function xAxis() {
    const TK = ticks();
    return {type: 'linear', min: 0, max: 100, afterFit: tEdge, afterBuildTicks: a => { a.ticks = TK.map(k => ({value: k.value})); },
      ticks: {color: css('--muted'), autoSkip: false, maxRotation: 0, callback: (v, i) => TK[i] ? TK[i].label : ''},
      grid: {color: c => { const k = TK[c.index]; return k && (k.year || k.brk) ? (k.brk ? css('--ink2') : css('--line')) : 'transparent'; }}};
  }
  const guide = {id: 'imgallGuide', afterDatasetsDraw(c) { if (hoverX == null) return; const {ctx, chartArea: a, scales: {x}} = c, px = x.getPixelForValue(hoverX);
    if (px < a.left || px > a.right) return; ctx.save(); ctx.strokeStyle = css('--muted'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke(); ctx.restore(); }};

  // what a click on a study does: brain MRI we measured -> slice viewer; PET / nuclear -> that kind's own scan-dates panel
  const action = s => s.kind === 'mri_brain' && measured(s.date) && typeof window.openMriViewer === 'function' ? ['Click: open it in the slice viewer', () => window.openMriViewer(s.date)]
    : s.kind === 'pet' && typeof PET_DATA !== 'undefined' ? ['Click: show the PET panels', () => setLabSel(['pet:dates'], true)]
    : s.kind === 'nm' && typeof NM_DATA !== 'undefined' && MRD.isId('nm:dates') ? ['Click: show the nuclear medicine panel', () => setLabSel(['nm:dates'], true)]
    : s.kind === 'ct_body' && typeof window.ctvOpen === 'function' && window.ctvOpen(s.date) ? ['Click: open it in the body CT slice viewer', window.ctvOpen(s.date)]   // ct_viewer_view.js
    : typeof CT_DATA !== 'undefined' && MRD.isId('ct:dates') && (CT_DATA.scans || []).some(c => c.date === s.date) && /^(ct_|vessel)/.test(s.kind) ? ['Click: show the CT panels', () => setLabSel(['ct:dates'], true)]   // any CT the CT group lists, the arm CT angiogram too
    : s.kind === 'mri_spine' && typeof window.spineOpen === 'function' && window.spineOpen(s.date) ? ['Click: open it in the spine slice viewer', window.spineOpen(s.date)]   // spine_view.js
    : typeof window.xrusOpen === 'function' && window.xrusOpen(s.kind, s.date, s.exam) ? ['Click: see its pictures', window.xrusOpen(s.kind, s.date, s.exam)]   // X-ray and ultrasound groups (xr_us_view.js)
    : null;

  function drawDates(id, body) {
    kill(id); body.innerHTML = '';
    const K = shown();
    if (!K.length) { const n = document.createElement('div'); n.className = 'sub'; n.textContent = 'Every kind of scan is switched off: tick one under Library → Imaging → All imaging.'; body.appendChild(n); return; }
    const box = document.createElement('div'); box.style.cssText = 'position:relative;height:' + hOf(id, 40 + 21 * K.length) + 'px';
    const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Every imaging study by kind of scan and date');
    box.appendChild(cv); body.appendChild(box);
    const keys = K.map(k => k.key);
    const pts = ST.filter(s => keys.includes(s.kind)).map(s => ({x: pos(ms(s.date)), y: keys.indexOf(s.kind), s}));
    const c = new Chart(cv, {type: 'scatter', plugins: [guide, momentPlugin],
      data: {datasets: [{data: pts, parsing: true,
        pointStyle: p => p.raw && !p.raw.s.reports ? 'rect' : 'circle',
        pointRadius: p => p.raw && p.raw.s.images ? 6 : 5, pointHoverRadius: 8,
        pointBackgroundColor: p => p.raw && p.raw.s.images ? srcColor(p.raw.s.site) : css('--bg') || '#fff',
        pointBorderColor: p => p.raw ? (p.raw.s.images ? '#fff' : srcColor(p.raw.s.site)) : '#888',
        pointBorderWidth: p => p.raw && p.raw.s.images ? 1 : 2}]},
      options: {animation: false, maintainAspectRatio: false, clip: false, layout: TLAY(),
        onHover: (e, els, ch) => { const xv = ch.scales.x.getValueForPixel(e.x); setHover(xv >= 0 && xv <= 100 ? xv : null);
          ch.canvas.style.cursor = els.length && action(ch.data.datasets[0].data[els[0].index].s) ? 'pointer' : 'default'; },
        onClick: (e, els, ch) => { if (!els.length) return; const a = action(ch.data.datasets[0].data[els[0].index].s); if (a) a[1](); },
        plugins: {legend: {display: false}, tooltip: {displayColors: false, callbacks: {
          title: it => fd(it[0].raw.s.date) + ' · ' + it[0].raw.s.hospital,
          label: it => { const s = it.raw.s, a = action(s);
            return fit([LABEL[s.kind] + ': ' + s.exam].concat(s.short ? [s.short] : [],
              [s.images ? s.images.toLocaleString() + ' images on file' + (s.reports ? '' : ' · no report on file') : 'report only: pictures not on file (request on CD)'],
              a ? [a[0]] : []), it.chart); }}}},
        scales: {x: xAxis(),
          y: {min: -0.6, max: K.length - 0.4, reverse: true, afterFit: s => { s.width = YW; },
            afterBuildTicks: a => { a.ticks = K.map((_, i) => ({value: i})); },
            ticks: {color: css('--muted'), autoSkip: false, padding: 2, font: {size: 9}, callback: v => SHORTK[keys[v]] || (LABEL[keys[v]] || '').slice(0, 8)},
            grid: {color: css('--line'), drawTicks: false}}}}});   // no tick marks: the 46 px column then fits labels up to ~42 px wide
    charts.set(id, c); box.onmouseleave = () => setHover(null);
    const n = document.createElement('div'); n.className = 'sub'; n.style.marginTop = '4px';
    const off = ALLK.length - K.length;
    n.textContent = 'Filled = pictures on file · hollow = report only · square = pictures with no report on file. Colour = hospital.' +
      (off ? ' ' + off + ' kind' + (off > 1 ? 's' : '') + ' of scan switched off in the Library.' : '');
    body.appendChild(n);
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANELS[id].title : o.title(id);
  MRD.unit = id => mine(id) ? (st.hidden.length ? ST.filter(s => !st.hidden.includes(s.kind)).length + ' of ' + ST.length + ' studies' : PANELS[id].unit) : o.unit(id);
  MRD.h0 = id => mine(id) ? 40 + 21 * Math.max(1, shown().length) : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body); drawDates(id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) drawDates(id, b); };
  const redraw = () => { MRD.refresh(ID); updateBar(); list(); };
  const setKinds = (keys, on) => { st.hidden = on ? st.hidden.filter(k => !keys.includes(k)) : [...new Set(st.hidden.concat(keys))]; save();
    if (on && !sel.includes(ID)) setLabSel([ID], true); redraw(); };

  /* Library: Imaging → All imaging (a group under the Imaging heading the brain MRI file makes) */
  MRD.section = (el, q) => {
    o.section(el, q);
    if (q && !('imaging all every scan dates kinds ' + ALLK.map(k => k.label.toLowerCase()).join(' ') + ' ct ultrasound xray x-ray mammogram echo').includes(q)) return;
    let S0 = [...el.children].find(d => d.tagName === 'DETAILS' && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (!S0) S0 = section(el, 'img', 'Imaging', '1 group', true, 'sec', q);
    else { const n = S0.querySelector(':scope>summary .n'); if (n && /group/.test(n.textContent)) n.textContent = (parseInt(n.textContent) + 1) + ' groups'; }
    // the Imaging heading's All / None also show / hide this panel
    S0.querySelectorAll(':scope>summary button.mini').forEach(b => { const t = b.textContent; if ((t === 'All' || t === 'None') && !b._imgall) { const f = b.onclick; b._imgall = true;
      b.onclick = e => { f(e); setLabSel([ID], t === 'All'); }; } });
    const G = section(S0, 'img:all', 'All imaging', ST.length + ' studies', true, 'grp', q);
    const s = G.firstChild, keys = ALLK.map(k => k.key);
    const kindSolo = st.hidden.length === keys.length - 1 ? keys.find(k => !st.hidden.includes(k)) : null;
    s.insertBefore(miniBtn('All', 'Show the panel with every kind of scan', () => { setKinds(keys, true); }), s.lastChild);
    s.insertBefore(miniBtn('None', 'Hide the All imaging panel', () => setLabSel([ID], false)), s.lastChild);
    s.insertBefore(groupOnlyBtn('All imaging panel', 'grp:imgall', [ID], soloLab && soloLab.key === 'grp:imgall', false, () => onlyLab('grp:imgall', [ID], 'All imaging')), s.lastChild);
    const row = (label, count, tip, on, click, onlyTip, onlyFn, onlyOn, indent) => {
      const d = document.createElement('div'); d.className = 't'; if (indent) d.style.paddingLeft = '34px';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = on; cb.setAttribute('aria-label', label);
      cb.onclick = e => { e.stopPropagation(); click(cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
      d.append(cb, nm, onlyBtn(onlyTip, onlyFn, onlyOn), n); d.onclick = () => { cb.checked = !cb.checked; click(cb.checked); };
      G.appendChild(d);
    };
    row('Scan dates (every kind)', ST.length + ' · ' + ST.filter(x => !x.images).length + ' no pictures',
      'Every imaging study on file as a point on the timeline, one row per kind of scan, coloured by hospital; the report\'s summary on hover',
      sel.includes(ID), on => setLabSel([ID], on), 'Show only ' + PANELS[ID].title + ' (deselect the others)',
      () => onlyLab('id:' + ID, [ID], PANELS[ID].title), soloLab && soloLab.key === 'id:' + ID);
    ALLK.forEach(k => { const n = ST.filter(x => x.kind === k.key), np = n.filter(x => !x.images).length;
      row(k.label, n.length + (np ? ' · ' + np + ' no pictures' : ''), 'Tick: show ' + k.label.toLowerCase() + ' studies as a row of the All imaging panel',
        sel.includes(ID) && !st.hidden.includes(k.key), on => setKinds([k.key], on),
        kindSolo === k.key ? 'Turn off "only": show every kind of scan again' : 'Show only ' + k.label.toLowerCase() + ' in the All imaging panel',
        () => { if (kindSolo === k.key) return setKinds(keys, true); st.hidden = keys.filter(x => x !== k.key); setKinds([k.key], true); }, kindSolo === k.key, true); });
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
