/* Treatment decisions section in the Library of the lab viewer (labs.html). Used by make_lab_view.py when local/decisions/decisions.json exists.
   Everything about the patient (steps, options, doctors, quotes, sources, wording) comes from DEC_DATA, never from this code.
   Panel dec:tree = a top-down decision tree: one row per step on the path taken; options that were raised but not taken sit
   beside the step and end there; open options are dashed. Click a box for its summary, quote, who and sources.
   Switches: show who (a line on every box), show supportive-care boxes (kind 'supp'), open all.
   Library: the panel row, then one group per year listing each step and its options (↳); a click opens that box in the panel.
   Data: DEC_DATA = {title, unit, intro, kinds:{taken,chose,closed,open,supp: legend text}, gap_text, footnote, keywords,
     steps:[{date,t,s,who,sum,q?,gap?,k?:'open',src:[{label,path,line}],
             br:[{k:'chose'|'closed'|'open'|'supp',date,t,s,who,sum,q?,gap?,src:[...]}]}]}, made outside this repo (it holds health data). */
(() => {
  const D = DEC_DATA, ID = 'dec:tree';
  const PANEL = {title: D.title, unit: D.unit, h0: 640};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const V = Object.assign({who: false, supp: false, open: []}, store.get('dec.view', {}));
  const save = () => store.set('dec.view', V);
  let BODY = null, RO = null;
  const redraw = () => { if (BODY && BODY.isConnected) draw(ID, BODY); };

  if (!document.getElementById('decCss')) { const st = document.createElement('style'); st.id = 'decCss';
    st.textContent =
      '.dec-bar{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:12px;margin-bottom:6px}.dec-bar label{display:flex;gap:5px;align-items:center;cursor:pointer}' +
      '.dec-b{font-size:11px;padding:1px 9px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}' +
      '.dec-intro{font-size:12.5px;color:var(--ink2);margin:0 0 6px;line-height:1.45}' +
      '.dec-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:var(--ink2);margin:0 0 12px}.dec-leg span{display:flex;align-items:center;gap:5px}.dec-leg i{width:12px;height:12px;border-radius:3px;border:1px solid}' +
      '.dec-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 36px;position:relative;padding-bottom:20px}' +
      '.dec-row:not(:last-child)::before{content:"";position:absolute;left:25%;top:26px;bottom:0;border-left:2px solid #1D9E75;opacity:.55}' +
      '.dec-main{position:relative;z-index:1}.dec-brs{display:flex;flex-direction:column;gap:8px}' +
      '.dec-brs .dec-c{position:relative}.dec-brs .dec-c::before{content:"";position:absolute;left:-36px;top:24px;width:34px;border-top:2px dashed var(--line)}' +
      '.dec-brs .dec-c.end::after{content:"";position:absolute;right:-9px;top:14px;height:20px;border-left:3px solid var(--line)}' +
      '.dec-c{border:1px solid;border-radius:9px;padding:8px 12px;cursor:pointer;background:var(--card);color:var(--ink);font-size:12.5px;line-height:1.4}' +
      '.dec-c:focus-visible{outline:2px solid #1D9E75;outline-offset:2px}' +
      '.dec-c .dd{font-size:11px;color:var(--muted)}.dec-c .dt{font-weight:600;font-size:13.5px}.dec-c .ds{font-size:12px;color:var(--ink2)}.dec-c .dw{font-size:11px;color:var(--muted);margin-top:2px}' +
      '.dec-taken{border-color:#1D9E75;background:linear-gradient(rgba(29,158,117,.16),rgba(29,158,117,.16)),var(--card)}.dec-chose{border-color:#D85A30;background:linear-gradient(rgba(216,90,48,.16),rgba(216,90,48,.16)),var(--card)}' +
      '.dec-closed{border-color:#888780;background:linear-gradient(rgba(136,135,128,.16),rgba(136,135,128,.16)),var(--card)}.dec-open{border:1.5px dashed var(--ink2)}.dec-supp{border-color:#7F77DD;background:linear-gradient(rgba(127,119,221,.18),rgba(127,119,221,.18)),var(--card)}' +
      '.dec-x{display:none;margin-top:7px;padding-top:7px;border-top:1px solid var(--line);font-size:12.5px;cursor:auto}.dec-c.on .dec-x{display:block}' +
      '.dec-x blockquote{margin:6px 0;padding:4px 9px;border-left:3px solid var(--line);font-style:italic;color:var(--ink2)}' +
      '.dec-x .src{font-size:11px;color:var(--muted);margin-top:5px}.dec-x code{font-size:10.5px}.dec-x .gap{font-size:12px;margin-top:5px;padding:4px 7px;border-radius:5px;background:rgba(136,135,128,.15)}' +
      '.dec-foot{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.45;border-top:1px solid var(--line);padding-top:8px}' +
      '.dec-narrow .dec-row{grid-template-columns:1fr;gap:8px}.dec-narrow .dec-row:not(:last-child)::before{left:16px}' +
      '.dec-brd>summary{cursor:pointer;font-size:12px;color:var(--accent);padding:2px 0 2px 30px;list-style:none}.dec-brd>summary::before{content:"▸ "}.dec-brd[open]>summary::before{content:"▾ "}.dec-brd[open]>summary{margin-bottom:6px}' +
      '.dec-narrow .dec-brs{padding-left:30px}.dec-narrow .dec-brs .dec-c::before{left:-14px;width:12px}';
    document.head.append(st); }

  const key = (i, j) => i + (j == null ? '' : '.' + j);
  /* open one step's box from outside (a keyframe's panel-row link, med_timeline.js): the step is named by its date */
  window.DEC_SHOW = date => { const i = D.steps.findIndex(s => s.date === date); if (i < 0) return; const k = key(i);
    if (!V.open.includes(k)) V.open = V.open.concat(k); save();
    if (!sel.includes(ID)) setLabSel([ID], true); else redraw();
    setTimeout(() => { const c = document.querySelector('.dec-c[data-k="' + k + '"]'); if (c) c.scrollIntoView({block: 'center', behavior: 'smooth'}); }, 120); };
  const BRO = new Set();   // steps whose other options are open on a phone (this visit only)
  function card(o, kind, k, isBranch) {
    const on = V.open.includes(k);
    const src = (o.src || []).map(s => '<div>' + esc(s.label) + ': <code>' + esc(s.path) + '</code>' + (s.line ? ' · line ' + s.line : '') + '</div>').join('');
    return '<div class="dec-c dec-' + kind + (isBranch && kind !== 'open' && kind !== 'supp' ? ' end' : '') + (on ? ' on' : '') + '" tabindex="0" role="button" aria-expanded="' + on + '" data-k="' + k + '">' +
      '<div class="dd">' + esc(o.date) + '</div><div class="dt">' + esc(o.t) + '</div><div class="ds">' + esc(o.s) + '</div>' +
      (V.who && o.who ? '<div class="dw">' + esc(o.who) + '</div>' : '') +
      '<div class="dec-x"><div>' + esc(o.sum) + '</div>' + (o.q ? '<blockquote>"' + esc(o.q) + '"</blockquote>' : '') +
      (o.gap ? '<div class="gap">' + esc(D.gap_text || '') + '</div>' : '') +
      '<div class="src">' + (o.who ? 'Who: ' + esc(o.who) + '<br>' : '') + src + '</div></div></div>';
  }

  function draw(id, body) {
    BODY = body;
    const K = D.kinds || {};
    let h = '<div class="dec-intro">' + esc(D.intro || '') + '</div>' +
      '<div class="dec-bar"><label><input type="checkbox" data-o="who"' + (V.who ? ' checked' : '') + '> Show who recommended it</label>' +
      (D.steps.some(s => s.br.some(b => b.k === 'supp')) ? '<label><input type="checkbox" data-o="supp"' + (V.supp ? ' checked' : '') + '> ' + esc(K.supp || 'Supportive care') + '</label>' : '') +
      '<button class="dec-b" data-all>' + (V.open.length ? 'Close all' : 'Open all') + '</button></div>' +
      '<div class="dec-leg">' + ['taken', 'chose', 'closed', 'open'].concat(V.supp ? ['supp'] : []).filter(k => K[k]).map(k => '<span><i class="dec-' + k + '"></i>' + esc(K[k]) + '</span>').join('') + '</div>';
    /* a phone: each step shows the path taken; its other options are one line that opens (the panel was about six screens long) */
    const PH = window.matchMedia('(max-width:760px)').matches;
    D.steps.forEach((r, i) => {
      const brs = r.br.map((b, j) => ({b, j})).filter(x => V.supp || x.b.k !== 'supp');
      h += '<div class="dec-row"><div class="dec-main">' + card(r, r.k === 'open' ? 'open' : 'taken', key(i), false) + '</div>' +
        (PH && brs.length ? '<details class="dec-brd" data-row="' + i + '"' + (BRO.has(i) || brs.some(x => V.open.includes(key(i, x.j))) ? ' open' : '') + '><summary>' + brs.length + ' other option' + (brs.length > 1 ? 's' : '') + ' at this step</summary>' : '') +
        '<div class="dec-brs">' + brs.map(x => card(x.b, x.b.k, key(i, x.j), true)).join('') + '</div>' + (PH && brs.length ? '</details>' : '') + '</div>';
    });
    h += '<div class="dec-foot">' + esc(D.footnote || '') + '</div>';
    body.innerHTML = '<div class="dec-wrap">' + h + '</div>';
    const wrap = body.firstChild;
    wrap.querySelectorAll('.dec-brd').forEach(d => d.addEventListener('toggle', () => { const i = +d.dataset.row; if (d.open) BRO.add(i); else BRO.delete(i); }));
    const fit = () => wrap.classList.toggle('dec-narrow', wrap.clientWidth < 600);
    fit(); if (RO) RO.disconnect(); if (window.ResizeObserver) { RO = new ResizeObserver(fit); RO.observe(wrap); }
    body.querySelectorAll('[data-o]').forEach(cb => cb.onchange = () => { V[cb.dataset.o] = cb.checked; save(); redraw(); });
    body.querySelector('[data-all]').onclick = () => {
      V.open = V.open.length ? [] : Array.from(body.querySelectorAll('.dec-c')).map(c => c.dataset.k); save(); redraw(); list(); };
    body.querySelectorAll('.dec-c').forEach(c => {
      const tog = e => { if (e.target.closest('.dec-x')) return; const k = c.dataset.k;
        V.open = V.open.includes(k) ? V.open.filter(x => x !== k) : V.open.concat(k); save();
        c.classList.toggle('on'); c.setAttribute('aria-expanded', c.classList.contains('on'));
        const b = body.querySelector('[data-all]'); if (b) b.textContent = V.open.length ? 'Close all' : 'Open all'; list(); };
      c.onclick = tog; c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(e); } };
    });
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANEL.title : o.title(id);
  MRD.unit = id => mine(id) ? PANEL.unit : o.unit(id);
  MRD.h0 = id => mine(id) ? PANEL.h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); draw(id, body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); redraw(); };

  /* Library: Treatment decisions -> the panel */
  MRD.section = (el, q) => {
    o.section(el, q);
    const hay = ((D.keywords || '') + ' ' + D.title + ' ' + D.steps.map(s => s.t + ' ' + s.br.map(b => b.t).join(' ')).join(' ')).toLowerCase();
    if (q && !hay.includes(q)) return;
    const nb = D.steps.reduce((n, s) => n + s.br.filter(b => b.k !== 'supp').length, 0);
    const SEC = section(el, 'dec', D.title, D.steps.length + ' steps', false, 'sec', q), s0 = SEC.firstChild;
    panelBtns(SEC, D.title + ' panel', 'grp:dec', [ID], D.title);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(ID); cb.setAttribute('aria-label', 'Show ' + D.title);
    cb.onclick = e => { e.stopPropagation(); setLabSel([ID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = 'Decision tree'; nm.title = D.intro || '';
    const n = document.createElement('span'); n.className = 'n'; n.textContent = nb + ' options';
    d.append(cb, nm, onlyBtn('Show only ' + D.title + ' (deselect the others)', () => onlyLab('id:' + ID, [ID], D.title), soloLab && soloLab.key === 'id:' + ID), n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([ID], cb.checked); };
    SEC.append(d);
    /* one sub-section per year: each step on the path, then its options (indented); click = open that box in the panel */
    const yr = x => (String(x.date).match(/(\d{4})\s*$/) || [, '?'])[1];
    const focus = (k, supp) => {
      if (supp && !V.supp) V.supp = true;
      if (!V.open.includes(k)) V.open = V.open.concat(k); save();
      if (!sel.includes(ID)) setLabSel([ID], true); else redraw();
      setTimeout(() => { const c = document.querySelector('.dec-c[data-k="' + k + '"]'); if (c) c.scrollIntoView({block: 'center', behavior: 'smooth'}); }, 120); };
    const KS = {taken: '', chose: ' ✕', closed: ' –', open: ' …', supp: ' ✕'};
    const years = [...new Set(D.steps.map(yr))];
    years.forEach(Y => {
      const steps = D.steps.map((r, i) => ({r, i})).filter(x => yr(x.r) === Y);
      const n = steps.reduce((m, x) => m + 1 + x.r.br.length, 0);
      /* tick = that box is open in the panel (its summary, quote, who and sources showing); All / None / Only per year */
      const yk = steps.flatMap(({r, i}) => [key(i)].concat(r.br.map((b, j) => key(i, j)))), shownD = () => sel.includes(ID);
      const kOpen = shownD() ? yk.filter(k => V.open.includes(k)).length : 0;
      const setOpen = (ks, on) => { V.open = on ? V.open.concat(ks.filter(k => !V.open.includes(k))) : V.open.filter(k => !ks.includes(k)); save();
        if (!shownD()) setLabSel([ID], true); else { redraw(); list(); } };
      const S = section(SEC, 'dec:' + Y, Y, (kOpen ? kOpen + '/' : '') + n + ' items', false, 'grp', q);
      steps.forEach(({r, i}) => {
        const add = (o, k, kind, sub) => { const e = document.createElement('div'); e.className = 't';
          e.title = (o.date ? o.date + ': ' : '') + o.t + (o.s ? '\n' + o.s : '') + '\nTick: open this box in the panel (tick several to read them together)\nClick the name: open it and scroll to it';
          const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = shownD() && V.open.includes(k); cb.setAttribute('aria-label', 'Open ' + o.t);
          cb.onclick = ev => { ev.stopPropagation(); if (cb.checked && kind === 'supp' && !V.supp) V.supp = true; setOpen([k], cb.checked); };
          const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = (sub ? '↳ ' : '') + o.t + (KS[kind] || '');
          if (sub) nm.style.paddingLeft = '12px';
          const c = document.createElement('span'); c.className = 'n'; c.textContent = String(o.date).replace(/\/\d{4}$/, '');
          const ok = 'item:dec:' + k, only = onlyBtn('Show only the ' + D.title + ' panel, with just this box open', () => {
            if (!(soloLab && soloLab.key === ok)) { if (kind === 'supp') V.supp = true; V.open = [k]; save(); } onlyLab(ok, [ID], D.title + ' · ' + o.t); }, soloLab && soloLab.key === ok);
          e.append(cb, nm, only, c); e.onclick = () => focus(k, kind === 'supp'); S.append(e); };
        add(r, key(i), r.k === 'open' ? 'open' : 'taken', false);
        r.br.forEach((b, j) => add(b, key(i, j), b.k, true));
      });
      const ys = S.firstChild, put = b => ys.insertBefore(b, ys.lastChild), gkey = 'grp:dec:' + Y;
      const ySupp = steps.some(({r}) => r.br.some(b => b.k === 'supp'));
      put(miniBtn('All', 'Open every ' + Y + ' box in the panel' + (ySupp ? ' (shows the supportive-care boxes too)' : ''), () => { if (ySupp) V.supp = true; setOpen(yk, true); }));
      put(miniBtn('None', 'Close every ' + Y + ' box in the panel', () => setOpen(yk, false)));
      put(groupOnlyBtn(D.title + ' panel', gkey, [ID], soloLab && soloLab.key === gkey, false, () => {
        if (!(soloLab && soloLab.key === gkey)) { V.open = yk.slice(); save(); }
        onlyLab(gkey, [ID], D.title + ' · ' + Y); }));
      ys.lastChild.previousSibling.title = soloLab && soloLab.key === gkey ? 'Turn off "only" and bring back the earlier selection' : 'Show only the ' + D.title + ' panel, with just the ' + Y + ' boxes open';
    });
  };

  const saved = store.get('selected', []);
  if (saved.includes(ID) && !sel.includes(ID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
