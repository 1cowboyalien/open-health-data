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
      '.pm-vis{margin:0 0 10px}.pm-cv{display:block;width:100%;height:260px;border-radius:10px;background:#04060d}.pm-vnote{font-size:11px;color:var(--muted);margin-top:4px;line-height:1.4;max-width:110ch}' +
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
    RUN = null; paint(); mark(); if (typeof visDraw === 'function') visDraw();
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
    Object.assign(RUN, {r, p, t0, cur: null}); VIS.last = r;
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

  /* ---------- visuals that follow the sound (one canvas; Letters, Voices, Chain, Cloud, or all four) ----------
     Inspired by a short film about turning proteins into music: letters typed out as they play, four coloured voice
     lines, a glowing thread for the chain, and a cloud of points. Here the four voices are the four note ranges of the
     map (each a group of five amino acids, from oily to charged); the thread is a drawing, not a real fold. */
  const VIS = {view: V.vis || 'voices', hov: null, last: null, cloud: null};
  const GCOL = ['#ff5a4e', '#ffa23a', '#3fd0a0', '#4c9dff'];
  const GNAME = ['oily, avoid water', 'small, mild', 'in between', 'charged, love water'];
  const gOf = m => Math.max(0, Math.min(3, Math.floor((m - 48) / 12)));
  const GROUPS = [[], [], [], []];
  Object.keys(P.map || {}).sort((a, b) => P.map[a] - P.map[b]).forEach(a => GROUPS[gOf(P.map[a])].push(a));
  const VNOTE = {
    letters: 'The amino-acid letters typed out as they play, in groups of four. The lit letter is the note sounding now; orange letters differ from the normal protein.',
    voices: 'Four voices: the note map has four ranges of five amino acids each, from oily (low, red) to charged (high, blue). Each dot is a note; each voice joins its own notes. The dashed line is the pause between normal and tumor.',
    chain: 'The 25 amino acids as a glowing thread. Each one bends the thread by its note, so a changed letter bends the rest of the thread differently. A drawing, not the real 3-D shape of the protein.',
    cloud: 'Every playable mutation as two points: blue = normal piece, red = tumor piece. Across: the average note (lower = oilier). Up: how far the tune jumps from note to note. Where they overlap (purple) the tune barely changes; truncated proteins move far. Click a point to play it.',
    all: ''};
  VNOTE.all = 'All four views at once. ' + VNOTE.voices.split('.')[0] + '.';
  function vstate() {
    if (RUN && RUN.r && RUN.p) {
      const el = AC.currentTime - RUN.t0; let cur = null;
      for (const s of RUN.p.steps) { if (s.t <= el) cur = s; else break; }
      return {r: RUN.r, el, steps: RUN.p.steps, end: RUN.p.end, cur, live: true};
    }
    const r = VIS.last || shown().find(hasMusic) || ROWS.find(hasMusic); if (!r) return null;
    const p = plan(r); return {r, el: null, steps: p.steps, end: p.end, cur: null, live: false};
  }
  function canvas() {
    const c = ROOT && ROOT.querySelector('.pm-cv'); if (!c || !c.isConnected) return null;
    const narrow = c.parentNode.clientWidth < 620, all = VIS.view === 'all';
    const hh = all ? (narrow ? 4 * 190 : 2 * 220 + 8) : (narrow ? 210 : 260);
    if (c.style.height !== hh + 'px') c.style.height = hh + 'px';
    const w = c.clientWidth, h = hh, d = window.devicePixelRatio || 1;
    if (!w) return null;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); return {c, x, w, h, narrow};
  }
  function rects(g) {
    if (VIS.view !== 'all') return [[VIS.view, {x: 0, y: 0, w: g.w, h: g.h}]];
    const k = ['letters', 'voices', 'chain', 'cloud'];
    if (g.narrow) return k.map((v, i) => [v, {x: 0, y: i * g.h / 4, w: g.w, h: g.h / 4 - 4}]);
    const W = (g.w - 8) / 2, H = (g.h - 8) / 2;
    return k.map((v, i) => [v, {x: (i % 2) * (W + 8), y: Math.floor(i / 2) * (H + 8), w: W, h: H}]);
  }
  function visDraw() {
    const g = canvas(); if (!g) return; const s = vstate(), x = g.x;
    x.clearRect(0, 0, g.w, g.h);
    VIS.rects = rects(g);
    VIS.rects.forEach(([v, R]) => {
      x.save(); x.beginPath(); x.rect(R.x, R.y, R.w, R.h); x.clip();
      const bg = x.createRadialGradient(R.x + R.w / 2, R.y + R.h / 2, 10, R.x + R.w / 2, R.y + R.h / 2, Math.max(R.w, R.h) * 0.7);
      bg.addColorStop(0, '#0d1630'); bg.addColorStop(1, '#04060d'); x.fillStyle = bg; x.fillRect(R.x, R.y, R.w, R.h);
      stars(x, R);
      if (s) { try { ({letters: vLetters, voices: vVoices, chain: vChain, cloud: vCloud})[v](x, R, s); } catch (e) { console.error(e); } }
      if (VIS.view === 'all') { x.fillStyle = 'rgba(255,255,255,.45)'; x.font = '10px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText(v, R.x + R.w - 8, R.y + 14); }
      x.restore(); });
    const n = ROOT.querySelector('.pm-vnote'); if (n && n._v !== VIS.view) { n._v = VIS.view; n.textContent = VNOTE[VIS.view] || ''; }
  }
  function stars(x, R) {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.fillStyle = 'rgba(200,215,255,.35)';
    for (let i = 0, n = Math.round(R.w * R.h / 2600); i < n; i++) { const a = rnd() * R.w, b = rnd() * R.h, z = rnd() < 0.1 ? 1.3 : 0.7; x.fillRect(R.x + a, R.y + b, z, z); }
  }
  function glow(x, col, blur) { x.shadowColor = col; x.shadowBlur = blur; }
  function title(x, R, s, sub) {
    x.shadowBlur = 0; x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '600 12px system-ui,sans-serif';
    x.fillText(s.r.gene + '  ' + (s.r.change || '').replace(/ \(.*\)$/, ''), R.x + 10, R.y + 16);
    if (sub) { x.fillStyle = 'rgba(255,255,255,.5)'; x.font = '10.5px system-ui,sans-serif'; x.fillText(sub, R.x + 10, R.y + 30); }
  }
  const phaseWord = s => !s.live ? 'press ▶ to play' : !s.cur ? '' : s.cur.ph === 'n' ? 'normal' : 'tumor';
  function shownCount(s, ph, n) {
    if (!s.live) return n; if (!s.cur) return 0;
    if (ph === 'n') return s.cur.ph === 'n' ? s.cur.i + 1 : n;
    return s.cur.ph === 't' ? s.cur.i + 1 : 0;
  }
  function vLetters(x, R, s) {
    const r = s.r; title(x, R, s, phaseWord(s));
    const longest = Math.max(r.normal.length, r.tumor.length), cells = longest + Math.floor((longest - 1) / 4);
    const lab = R.w < 420 ? 40 : 64, cw = Math.min(26, (R.w - lab - 18) / cells), fs = Math.max(9, cw * 1.12);
    [['n', r.normal, 'NORMAL', 0.45], ['t', r.tumor, 'TUMOR', 0.72]].forEach(([ph, seq, L, fy]) => {
      const y = R.y + R.h * fy, k = shownCount(s, ph, seq.length);
      x.shadowBlur = 0; x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.4)'; x.font = '600 ' + Math.max(8, Math.min(10, fs * 0.6)) + 'px system-ui,sans-serif'; x.fillText(L, R.x + 10, y);
      x.font = '700 ' + fs + 'px ui-monospace,SFMono-Regular,Menlo,monospace'; x.textAlign = 'center';
      let stopped = false;
      for (let i = 0; i < seq.length; i++) {
        const cx = R.x + lab + 8 + (i + Math.floor(i / 4) + 0.5) * cw, a = seq[i];
        if (i >= k) { x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.07)'; x.fillText(a === '*' ? '■' : a, cx, y); if (a === '*') break; continue; }
        const chg = ph === 't' && (i >= r.normal.length || a !== r.normal[i] || (r.effect === 'silent' && i === r.mark));
        const now = s.live && s.cur && s.cur.ph === ph && s.cur.i === i && !(s.el > s.cur.t + NOTE_S);
        if (a === '*') { glow(x, '#ff4d4d', 10); x.fillStyle = '#ff6b6b'; x.fillText('■', cx, y); stopped = true; break; }
        if (now) { glow(x, '#fff', 18); x.fillStyle = '#fff'; x.fillText(a, cx, y); glow(x, '#fff', 0); }
        else if (chg) { glow(x, '#ff8c1a', 12); x.fillStyle = '#ffa040'; x.fillText(a, cx, y); }
        else { glow(x, 'rgba(255,210,140,.5)', 4); x.fillStyle = '#f1d6a0'; x.fillText(a, cx, y); }
      }
      if (stopped && k > 0 && (ph === 't')) { x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.18)';
        for (let i = seq.length; i < r.normal.length; i++) x.fillText('·', R.x + lab + 8 + (i + Math.floor(i / 4) + 0.5) * cw, y); }
    });
    if (s.live && s.cur && !s.cur.done) { const seq = s.cur.ph === 'n' ? r.normal : r.tumor, a = seq[s.cur.i];
      x.shadowBlur = 0; x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '11px system-ui,sans-serif';
      x.fillText(a === '*' ? 'stop: the protein ends here' : ((P.aa && P.aa[a]) || a) + '  →  ' + noteName(s.cur.m), R.x + R.w / 2, R.y + R.h - 10); }
  }
  function vVoices(x, R, s) {
    const r = s.r; title(x, R, s, phaseWord(s));
    const top = R.y + 36, bot = R.y + R.h - 12, laneH = (bot - top) / 4;
    const yOf = m => { const k = gOf(m), idx = GROUPS[k].indexOf(Object.keys(P.map).find(a => P.map[a] === m)); return bot - (k + 0.5) * laneH - (idx - 2) * laneH * 0.17; };
    const pps = s.live ? Math.max(60, Math.min(130, R.w / 7)) : (R.w - 30) / Math.max(1, s.end);
    const cx = s.live ? R.x + R.w * 0.5 : R.x + 18, el = s.live ? s.el : 0;
    const xOf = t => cx + (t - el) * pps + NOTE_S * pps / 2;
    for (let k = 0; k < 4; k++) {   // lanes
      const y = bot - (k + 0.5) * laneH; x.shadowBlur = 0; x.strokeStyle = GCOL[k] + '22'; x.lineWidth = laneH * 0.9; x.beginPath(); x.moveTo(R.x, y); x.lineTo(R.x + R.w, y); x.stroke();
      x.fillStyle = GCOL[k] + 'aa'; x.font = '10px system-ui,sans-serif'; x.textAlign = 'right';
      if (R.w > 300) x.fillText(GROUPS[k].join(' ') + (R.w > 520 ? '  ·  ' + GNAME[k] : ''), R.x + R.w - 8, y + 3);
    }
    const tStart = s.steps.find(z => z.ph === 't');
    if (tStart) { const xd = xOf(tStart.t - GAP_S / 2) - NOTE_S * pps / 2; x.setLineDash([4, 4]); x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(xd, top - 4); x.lineTo(xd, bot); x.stroke(); x.setLineDash([]);
      x.fillStyle = 'rgba(255,255,255,.45)'; x.font = '10px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText('normal', xd - 5, top + 6); x.textAlign = 'left'; x.fillText('tumor', xd + 5, top + 6); }
    const played = z => !s.live || z.t <= s.el;
    ['n', 't'].forEach(ph => {   // the tune itself (thin), then one line per voice, per phase
      const st = s.steps.filter(z => z.ph === ph && z.m != null);
      x.shadowBlur = 0; x.lineWidth = 1;
      for (let j = 1; j < st.length; j++) { const a = st[j - 1], b = st[j]; x.strokeStyle = played(b) ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.09)';
        x.beginPath(); x.moveTo(xOf(a.t), yOf(a.m)); x.lineTo(xOf(b.t), yOf(b.m)); x.stroke(); }
      for (let k = 0; k < 4; k++) {
        const pts = st.filter(z => gOf(z.m) === k); if (pts.length < 2) continue;
        x.lineWidth = 1.6; x.strokeStyle = GCOL[k]; glow(x, GCOL[k], 8);
        for (let j = 1; j < pts.length; j++) { const a = pts[j - 1], b = pts[j]; x.globalAlpha = played(b) ? 0.8 : 0.22;
          const x0 = xOf(a.t), x1 = xOf(b.t), y0 = yOf(a.m), y1 = yOf(b.m);
          x.beginPath(); x.moveTo(x0, y0); x.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1); x.stroke(); }
        x.globalAlpha = 1; }
    });
    s.steps.forEach(z => {
      const X = xOf(z.t); if (X < R.x - 10 || X > R.x + R.w + 10) return;
      if (z.m == null) { x.shadowBlur = 0; x.fillStyle = played(z) ? '#ff6b6b' : 'rgba(255,107,107,.3)'; x.font = '11px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('■ stop', X, bot - 4); return; }
      const k = gOf(z.m), Y = yOf(z.m), big = z.i === r.mark;
      const now = s.live && s.cur === z && s.el <= z.t + NOTE_S;
      x.globalAlpha = played(z) ? 1 : 0.45; glow(x, now ? '#fff' : GCOL[k], now ? 22 : 10);
      x.fillStyle = now ? '#fff' : GCOL[k]; x.beginPath(); x.arc(X, Y, now ? 7 : big ? 5.5 : 3.3, 0, 7); x.fill();
      if (big && z.ph === 't') { x.strokeStyle = '#ffa040'; x.lineWidth = 1.5; x.beginPath(); x.arc(X, Y, 9, 0, 7); x.stroke(); }
      x.globalAlpha = 1; });
    if (s.live) { x.shadowBlur = 0; const gr = x.createLinearGradient(cx - 30, 0, cx + 30, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(cx - 30, top - 6, 60, bot - top + 6); }
  }
  function thread(notes) {
    const p = []; let hx = 0, hy = 0, hd = -0.4;
    for (let i = 0; i < notes.length; i++) { const m = notes[i]; if (m == null) break; p.push([hx, hy]); hd += ((m - 70) / 23) * 1.15 + 0.6 * Math.sin(i * 1.7); hx += Math.cos(hd); hy += Math.sin(hd); }
    return p;
  }
  function smooth(x, pts) {
    if (pts.length < 2) return; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; x.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
    x.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); x.stroke();
  }
  function vChain(x, R, s) {
    const r = s.r; title(x, R, s, phaseWord(s));
    const A = thread(r.nn), B = thread(r.nt), all = A.concat(B); if (!all.length) return;
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = 22, sc = Math.min((R.w - 2 * pad) / Math.max(1, x1 - x0), (R.h - 2 * pad - 24) / Math.max(1, y1 - y0));
    const ox = R.x + R.w / 2 - (x0 + x1) / 2 * sc, oy = R.y + 24 + (R.h - 24) / 2 - (y0 + y1) / 2 * sc;
    const P2 = q => q.map(p => [ox + p[0] * sc, oy + p[1] * sc]), a = P2(A), b = P2(B);
    const ph = s.live && s.cur ? s.cur.ph : null;
    x.lineCap = 'round';
    x.lineWidth = ph === 't' ? 1.2 : 2.2; x.strokeStyle = ph === 't' ? 'rgba(127,212,255,.25)' : '#7fd4ff'; glow(x, '#7fd4ff', ph === 't' ? 0 : 14); smooth(x, a);
    if (ph !== 'n') {
      const m = Math.min(r.mark == null ? b.length : r.mark, b.length - 1);
      x.lineWidth = 2.2; x.strokeStyle = '#bfe8ff'; glow(x, '#7fd4ff', 14); smooth(x, b.slice(0, m + 1));
      if (m + 1 < b.length) { x.strokeStyle = r.effect === 'frameshift' ? '#ff6fb0' : '#ffb35c'; glow(x, x.strokeStyle, 14); smooth(x, b.slice(m)); }
    }
    const beads = ph === 'n' ? a : b, seq = ph === 'n' ? r.normal : r.tumor;
    beads.forEach((p, i) => { const chg = ph !== 'n' && (i >= r.normal.length || seq[i] !== r.normal[i]);
      x.shadowBlur = chg ? 12 : 0; x.shadowColor = '#ff8c1a'; x.fillStyle = chg ? '#ff9a2e' : 'rgba(220,240,255,.75)';
      x.beginPath(); x.arc(p[0], p[1], chg ? 4.5 : 2, 0, 7); x.fill(); });
    if (r.mark != null && b[r.mark]) { const p = b[r.mark], t = Date.now() / 300;
      glow(x, '#ff8c1a', 24); x.strokeStyle = 'rgba(255,150,40,' + (0.55 + 0.35 * Math.sin(t)) + ')'; x.lineWidth = 2; x.beginPath(); x.arc(p[0], p[1], 9 + 2 * Math.sin(t), 0, 7); x.stroke(); }
    if (s.live && s.cur && s.cur.m != null) {
      const q = s.cur.ph === 'n' ? a : b, i = s.cur.i, f = Math.max(0, Math.min(1, (s.el - s.cur.t) / NOTE_S));
      const p0 = q[i], p1 = q[i + 1] || q[i];
      if (p0) { const X = p0[0] + (p1[0] - p0[0]) * f, Y = p0[1] + (p1[1] - p0[1]) * f; glow(x, '#fff', 26); x.fillStyle = '#fff'; x.beginPath(); x.arc(X, Y, 5.5, 0, 7); x.fill(); }
    }
    if (B.length < A.length && ph !== 'n') { const p = b[b.length - 1]; if (p) { x.shadowBlur = 0; x.fillStyle = '#ff6b6b'; x.font = '10.5px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText('■ stops here', p[0] + 8, p[1] + 4); } }
  }
  function feats(notes) { const v = []; for (const m of notes) { if (m == null) break; v.push(m); }
    if (!v.length) return null; let j = 0; for (let i = 1; i < v.length; i++) j += Math.abs(v[i] - v[i - 1]);
    return [v.reduce((a, b) => a + b, 0) / v.length, v.length > 1 ? j / (v.length - 1) : 0]; }
  function vCloud(x, R, s) {
    if (!VIS.cloud) VIS.cloud = ROWS.filter(hasMusic).map(r => ({r, n: feats(r.nn), t: feats(r.nt)})).filter(c => c.n && c.t);
    const C = VIS.cloud; if (!C.length) return;
    const ax = C.flatMap(c => [c.n[0], c.t[0]]), ay = C.flatMap(c => [c.n[1], c.t[1]]);
    const xa = Math.min(...ax), xb = Math.max(...ax), ya = Math.min(...ay), yb = Math.max(...ay);
    const L = R.x + 26, Rr = R.x + R.w - 14, T = R.y + 40, Bm = R.y + R.h - 24;
    const X = v => L + (v - xa) / Math.max(0.01, xb - xa) * (Rr - L), Y = v => Bm - (v - ya) / Math.max(0.01, yb - ya) * (Bm - T);
    x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.45)'; x.font = '10px system-ui,sans-serif'; x.textAlign = 'left';
    x.fillText('average note (lower = oilier) →', L, R.y + R.h - 8);
    x.save(); x.translate(R.x + 12, Bm); x.rotate(-Math.PI / 2); x.fillText('bigger jumps →', 0, 0); x.restore();
    x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '600 12px system-ui,sans-serif'; x.fillText('All mutations: normal vs tumor', R.x + 10, R.y + 16);
    x.fillStyle = '#4c9dff'; x.fillText('● normal', R.x + 10, R.y + 30); x.fillStyle = '#ff5a4e'; x.fillText('● tumor', R.x + 72, R.y + 30);
    VIS.pts = [];
    x.globalCompositeOperation = 'lighter';
    C.forEach(c => { const p = [X(c.n[0]), Y(c.n[1])], q = [X(c.t[0]), Y(c.t[1])];
      x.shadowBlur = 0; x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 1; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke();
      glow(x, '#4c9dff', 8); x.fillStyle = 'rgba(76,157,255,.8)'; x.beginPath(); x.arc(p[0], p[1], 3.4, 0, 7); x.fill();
      glow(x, '#ff5a4e', 8); x.fillStyle = 'rgba(255,90,78,.8)'; x.beginPath(); x.arc(q[0], q[1], 3.4, 0, 7); x.fill();
      VIS.pts.push([p[0], p[1], c.r], [q[0], q[1], c.r]); });
    x.globalCompositeOperation = 'source-over';
    [s.r, VIS.hov].filter(Boolean).forEach((rr, j) => { const c = C.find(z => z.r === rr); if (!c) return;
      const p = [X(c.n[0]), Y(c.n[1])], q = [X(c.t[0]), Y(c.t[1])];
      glow(x, '#ffd84a', 14); x.strokeStyle = j ? 'rgba(255,255,255,.8)' : '#ffd84a'; x.lineWidth = 1.6;
      [p, q].forEach(z => { x.beginPath(); x.arc(z[0], z[1], 7, 0, 7); x.stroke(); });
      x.shadowBlur = 0; x.fillStyle = j ? '#fff' : '#ffd84a'; x.font = '600 11px system-ui,sans-serif'; x.textAlign = q[0] > R.x + R.w - 90 ? 'right' : 'left';
      x.fillText(rr.gene, q[0] + (x.textAlign === 'right' ? -10 : 10), q[1] - 8); });
  }
  function visHit(e) {
    const c = e.currentTarget, b = c.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
    const R = (VIS.rects || []).find(([v, R]) => v === 'cloud' && mx >= R.x && mx <= R.x + R.w && my >= R.y && my <= R.y + R.h);
    if (!R || !VIS.pts) return null; let best = null, bd = 12 * 12;
    VIS.pts.forEach(([px, py, r]) => { const d = (px - mx) * (px - mx) + (py - my) * (py - my); if (d < bd) { bd = d; best = r; } });
    return best;
  }
  hooks.push(() => visDraw());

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
      '<div class="pm-vis nfKeep"><div class="pm-bar"><span class="pm-muted">Picture</span>' +
        [['letters', 'Letters'], ['voices', 'Four voices'], ['chain', 'Chain'], ['cloud', 'Cloud of all'], ['all', 'All four']].map(([k, l]) =>
          '<button class="pm-b" data-vis="' + k + '">' + l + '</button>').join('') + '</div>' +
        '<canvas class="pm-cv" aria-label="Picture that follows the music"></canvas><div class="pm-vnote pm-x-note"></div></div>' +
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
    root.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => { VIS.view = V.vis = b.dataset.vis; save(); visBtns(); visDraw(); });
    const cv = root.querySelector('.pm-cv');
    cv.onclick = e => { const r = visHit(e); if (r) start([r]); };
    cv.onmousemove = e => { const r = visHit(e); cv.style.cursor = r ? 'pointer' : ''; if (r !== VIS.hov) { VIS.hov = r; if (!RUN) visDraw(); } };
    cv.onmouseleave = () => { if (VIS.hov) { VIS.hov = null; if (!RUN) visDraw(); } };
    if (window.ResizeObserver) new ResizeObserver(() => { if (!RUN) visDraw(); }).observe(cv);
    ROOT = root; table(); paint(); visBtns(); setTimeout(visDraw, 0);
    return root;
  }
  function visBtns() { if (ROOT) ROOT.querySelectorAll('[data-vis]').forEach(b => b.classList.toggle('on', b.dataset.vis === VIS.view)); }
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
    body.innerHTML = ''; body.append(ROOT); setTimeout(visDraw, 0);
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
  /* a direct link opens only this panel: <site>/#protein-music (or ?panel=protein-music). A link with a hash also
     keeps the phone start screen closed. */
  function route() {
    if (!/^#protein-?music$/i.test(location.hash) && new URLSearchParams(location.search).get('panel') !== 'protein-music') return;
    if (!(soloLab && soloLab.key === 'id:' + SID)) onlyLab('id:' + SID, [SID], NAME);
    setTimeout(() => { const el = document.querySelector('.cmp[data-id="' + SID + '"]'); if (el) el.scrollIntoView({block: 'start'}); }, 400);
  }
  setTimeout(route, 300); window.addEventListener('hashchange', route);
})();
