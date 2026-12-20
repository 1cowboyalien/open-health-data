/* Protein music (its own Library section): mutations played as sound, DNA -> RNA -> protein -> notes.
   Built in only if local/protein_music/protein_music.json exists (PMUSIC_DATA, made outside this repo):
     {section, title, sample?, summary?, intro: [paragraphs], map: {aminoAcidLetter: midiNote}, aa: {letter: name},
      note_s, gap_s, tracked_label?, tracked_note?, source?,
      rows: [{gene, transcript, effect, pct, tracked, tracked_as?, flag?, dna, rna, change, pos, len,
              normal, tumor, mark, nn: [midi|null], nt: [midi|null]}]}
   Every word about the person, the genes and the results comes from the data; this file holds none.
   Sound is made in the page with Web Audio from the note numbers (no audio files). The audio starts on a click,
   as browsers require. Not a time panel: it does not use the time axis. The panel's element is kept between
   redraws so a viewer redraw does not stop what is playing. Timers, not requestAnimationFrame, drive the
   highlight, so it also follows in a hidden tab. */
(() => {
  const SID = 'pmus:all', mine = id => id === SID, P = PMUSIC_DATA, NAME = P.section || 'Protein music';
  const ROWS = (P.rows || []).map((r, i) => Object.assign({k: i}, r));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const V = Object.assign({sort: 'pct', dir: -1, only: 'all'}, store.get('pmus.view', {}));
  const save = () => store.set('pmus.view', V);
  const NOTE_S = P.note_s || 0.22, GAP_S = P.gap_s || 0.8, STOP_S = 0.6, BETWEEN_S = 1.0;
  const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = m => m == null ? 'rest' : NN[m % 12] + (Math.floor(m / 12) - 1);
  const hasMusic = r => r.nn && r.nn.length > 0;
  let ROOT = null, _body = null;
  const BODY = () => (_body && _body.isConnected ? _body : null);

  if (!document.getElementById('pmCss')) { const st = document.createElement('style'); st.id = 'pmCss';
    st.textContent =
      '.pm-wrap{max-width:1200px;font-size:12.5px;color:var(--ink)}' +
      '.pm-bar{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:2px 0 8px;font-size:11.5px}' +
      '.pm-b{font-size:11.5px;padding:2px 10px;border-radius:12px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}' +
      '.pm-b.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}.pm-b.big{font-weight:600;padding:3px 14px}' +
      '.pm-sep{width:1px;height:16px;background:var(--line);margin:0 4px}.pm-muted{color:var(--muted)}' +
      '.pm-intro{font-size:12.5px;line-height:1.5;color:var(--ink2);max-width:86ch;margin:0 0 6px}' +
      '.pm-intro details summary{cursor:pointer;color:var(--muted);font-size:11.5px}.pm-intro p{margin:4px 0}' +
      '.pm-now{border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:4px 0 10px;background:var(--card);min-height:54px}' +
      '.pm-now .pm-nh{font-size:11.5px;color:var(--muted);margin-bottom:4px}.pm-now .pm-nh b{color:var(--ink);font-size:12.5px}' +
      '.pm-seq{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;letter-spacing:0;white-space:nowrap;line-height:1.55}' +
      '.pm-seq span{display:inline-block;width:1.05em;text-align:center;border-radius:3px}' +
      '.pm-seq .chg{background:rgba(255,140,0,.28);color:var(--ink);font-weight:700}' +
      '.pm-seq .gone{color:var(--muted);opacity:.45}.pm-seq .cur{background:var(--ink);color:var(--bg)}' +
      '.pm-seq .lab{width:auto;padding-right:6px;color:var(--muted);font-family:inherit;font-size:10.5px;min-width:4.3em;text-align:left}' +
      '.pm-big .pm-seq{font-size:17px}' +
      '.pm-tw{overflow:auto;max-height:62vh;border:1px solid var(--line);border-radius:8px}' +
      '.pm-t{border-collapse:collapse;width:100%;font-size:12px}.pm-t th{position:sticky;top:0;background:var(--card);z-index:1;text-align:left;font-weight:600;font-size:11px;color:var(--muted);padding:5px 6px;border-bottom:1px solid var(--line);white-space:nowrap;cursor:pointer}' +
      '.pm-t th.nos{cursor:default}.pm-t td{padding:4px 6px;border-bottom:1px solid var(--line);vertical-align:middle;white-space:nowrap}' +
      '.pm-t tr.play td{background:rgba(255,140,0,.10)}.pm-t td.g b{font-size:12.5px}.pm-t .cod{font-family:ui-monospace,Menlo,monospace;font-size:11.5px}' +
      '.pm-chip{display:inline-block;font-size:10px;border-radius:8px;padding:0 6px;margin-left:4px;border:1px solid var(--line);color:var(--ink2);vertical-align:1px}' +
      '.pm-chip.trk{border-color:#3a7bd5;color:#3a7bd5}.pm-chip.flg{border-color:#d9822b;color:#d9822b;cursor:help}' +
      '.pm-play{width:28px;height:24px;border-radius:12px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer;font-size:11px}' +
      '.pm-play.on{background:var(--ink);color:var(--bg)}.pm-play:disabled{opacity:.35;cursor:default}' +
      '.pm-eff{font-size:11px;color:var(--ink2)}.pm-pct{display:inline-block;height:6px;border-radius:3px;background:#3a7bd5;opacity:.55;margin-left:5px;vertical-align:1px}' +
      '.pm-foot{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.4;max-width:100ch}' +
      '.pm-now{overflow-x:auto}@media (max-width:760px){.pm-seq{font-size:11.5px}.pm-big .pm-seq{font-size:11.5px}.pm-big .pm-seq span{width:.92em}.pm-seq .lab{min-width:3.6em}.pm-t{font-size:11.5px}.pm-hide-n{display:none}}';
    document.head.append(st); }

  /* ---------- sound ---------- */
  let AC = null, WAVE = null, LIVE = [], RUN = null;   // RUN = {rows:[...], idx, phases, t0, timer}
  function ctx() {
    if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C();
      WAVE = AC.createPeriodicWave(new Float32Array([0, 0, 0]), new Float32Array([0, 1, 0.3])); }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(at, midi, loud) {
    const f = 440 * Math.pow(2, (midi - 69) / 12), o = AC.createOscillator(), g = AC.createGain();
    o.setPeriodicWave(WAVE); o.frequency.value = f;
    const a = loud ? 0.42 : 0.2;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(a, at + 0.008);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, a * 0.05), at + NOTE_S);
    o.connect(g); g.connect(AC.destination); o.start(at); o.stop(at + NOTE_S + 0.02); LIVE.push(o);
  }
  /* the plan for one row: when each letter sounds. Returns {steps:[{t, ph:'n'|'t', i}], end} in seconds from 0 */
  function plan(r) {
    const steps = []; let t = 0;
    [['n', r.normal, r.nn], ['t', r.tumor, r.nt]].forEach(([ph, seq, notes], pi) => {
      if (pi) t += GAP_S;
      for (let i = 0; i < seq.length; i++) {
        const m = notes[i];
        steps.push({t, ph, i, m: m == null ? null : m});
        if (m == null) { t += STOP_S; break; }
        t += NOTE_S;
      }
    });
    return {steps, end: t};
  }
  function stopAll() {
    LIVE.forEach(o => { try { o.stop(); } catch (e) {} }); LIVE = [];
    if (RUN && RUN.timer) clearInterval(RUN.timer);
    RUN = null; paint(); mark();
  }
  function start(rows) {
    stopAll(); if (!rows.length || !ctx()) return;
    RUN = {rows, idx: 0}; next();
  }
  function next() {
    if (!RUN) return;
    const r = RUN.rows[RUN.idx]; if (!r) { stopAll(); return; }
    const p = plan(r), t0 = AC.currentTime + 0.08;
    p.steps.forEach(s => { if (s.m != null) tone(t0 + s.t, s.m, s.i === r.mark); });
    Object.assign(RUN, {r, p, t0, cur: null});
    if (RUN.timer) clearInterval(RUN.timer);
    RUN.timer = setInterval(tick, 40);
    mark(); paint(); follow();
  }
  function tick() {
    if (!RUN) return;
    const el = AC.currentTime - RUN.t0, st = RUN.p.steps;
    let cur = null; for (const s of st) { if (s.t <= el) cur = s; else break; }
    if (cur && el > cur.t + (cur.m == null ? STOP_S : NOTE_S)) cur = Object.assign({}, cur, {done: true});
    RUN.cur = cur; paint(); hooks.forEach(fn => { try { fn(RUN, el); } catch (e) {} });
    if (el > RUN.p.end + (RUN.rows.length > 1 ? BETWEEN_S : 0.15)) {
      LIVE = LIVE.filter(o => false); RUN.idx++;
      if (RUN.idx < RUN.rows.length) next(); else stopAll();
    }
  }
  const hooks = [];   // extra drawings that follow playback (visuals)

  /* ---------- the table ---------- */
  const EFF_ORDER = ['stop gained', 'frameshift', 'in-frame deletion', 'missense', 'silent', 'splice site'];
  function shown() {
    let a = ROWS.slice();
    if (V.only === 'tracked') a = a.filter(r => r.tracked);
    else if (V.only === 'flag') a = a.filter(r => r.flag);
    else if (V.only === 'changed') a = a.filter(r => hasMusic(r) && r.effect !== 'silent');
    const key = {pct: r => r.pct == null ? -1 : r.pct, gene: r => r.gene.toLowerCase(), eff: r => EFF_ORDER.indexOf(r.effect), len: r => r.len || 0}[V.sort] || (r => r.k);
    a.sort((x, y) => { const p = key(x), q = key(y); return (p < q ? -1 : p > q ? 1 : 0) * V.dir; });
    return a;
  }
  function seqHtml(r, ph, cur) {
    const s = ph === 'n' ? r.normal : r.tumor, o = r.normal, notes = ph === 'n' ? r.nn : r.nt; let h = '', ended = false;
    for (let i = 0; i < s.length; i++) {
      const a = s[i], chg = ph === 't' && (i >= o.length || a !== o[i]) || (ph === 't' && r.effect === 'silent' && i === r.mark);
      const cls = [chg ? 'chg' : '', cur === i ? 'cur' : ''].filter(Boolean).join(' ');
      const nm = (P.aa && P.aa[a]) || a;
      h += '<span' + (cls ? ' class="' + cls + '"' : '') + ' title="' + esc(nm + ' · ' + noteName(notes[i])) + '">' + esc(a) + '</span>';
      if (a === '*') { ended = true; break; }
    }
    if (ended && ph === 't') for (let i = s.length; i < o.length; i++) h += '<span class="gone" title="no protein after the stop">·</span>';
    return h;
  }
  function chips(r) {
    let h = '';
    if (r.tracked) h += '<span class="pm-chip trk" title="' + esc((P.tracked_note || '') + (r.tracked_as ? ' (listed as ' + r.tracked_as + ')' : '')) + '">' + esc(P.tracked_label || 'tracked') + (r.tracked_as ? ' · ' + esc(r.tracked_as) : '') + '</span>';
    if (r.flag) h += '<span class="pm-chip flg" title="' + esc(r.flag) + '">⚑ flagged</span>';
    return h;
  }
  function build() {
    const root = document.createElement('div'); root.className = 'pm-wrap';
    const intro = P.intro || [];
    root.innerHTML =
      '<div class="pm-intro pm-x-intro">' + (P.summary ? '<p><b>' + esc(P.summary) + '</b></p>' : '') +
        (intro.length ? '<p>' + esc(intro[0]) + '</p>' : '') +
        (intro.length > 1 ? '<details><summary>How the notes are chosen, and what each kind of change sounds like</summary>' + intro.slice(1).map(p => '<p>' + esc(p) + '</p>').join('') + '</details>' : '') +
      '</div>' +
      '<div class="pm-bar"><button class="pm-b big" data-act="all">▶ Play all</button><button class="pm-b" data-act="stop">■ Stop</button><span class="pm-sep"></span>' +
        '<span class="pm-muted">Show</span>' +
        [['all', 'All'], ['changed', 'Protein changed'], ['tracked', P.tracked_label || 'Tracked'], ['flag', '⚑ Flagged']].map(([k, l]) =>
          '<button class="pm-b" data-only="' + k + '">' + esc(l) + '</button>').join('') + '</div>' +
      '<div class="pm-now nfKeep" aria-live="polite"></div>' +
      '<div class="pm-tw"><table class="pm-t"><thead><tr>' +
        '<th class="nos"></th><th data-s="gene">Gene</th><th data-s="pct" title="Share of the tumor sample reads that carry the change">Tumor reads</th>' +
        '<th data-s="eff">Change</th><th class="nos">DNA codon</th><th class="nos">mRNA codon</th><th class="nos">Amino acid</th><th data-s="len" class="pm-hide-n">Protein</th>' +
        '<th class="nos">Normal / tumor, 25 amino acids around the change</th></tr></thead><tbody></tbody></table></div>' +
      '<div class="pm-foot pm-x-foot">' + esc(P.source || '') + '</div>';
    root.querySelector('[data-act=all]').onclick = () => start(shown().filter(hasMusic));
    root.querySelector('[data-act=stop]').onclick = stopAll;
    root.querySelectorAll('[data-only]').forEach(b => b.onclick = () => { V.only = b.dataset.only; save(); table(); });
    root.querySelectorAll('th[data-s]').forEach(th => th.onclick = () => {
      const s = th.dataset.s; if (V.sort === s) V.dir = -V.dir; else { V.sort = s; V.dir = s === 'gene' || s === 'eff' ? 1 : -1; } save(); table(); });
    ROOT = root; table(); paint();
    return root;
  }
  function table() {
    if (!ROOT) return;
    ROOT.querySelectorAll('[data-only]').forEach(b => b.classList.toggle('on', b.dataset.only === V.only));
    ROOT.querySelectorAll('th[data-s]').forEach(th => { const t = th.textContent.replace(/ [▲▼]$/, ''); th.textContent = t + (V.sort === th.dataset.s ? (V.dir > 0 ? ' ▲' : ' ▼') : ''); });
    const tb = ROOT.querySelector('tbody'), maxp = Math.max(1, ...ROWS.map(r => r.pct || 0));
    tb.innerHTML = shown().map(r => {
      const m = hasMusic(r);
      return '<tr data-k="' + r.k + '">' +
        '<td><button class="pm-play" data-k="' + r.k + '" ' + (m ? 'title="Play normal, then tumor"' : 'disabled title="No music: the protein letters do not change"') + ' aria-label="Play ' + esc(r.gene) + '">▶</button></td>' +
        '<td class="g"><b>' + esc(r.gene) + '</b>' + chips(r) + '</td>' +
        '<td>' + (r.pct == null ? '' : r.pct.toFixed(1) + '%<span class="pm-pct" style="width:' + Math.round(40 * r.pct / maxp) + 'px"></span>') + '</td>' +
        '<td class="pm-eff">' + esc(r.effect) + '</td>' +
        '<td class="cod">' + esc(r.dna || '') + '</td><td class="cod">' + esc(r.rna || '') + '</td>' +
        '<td>' + esc((r.change || '—').replace(/ \(.*\)$/, '')) + (/\(/.test(r.change || '') ? '<div class="pm-muted" style="font-size:10.5px">' + esc(r.change.replace(/^.*\((.*)\)$/, '$1')) + '</div>' : '') + '</td>' +
        '<td class="pm-hide-n">' + (r.len ? r.len + ' aa' : '') + '</td>' +
        '<td>' + (m ? '<div class="pm-seq"><span class="lab">normal</span>' + seqHtml(r, 'n') + '</div><div class="pm-seq"><span class="lab">tumor</span>' + seqHtml(r, 't') + '</div>'
                    : '<span class="pm-muted">splice site: between exons, no codon changed</span>') + '</td></tr>';
    }).join('');
    tb.querySelectorAll('.pm-play').forEach(b => b.onclick = e => {
      e.stopPropagation(); const r = ROWS[+b.dataset.k];
      if (RUN && RUN.rows.length === 1 && RUN.r === r) { stopAll(); return; }
      start([r]); });
    mark();
  }
  function mark() {
    if (!ROOT) return;
    const k = RUN && RUN.r ? RUN.r.k : -1;
    ROOT.querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('play', +tr.dataset.k === k));
    ROOT.querySelectorAll('.pm-play').forEach(b => { const on = +b.dataset.k === k; b.classList.toggle('on', on); b.textContent = on ? '■' : '▶'; });
    const all = ROOT.querySelector('[data-act=all]'); if (all) all.classList.toggle('on', !!(RUN && RUN.rows.length > 1));
  }
  function follow() {
    if (!ROOT || !RUN || RUN.rows.length < 2) return;
    const tr = ROOT.querySelector('tbody tr[data-k="' + RUN.r.k + '"]'), tw = ROOT.querySelector('.pm-tw');
    if (tr && tw) { const top = tr.offsetTop - tw.clientHeight / 2; tw.scrollTo({top: Math.max(0, top), behavior: 'smooth'}); }
  }
  function paint() {
    if (!ROOT) return;
    const box = ROOT.querySelector('.pm-now'); if (!box) return;
    if (!RUN || !RUN.r) {
      box.innerHTML = '<div class="pm-nh">Press ▶ on a row, or <b>Play all</b>. Each piece plays the normal protein, a short pause, then the tumor version; the changed note is louder.</div>';
      box.classList.remove('pm-big'); return; }
    const r = RUN.r, c = RUN.cur, ph = c ? c.ph : 'n', i = c && !c.done ? c.i : -1;
    const a = c ? (ph === 'n' ? r.normal : r.tumor)[c.i] : '', nm = a ? ((P.aa && P.aa[a]) || a) : '';
    const key = r.k + ph + i;
    if (box._key === key) return; box._key = key;
    box.classList.add('pm-big');
    box.innerHTML = '<div class="pm-nh">' + (RUN.rows.length > 1 ? (RUN.idx + 1) + ' of ' + RUN.rows.length + ' · ' : '') + 'Now playing <b>' + esc(r.gene) + '</b> ' + esc((r.change || '').replace(/ \(.*\)$/, '')) +
      ' · <b>' + (ph === 'n' ? 'normal' : 'tumor') + '</b>' + (i >= 0 ? ' · ' + esc(nm) + ' → ' + noteName((ph === 'n' ? r.nn : r.nt)[i]) : '') + '</div>' +
      '<div class="pm-seq"><span class="lab">normal</span>' + seqHtml(r, 'n', ph === 'n' ? i : -1) + '</div>' +
      '<div class="pm-seq"><span class="lab">tumor</span>' + seqHtml(r, 't', ph === 't' ? i : -1) + '</div>';
  }

  function draw(body) {
    _body = body;
    if (!ROWS.length) { body.innerHTML = '<div class="pm-foot">Nothing has been added yet.</div>'; return; }
    if (ROOT && ROOT.parentNode === body) return;
    if (!ROOT) build();
    body.innerHTML = ''; body.append(ROOT);
  }

  /* ---------- plug into the viewer's hooks ---------- */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const nMusic = ROWS.filter(hasMusic).length;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? (P.title || NAME) : o.title(id);
  MRD.unit = id => mine(id) ? (P.sample ? P.sample + ' · ' : '') + ROWS.length + ' mutations · ' + nMusic + ' with music' : o.unit(id);
  MRD.h0 = id => mine(id) ? 760 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); draw(body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); if (BODY()) draw(BODY()); };
  MRD.section = (el, q) => {
    o.section(el, q);
    const words = 'protein music sound notes song dna rna amino acid codon mutation mutations ' + NAME.toLowerCase() + ' ' + ROWS.map(r => r.gene.toLowerCase()).join(' ');
    if (q && !words.includes(q)) return;
    const SEC = section(el, 'pmus', NAME, ROWS.length + ' mutations', false, 'sec', q);
    if (typeof panelBtns === 'function') panelBtns(SEC, 'protein music panel', 'grp:pmus', [SID], NAME);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(SID); cb.setAttribute('aria-label', 'Show ' + NAME);
    cb.onclick = e => { e.stopPropagation(); setLabSel([SID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = NAME; nm.title = 'Each mutation played as notes: normal protein, then tumor';
    const cnt = document.createElement('span'); cnt.className = 'n'; cnt.textContent = nMusic + ' ♪';
    const only = onlyBtn('Show only ' + NAME + ' (deselect the others)', () => onlyLab('id:' + SID, [SID], NAME), soloLab && soloLab.key === 'id:' + SID);
    d.append(cb, nm, only, cnt); d.onclick = () => { cb.checked = !cb.checked; setLabSel([SID], cb.checked); }; SEC.append(d);
  };
  window.ProteinMusic = {plan, start, stop: stopAll, rows: () => ROWS, run: () => RUN, hooks};
  const saved = store.get('selected', []);
  if (saved.includes(SID) && !sel.includes(SID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
