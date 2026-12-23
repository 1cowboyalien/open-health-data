/* Protein music (its own Library section): mutations played as sound, DNA -> RNA -> protein -> notes.
   Built in only if local/protein_music/protein_music.json exists (PMUSIC_DATA, made outside this repo):
     {section, title, sample?, summary?, intro: [paragraphs], map: {aminoAcidLetter: midiNote}, aa: {letter: name},
      note_s, gap_s, tracked_label?, tracked_note?, source?,
      rows: [{gene, transcript, effect, pct, tracked, tracked_as?, flag?, dna, rna, change, pos, len,
              normal, tumor, mark, nn: [midi|null], nt: [midi|null]}]}
   Every word about the person, the genes and the results comes from the data; this file holds none.
   Sound is made in the page with Web Audio from the note numbers (no audio files, except the optional full pieces). The audio starts on a click,
   as browsers require. Not a time panel: it does not use the time axis. The panel's element is kept between
   redraws so a viewer redraw does not stop what is playing. Timers, not requestAnimationFrame, drive the
   highlight, so it also follows in a hidden tab.
   Playback: Play all goes through the genes in the order shown and starts again at the top until Stop; Loop repeats
   one gene (normal then tumor, or tumor only) until Stop, and a click on another row or cloud point loops that one;
   a Tempo slider sets the speed of the next piece. The cloud picture is 3D (plain canvas projection, no library):
   it turns by itself, drag turns it, pinch or ctrl + scroll zooms, and it turns to face the gene now playing.
   The chain picture is 3D too: where the data has a predicted shape (row.af, AlphaFold DB model of the normal protein)
   it draws that backbone around the change, with the contacts that answer the changed note; otherwise a drawn thread,
   labelled as a drawing. Optional data: af_note (picture note), af_credit (licence line under the table),
   rows[].af = {acc, ver, w0, ca, pl, ct, full?, f0?} (see chainData).
   Full pieces (optional): P.full = {title, lead, text, pieces: [{name, about, src}]}: recorded pieces, each in a plain
   audio player. One thing sounds at a time: starting a full piece stops the mutation player and the other pieces, and
   starting the mutation player pauses the full pieces. */
(() => {
  const SID = 'pmus:all', mine = id => id === SID, P = PMUSIC_DATA, NAME = P.section || 'Protein music';
  const ROWS = (P.rows || []).map((r, i) => Object.assign({k: i}, r));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const V = Object.assign({sort: 'pct', dir: -1, only: 'all', tempo: 1, lwhat: 'both'}, store.get('pmus.view', {}));
  /* 'All four' is the default picture since 2026-12-20: a saved picture is kept only if it was pressed after that (visPick) */
  if (!V.visPick) delete V.vis;
  /* the DNA layer is off by default since 2026-12-20: a saved 'on' is kept only if it was pressed after that (dnaPick) */
  if (!V.dnaPick) delete V.dna;
  const save = () => store.set('pmus.view', V);
  const NOTE0 = P.note_s || 0.22, GAP0 = P.gap_s || 0.8, STOP0 = 0.6, BETWEEN0 = 1.0;
  let NOTE_S = NOTE0, GAP_S = GAP0, STOP_S = STOP0, BETWEEN_S = BETWEEN0;
  const tempo = () => Math.max(0.5, Math.min(2, +V.tempo || 1));
  /* the tempo is read when a piece starts, so the notes already scheduled and the pictures stay in step */
  function applyTempo() { const k = tempo(); NOTE_S = NOTE0 / k; GAP_S = GAP0 / k; STOP_S = STOP0 / k; BETWEEN_S = BETWEEN0 / k; }
  applyTempo();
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
      '.pm-seq .dna{outline:1px dashed #2fb38a;outline-offset:-1px;background:rgba(63,208,160,.16);color:var(--ink)}' +
      '.pm-sil{font-size:10px;line-height:1.3;color:#2a9d78;border:1px dashed #2fb38a;border-radius:7px;padding:1px 6px;margin-top:3px;white-space:normal;max-width:15em;cursor:help}.pm-sil span{display:block;color:var(--ink2);font-family:ui-monospace,Menlo,monospace}' +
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
      '.pm-b.stop.live{background:#d9443a;color:#fff;border-color:#d9443a;font-weight:600}.pm-b:disabled{opacity:.4;cursor:default}' +
      '.pm-sel{font-size:11.5px;padding:1px 4px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink)}.pm-sel option{color:#000}' +
      '.pm-tempo{display:inline-flex;align-items:center;gap:5px}.pm-tempo input{width:90px;accent-color:#4c9dff}.pm-tempo b{min-width:2.6em;font-weight:600;color:var(--ink)}' +
      '.pm-cv{touch-action:pan-y}' +
      '.pm-tap{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9999;background:#ffcf4a;color:#1a1300;border:0;border-radius:999px;padding:10px 18px;font:600 15px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);cursor:pointer;animation:pmTap 1.6s ease-in-out infinite;max-width:94vw;text-align:center;white-space:nowrap}@media (max-width:760px){.pm-tap{font-size:14px;padding:9px 15px;top:10px}}' +
      '@keyframes pmTap{50%{transform:translateX(-50%) scale(1.05)}}@media (prefers-reduced-motion:reduce){.pm-tap{animation:none}}' +
      '.pm-snd{font-size:11px;color:var(--muted);margin:-6px 0 8px;min-height:15px}.pm-snd-bad{color:#d9443a;font-weight:600}.pm-snd-wait{color:#e8b53a;font-weight:600}' +
      '.pm-meter{display:inline-block;width:70px;height:6px;border-radius:3px;background:var(--line);vertical-align:1px;overflow:hidden}.pm-meter i{display:block;height:100%;background:#3fd0a0}' +
      '.pm-full{border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:0 0 10px;background:var(--card)}.pm-full h3{font-size:13px;margin:0 0 2px}' +
      '.pm-ftext{font-size:12px;line-height:1.5;color:var(--ink2);max-width:100ch;margin:4px 0 0}.pm-fps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:8px}' +
      '.pm-fp{min-width:0;font-size:12px}.pm-fp.on b{color:#d9822b}.pm-fp audio{display:block;width:100%;height:40px;margin-top:4px}.pm-ferr{color:#d9443a;font-weight:600}@media (max-width:760px){.pm-fps{grid-template-columns:minmax(0,1fr)}}' +
      '.pm-foot{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.4;max-width:100ch}' +
      '.pm-now{overflow-x:auto}@media (max-width:760px){.pm-seq{font-size:11.5px}.pm-big .pm-seq{font-size:11.5px}.pm-big .pm-seq span{width:.92em}.pm-seq .lab{min-width:3.6em}.pm-t{font-size:11.5px}.pm-hide-n{display:none}}';
    document.head.append(st); }

  /* ---------- sound ---------- */
  let AC = null, WAVE = null, WAVED = null, OUT = null, METER = null, SNDERR = '', LIVE = [], RUN = null;   // RUN = {rows:[...], idx, phases, t0, timer}
  /* Called inside the tap. iPhone: Web Audio obeys the ring/silent switch unless the page says it plays media
     (audioSession 'playback', iOS 17+); after another app or a call takes the sound the context is 'interrupted',
     not 'suspended', and only a resume inside a tap brings it back; a one-sample silent buffer unlocks older iPhones. */
  function ctx() {
    if (AC && AC.state === 'closed') AC = null;
    if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      AC = new C();
      WAVE = AC.createPeriodicWave(new Float32Array([0, 0, 0]), new Float32Array([0, 1, 0.3]));
      WAVED = AC.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, 0, 0.25]));
      /* every note goes through OUT; METER listens to it, so the page can show whether sound is being made */
      OUT = AC.createGain(); OUT.connect(AC.destination);
      try { METER = AC.createAnalyser(); METER.fftSize = 1024; OUT.connect(METER); } catch (e) { METER = null; } }
    if (AC.state !== 'running') { try { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
    try { const b = AC.createBufferSource(); b.buffer = AC.createBuffer(1, 1, AC.sampleRate); b.connect(OUT); b.start(0); } catch (e) {}
    return AC;
  }
  /* the DNA layer: under each amino acid, its three mRNA letters as three quick soft notes, one fixed low note per
     base (E2 G2 A2 B2, a pentatonic cluster); in the tumor pass the changed base is a little louder, so a silent
     change, which leaves the melody alone, is heard only here */
  const DNA_BASE = {A: 40, C: 43, G: 45, U: 47};
  /* kind: false = melody, true = soft answering note, 'd' = DNA layer, 'D' = DNA layer, changed base */
  function voice(kind, loud) {
    if (kind === 'd' || kind === 'D') return {w: 'dna', a: kind === 'D' ? 0.2 : 0.075, dur: NOTE_S / 3 * 0.95, att: 0.005};
    if (kind) return {w: 'sine', a: 0.11, dur: NOTE_S, att: 0.008};
    return {w: 'mel', a: loud ? 0.42 : 0.2, dur: NOTE_S, att: 0.008};
  }
  function tone(at, midi, loud, kind) {
    const f = 440 * Math.pow(2, (midi - 69) / 12), o = AC.createOscillator(), g = AC.createGain(), v = voice(kind, loud);
    if (v.w === 'sine') o.type = 'sine'; else o.setPeriodicWave(v.w === 'dna' ? WAVED : WAVE); o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v.a, at + v.att);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v.a * 0.05), at + v.dur);
    o.connect(g); g.connect(OUT); o.start(at); o.stop(at + v.dur + 0.02); LIVE.push(o);
  }
  /* ---------- audio-file mode ----------
     The same notes rendered here to a WAV and played by a plain <audio> element: for browsers where Web Audio is
     missing, blocked (privacy settings or extensions) or stays silent. Chosen with the Sound button (V.snd = 'file'),
     or switched to by itself when Web Audio does not start within 0.3 s or makes no sound within 1.2 s. */
  const LEAD = 0.08, SR = 22050;
  let FILE = false, AUTOFILE = '', AUD = null, AURL = null;
  const peakOf = fn => { let m = 0; for (let i = 0; i < 2000; i++) m = Math.max(m, Math.abs(fn(i / 2000 * 2 * Math.PI))); return 1 / m; };
  const NORM = peakOf(x => Math.sin(x) + 0.3 * Math.sin(2 * x)), NORMD = peakOf(x => Math.sin(x) + 0.25 * Math.sin(3 * x));
  function aud() { if (!AUD) { AUD = new Audio(); AUD.preload = 'auto'; AUD.setAttribute('playsinline', ''); } return AUD; }
  function wavUrl(x) {
    const n = x.length, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b), w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, 2 * n, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x[i])) * 32767, true);
    return URL.createObjectURL(new Blob([b], {type: 'audio/wav'}));
  }
  /* evs = [[t, midi, loud, soft]] (t from the piece's start); the envelope copies tone() */
  function renderWav(evs, dur) {
    const out = new Float32Array(Math.ceil((LEAD + dur) * SR)), fade = Math.round(0.004 * SR);
    evs.forEach(([t, midi, loud, kind]) => {
      const v = voice(kind, loud), a = v.a, D = v.dur, len = Math.round((D + 0.02) * SR);
      const f = 440 * Math.pow(2, (midi - 69) / 12), s0 = Math.round((LEAD + t) * SR), dw = 2 * Math.PI * f / SR;
      for (let k = 0; k < len && s0 + k < out.length; k++) {
        const tt = k / SR;
        let env = tt < v.att ? 0.0001 + (a - 0.0001) * tt / v.att : tt < D ? a * Math.pow(0.05, (tt - v.att) / Math.max(1e-3, D - v.att)) : a * 0.05;
        if (k > len - fade) env *= (len - k) / fade;
        const ph = dw * k;
        out[s0 + k] += env * (v.w === 'sine' ? Math.sin(ph) : v.w === 'dna' ? (Math.sin(ph) + 0.25 * Math.sin(3 * ph)) * NORMD : (Math.sin(ph) + 0.3 * Math.sin(2 * ph)) * NORM);
      }
    });
    return out;
  }
  function playFile(evs, dur) {
    const a = aud(); if (AURL) URL.revokeObjectURL(AURL);
    AURL = wavUrl(renderWav(evs, dur)); a.src = AURL;
    const pr = a.play(); if (pr && pr.catch) pr.catch(e => { if (e && e.name !== 'AbortError') SNDERR = 'audio file: ' + (e.message || e.name); });
  }
  /* inside a tap, while Web Audio is used: play a moment of silence on the element, so a later switch to it may play */
  function unlockFile() { try { const a = aud(); if (!a.paused) return; a.src = wavUrl(new Float32Array(400)); const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) {} }
  /* while autoplay waits for a tap (RUN.mute) the pictures run on the page's own clock and no sound is made */
  const clock = () => RUN && RUN.mute ? performance.now() / 1000 : FILE ? (AUD ? AUD.currentTime : 0) : (AC ? AC.currentTime : 0);
  /* Web Audio did not work: carry on with the audio file from the start of the piece playing now */
  function toFile(why) {
    if (FILE || !RUN) return;
    AUTOFILE = why; FILE = true;
    LIVE.forEach(o => { try { o.stop(); } catch (e) {} }); LIVE = [];
    next(); sndBtn();
  }
  /* the plan for one row: when each letter sounds. Returns {steps:[{t, ph:'n'|'t', i}], end} in seconds from 0 */
  function plan(r, tumorOnly) {
    const steps = []; let t = 0;
    [['n', r.normal, r.nn], ['t', r.tumor, r.nt]].forEach(([ph, seq, notes], pi) => {
      if (tumorOnly && ph === 'n') return;
      if (pi && steps.length) t += GAP_S;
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
    if (AUD) try { AUD.pause(); } catch (e) {}
    if (RUN && RUN.timer) clearInterval(RUN.timer);
    RUN = null; tapBanner(false); paint(); mark(); if (ROOT) { const sl = ROOT.querySelector('.pm-snd'); if (sl) { sl.innerHTML = ''; sl._h = ''; } } if (typeof visDraw === 'function') visDraw();
  }
  /* ---------- full pieces (P.full): plain audio players ---------- */
  const fullEls = () => ROOT ? [...ROOT.querySelectorAll('.pm-fp audio')] : [];
  const fullOn = () => fullEls().some(a => !a.paused);
  function fullPause(but) { fullEls().forEach(a => { if (a !== but && !a.paused) a.pause(); }); }
  function fullHtml() {
    const F = P.full; if (!F || !(F.pieces || []).length) return '';
    return '<div class="pm-full"><h3>' + esc(F.title || 'Full pieces') + '</h3>' + (F.lead ? '<div class="pm-muted nfKeep">' + esc(F.lead) + '</div>' : '') +
      '<div class="pm-fps nfKeep">' + F.pieces.map(p => '<div class="pm-fp"><b>' + esc(p.name) + '</b> <span class="pm-muted">' + esc(p.about || '') + '</span>' +
        '<audio controls preload="metadata" src="' + esc(p.src) + '" aria-label="' + esc(p.name + ', full piece') + '"></audio><div class="pm-ferr" hidden>This piece could not be loaded.</div></div>').join('') + '</div>' +
      (F.text ? '<p class="pm-ftext">' + esc(F.text) + '</p>' : '') + '</div>';
  }
  function fullWire(root) {
    root.querySelectorAll('.pm-fp audio').forEach(a => {
      const box = a.parentNode, show = () => { box.classList.toggle('on', !a.paused); mark(); };
      a.addEventListener('play', () => { LOOP = false; disarm(); stopAll(); fullPause(a); show(); });
      a.addEventListener('pause', show); a.addEventListener('ended', show);
      a.addEventListener('error', () => { box.querySelector('.pm-ferr').hidden = false; });
      a.addEventListener('loadedmetadata', () => { box.querySelector('.pm-ferr').hidden = true; });
    });
    const go = root.querySelector('[data-act=full]'), sec = root.querySelector('.pm-full');
    if (go) go.onclick = () => sec.scrollIntoView({behavior: 'smooth', block: 'center'});
  }
  /* mode: 'all' = every gene in the list, round and round until Stop; 'loop' = one gene again and again; 'one' = once */
  let LOOP = false;
  function start(rows, mode) {
    stopAll(); disarm(); if (!rows.length) return;
    fullPause();
    FILE = V.snd === 'file' || !!AUTOFILE;
    if (!FILE) {
      let c = null; try { c = ctx(); } catch (e) { c = null; }
      if (c) unlockFile(); else { FILE = true; AUTOFILE = 'this browser gives the page no Web Audio'; }
    }
    RUN = {rows, idx: 0, mode: mode || (rows.length > 1 ? 'all' : LOOP ? 'loop' : 'one'), lap: 0}; next(); sndBtn();
  }
  /* ---------- autoplay ----------
     Starts Play all as soon as the page opens. Browsers play no sound before the visitor taps or clicks, so unless
     the browser already allows it, the pieces run with the pictures moving and no sound (RUN.mute), a banner asks for
     a tap, and the first tap or click anywhere turns the sound on from the start of the piece playing then. */
  let TAPEL = null, ARMED = false;
  const TAP_EVS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  function tapBanner(on) {
    if (!on) { if (TAPEL) { TAPEL.remove(); TAPEL = null; } return; }
    if (TAPEL || !document.body) return;
    TAPEL = document.createElement('button'); TAPEL.type = 'button'; TAPEL.className = 'pm-tap';
    TAPEL.textContent = '🔈 Tap anywhere for sound'; document.body.append(TAPEL);
  }
  function unmute() {
    if (!RUN || !RUN.mute) return;
    RUN.mute = false; tapBanner(false); disarm();
    FILE = V.snd === 'file' || !!AUTOFILE;
    if (!FILE && !AC) { FILE = true; AUTOFILE = 'this browser gives the page no Web Audio'; }
    Object.assign(RUN, {at: Date.now(), ok: false, ct0: null});
    next(); sndBtn();   /* the piece playing now, again from its start, with sound */
  }
  function onTap(e) {
    if (!RUN || !RUN.mute) { disarm(); return; }
    if (e.type === 'keydown' && /^(Tab|Shift|Control|Alt|Meta|Escape)$/.test(e.key)) return;
    /* only a real tap or click lets the page play sound; a scroll or the first half of a touch does not */
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    if (!navigator.userActivation && e.type === 'pointerdown' && e.pointerType !== 'mouse') return;
    const t = e.target && e.target.closest ? e.target : null;
    if (t && t.closest('.pm-fp audio, [data-act=full]')) return;   /* a full piece's player: its own play event stops the mutations, no sound from them first */
    let c = null; try { c = ctx(); } catch (er) { c = null; }
    unlockFile();
    if (t && t.closest('[data-act=stop]')) return;   /* the click on Stop will stop it; no sound first */
    unmute();
  }
  function arm() { if (ARMED) return; ARMED = true; TAP_EVS.forEach(n => document.addEventListener(n, onTap, true)); }
  function disarm() { if (!ARMED) return; ARMED = false; TAP_EVS.forEach(n => document.removeEventListener(n, onTap, true)); }
  function autoplay(tries) {
    if (RUN || fullOn()) return;
    if (!ROOT || !ROOT.isConnected) { if ((tries || 0) < 100) setTimeout(() => autoplay((tries || 0) + 1), 200); return; }
    const rows = shown().filter(hasMusic); if (!rows.length) return;
    LOOP = false;
    let c = null; try { c = ctx(); } catch (e) { c = null; }
    if (c && c.state === 'running' && V.snd !== 'file') { start(rows, 'all'); return; }   /* sound already allowed */
    stopAll(); FILE = false;
    RUN = {rows, idx: 0, mode: 'all', lap: 0, mute: true}; next(); sndBtn();
    tapBanner(true); arm();
    if (c) { try { const p = c.resume(); if (p && p.then) p.then(() => { if (RUN && RUN.mute && c.state === 'running' && V.snd !== 'file') unmute(); }, () => {}); } catch (e) {} }
  }
  const selected = () => VIS.last || shown().find(hasMusic) || ROWS.find(hasMusic);
  function setLoop(on) {
    LOOP = on;
    if (on) { if (RUN && RUN.r) Object.assign(RUN, {rows: [RUN.r], idx: 0, mode: 'loop'}); else { const r = selected(); if (r) start([r], 'loop'); } }
    else if (RUN && RUN.mode === 'loop') RUN.mode = 'one';   /* the piece playing now ends, then it stops */
    mark(); paint();
  }
  function next() {
    if (!RUN) return;
    const r = RUN.rows[RUN.idx]; if (!r) { stopAll(); return; }
    applyTempo();
    const p = plan(r, RUN.mode === 'loop' && V.lwhat === 'tumor');
    const evs = [];
    p.steps.forEach(s => { if (s.m != null) evs.push([s.t, s.m, s.i === r.mark, false]); });
    /* where the shape brings far-apart amino acids together, they answer the changed note with their own soft notes */
    p.steps.forEach(s => { if (s.m == null || s.i !== r.mark) return;
      answers(r).forEach((c, k) => { const m = P.map && P.map[c[1]]; if (m != null) evs.push([s.t + ansAt(k), m, false, true]); }); });
    if (dnaOn() && r.mn) p.steps.forEach(s => {   /* the DNA layer: the codon's three bases under each amino acid */
      const seq = s.ph === 'n' ? r.mn : r.mt;
      for (let j = 0; j < 3; j++) { const q = 3 * s.i + j, b = seq && seq[q]; if (!(b in DNA_BASE)) continue;
        evs.push([s.t + j * NOTE_S / 3, DNA_BASE[b], false, s.ph === 't' && q === r.mc ? 'D' : 'd']); } });
    SNDERR = ''; let t0 = LEAD;
    try {
      if (RUN.mute) t0 = clock() + LEAD;
      else if (FILE) playFile(evs, p.end + Math.max(0.15, BETWEEN_S) + 0.4);
      else { t0 = AC.currentTime + LEAD; evs.forEach(e => tone(t0 + e[0], e[1], e[2], e[3])); }
    } catch (e) { SNDERR = String(e && e.message || e); }
    Object.assign(RUN, {r, p, t0, cur: null, at: RUN.at || Date.now(), pat: Date.now()}); VIS.last = r;
    if (RUN.timer) clearInterval(RUN.timer);
    RUN.timer = setInterval(tick, 40);
    mark(); paint(); follow();
  }
  function tick() {
    if (!RUN) return;
    if (!RUN.mute && !FILE && V.snd !== 'file' && !RUN.ok && AC) {   /* is Web Audio really making sound? */
      const lv = level(), age = Date.now() - RUN.at;
      if (RUN.ct0 == null) RUN.ct0 = AC.currentTime;
      if (lv != null && lv > 0.001 && AC.currentTime - RUN.ct0 > 0.05) RUN.ok = true;
      else if (age > 300 && AC.state !== 'running') { toFile('the browser did not start Web Audio'); return; }
      else if (age > 500 && AC.currentTime - RUN.ct0 < 0.05) { toFile('the Web Audio clock is not moving'); return; }
      else if (age > 1200 && lv != null) { toFile('Web Audio stayed silent'); return; }
    }
    const el = clock() - RUN.t0, st = RUN.p.steps;
    let cur = null; for (const s of st) { if (s.t <= el) cur = s; else break; }
    if (cur && el > cur.t + (cur.m == null ? STOP_S : NOTE_S)) cur = Object.assign({}, cur, {done: true});
    RUN.cur = cur; paint(); soundLine(); hooks.forEach(fn => { try { fn(RUN, el); } catch (e) {} });
    if (el > RUN.p.end + (RUN.mode === 'one' ? 0.15 : BETWEEN_S)) {
      LIVE = [];
      if (RUN.mode === 'loop') { RUN.lap++; next(); }
      else if (RUN.mode === 'all') { RUN.idx = (RUN.idx + 1) % RUN.rows.length; if (!RUN.idx) RUN.lap++; next(); }
      else stopAll();
    }
  }
  const hooks = [];   // extra drawings that follow playback (visuals)

  /* ---------- visuals that follow the sound (one canvas; Letters, Voices, Chain, Cloud, or all four) ----------
     Inspired by a short film about turning proteins into music: letters typed out as they play, four coloured voice
     lines, a glowing thread for the chain, and a cloud of points. Here the four voices are the four note ranges of the
     map (each a group of five amino acids, from oily to charged); the thread is a drawing, not a real fold. */
  const VIS = {view: V.vis || 'all', hov: null, last: null, cloud: null};
  const GCOL = ['#ff5a4e', '#ffa23a', '#3fd0a0', '#4c9dff'];
  const GNAME = ['oily, avoid water', 'small, mild', 'in between', 'charged, love water'];
  const gOf = m => Math.max(0, Math.min(3, Math.floor((m - 48) / 12)));
  const GROUPS = [[], [], [], []];
  Object.keys(P.map || {}).sort((a, b) => P.map[a] - P.map[b]).forEach(a => GROUPS[gOf(P.map[a])].push(a));
  const VNOTE = {
    letters: 'The amino-acid letters typed out as they play, in groups of four. The lit letter is the note sounding now; orange letters differ from the normal protein.',
    voices: 'Four voices: the note map has four ranges of five amino acids each, from oily (low, red) to charged (high, blue). Each dot is a note; each voice joins its own notes. The dashed line is the pause between normal and tumor.',
    chain: (P.af_note ? P.af_note + ' ' : '') + 'Proteins with no matching model show a drawn thread instead: each amino acid bends it by its note, so a changed letter bends the rest differently; that one is a drawing, not the real shape. The chain turns by itself; drag to turn it, pinch or ctrl + scroll to zoom.',
    cloud: 'Every playable mutation as two points in 3D: blue = the normal piece, red = the tumor piece, a faint line joins the pair, and purple means the two are in the same place (the tune barely changes; cut-short proteins move far). The three directions are measured on the 25-note window: across = average note (lower = oilier amino acids), up = how far the tune jumps from one note to the next, depth = spread (how wide a range of notes it uses). It turns by itself and turns to face the gene playing; drag to turn it, pinch or ctrl + scroll to zoom, click a point to play it.',
    all: ''};
  VNOTE.all = 'All four views at once. ' + VNOTE.voices.split('.')[0] + '.';
  function vstate() {
    if (RUN && RUN.r && RUN.p) {
      const el = clock() - RUN.t0; let cur = null;
      for (const s of RUN.p.steps) { if (s.t <= el) cur = s; else break; }
      return {r: RUN.r, el, steps: RUN.p.steps, end: RUN.p.end, cur, live: true};
    }
    const r = VIS.last || shown().find(hasMusic) || ROWS.find(hasMusic); if (!r) return null;
    const p = plan(r); return {r, el: null, steps: p.steps, end: p.end, cur: null, live: false};
  }
  function canvas() {
    const c = ROOT && ROOT.querySelector('.pm-cv'); if (!c || !c.isConnected) return null;
    const narrow = c.parentNode.clientWidth < 620, all = VIS.view === 'all';
    const hh = all ? (narrow ? 4 * 190 : 2 * 220 + 8) : VIS.view === 'cloud' || VIS.view === 'chain' ? (narrow ? 340 : 400) : (narrow ? 210 : 260);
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
        const sil = r.effect === 'silent' && i === r.mark && ph === 't';
        const chg = !sil && ph === 't' && (i >= r.normal.length || a !== r.normal[i]);
        const now = s.live && s.cur && s.cur.ph === ph && s.cur.i === i && !(s.el > s.cur.t + NOTE_S);
        if (a === '*') { glow(x, '#ff4d4d', 10); x.fillStyle = '#ff6b6b'; x.fillText('■', cx, y); stopped = true; break; }
        if (sil) { x.save(); x.shadowBlur = 0; x.font = '600 8px system-ui,sans-serif'; x.fillStyle = '#5fe0b8'; x.fillText('DNA', cx, y + fs * 0.62); x.restore(); }
        if (now) { glow(x, '#fff', 18); x.fillStyle = '#fff'; x.fillText(a, cx, y); glow(x, '#fff', 0); }
        else if (sil) { glow(x, '#3fd0a0', 12); x.fillStyle = '#6fe8c2'; x.fillText(a, cx, y); }
        else if (chg) { glow(x, '#ff8c1a', 12); x.fillStyle = '#ffa040'; x.fillText(a, cx, y); }
        else { glow(x, 'rgba(255,210,140,.5)', 4); x.fillStyle = '#f1d6a0'; x.fillText(a, cx, y); }
      }
      if (stopped && k > 0 && (ph === 't')) { x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.18)';
        for (let i = seq.length; i < r.normal.length; i++) x.fillText('·', R.x + lab + 8 + (i + Math.floor(i / 4) + 0.5) * cw, y); }
    });
    if (s.live && s.cur && !s.cur.done) { const seq = s.cur.ph === 'n' ? r.normal : r.tumor, a = seq[s.cur.i];
      x.shadowBlur = 0; x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '11px system-ui,sans-serif';
      const cod = codonAt(r, s.cur.ph, s.cur.i);
      x.fillText((a === '*' ? 'stop: the protein ends here' : ((P.aa && P.aa[a]) || a) + '  →  ' + noteName(s.cur.m)) + (cod ? '   ·   mRNA ' + cod : ''), R.x + R.w / 2, R.y + R.h - 10); }
  }
  const codonAt = (r, ph, i) => { const m = ph === 'n' ? r.mn : r.mt; return m && i != null && i >= 0 ? m.slice(3 * i, 3 * i + 3) : ''; };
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
  /* ---------- the chain in 3D ----------
     With a real shape (row.af, from the AlphaFold DB model of the NORMAL protein, checked against the normal letters
     around the change): the backbone thread (one point per amino acid, the C-alpha atom) 30 amino acids either side
     of the change, the whole protein faintly behind it when it is small, AlphaFold's confidence as brightness, and the
     contacts (amino acids far away along the chain but close in space to the changed one), which light up and answer
     with soft notes when the changed note sounds. Without one: a drawn thread bent by the notes, labelled a drawing.
     row.af = {acc, ver, w0 (residue number of the first point), ca: [x,y,z,...] in 0.1 A, pl: [pLDDT],
               ct: [[residue, letter, x, y, z (0.1 A), distance A, pLDDT]], full?: [x,y,z,...] in 1 A, f0?} */
  const CHN = new Map();
  function thread3(notes) {
    const p = []; let hx = 0, hy = 0, hz = 0, hd = -0.4;
    for (let i = 0; i < notes.length; i++) { const m = notes[i]; if (m == null) break; p.push([hx, hy, hz]);
      hd += ((m - 70) / 23) * 1.15 + 0.6 * Math.sin(i * 1.7); const pt = 0.85 * Math.sin(i * 0.9 + (m - 70) / 12);
      hx += Math.cos(hd) * Math.cos(pt); hy += Math.sin(pt); hz += Math.sin(hd) * Math.cos(pt); }
    return p;
  }
  function chainData(r) {
    if (CHN.has(r)) return CHN.get(r);
    let D;
    const fit = (ref, lists) => {   /* centre on ref's middle, scale so ref fits in a ball of radius 1 */
      const c = [0, 1, 2].map(k => ref.reduce((a, p) => a + p[k], 0) / Math.max(1, ref.length));
      const rad = Math.max(1e-6, ...ref.map(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
      return lists.map(L => L.map(p => [(p[0] - c[0]) / rad, (p[1] - c[1]) / rad, (p[2] - c[2]) / rad]));
    };
    const a = r.af;
    if (a && a.ca && a.ca.length >= 6) {
      const tri = (v, s) => { const o = []; for (let i = 0; i + 2 < v.length; i += 3) o.push([v[i] * s, v[i + 1] * s, v[i + 2] * s]); return o; };
      const pts = tri(a.ca, 0.1), ct = (a.ct || []).map(c => [c[2] * 0.1, c[3] * 0.1, c[4] * 0.1]), full = a.full ? tri(a.full, 1) : [];
      const [P0, C0, F0] = fit(pts, [pts, ct, full]);
      const s0 = r.pos - r.mark;   /* residue number of the first played letter */
      D = {real: true, pts: P0, full: F0, pl: a.pl || [], w0: a.w0, s0, mi: r.pos - a.w0,
           ct: (a.ct || []).map((c, k) => ({n: c[0], a: c[1], p: C0[k], d: c[5], pl: c[6]}))};
    } else {
      const A = thread3(r.nn), B = thread3(r.nt), [PA, PB] = fit(A.concat(B).length ? A : B, [A, B]);
      D = {real: false, pts: PA, tpts: PB, mi: r.mark, ct: []};
    }
    CHN.set(r, D); return D;
  }
  /* which point of the chain the letter at step i of phase ph is (-1 = none: past a stop, or new letters) */
  function chainIdx(r, D, ph, i) {
    if (!D.real) return i;
    if (ph === 't' && i > r.mark) {
      if (r.effect === 'frameshift' || r.effect === 'stop gained') return -1;
      if (r.effect === 'in-frame deletion') i += 1;
    }
    const k = D.s0 + i - D.w0; return k >= 0 && k < D.pts.length ? k : -1;
  }
  const CAMC = {yaw: 0.4, pitch: 0.25, zoom: 1, held: 0};
  function projC(cam, R, v, top, scale) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
    const y2 = v[1] * cp - z1 * sp, z2 = v[1] * sp + z1 * cp;
    const f = Math.min(R.w, R.h - top - 18) * scale * cam.zoom, k = f / (4 - Math.max(-3, Math.min(3, z2)));
    return [R.x + R.w / 2 + x1 * k, R.y + top + (R.h - top) / 2 - y2 * k, z2, k / (f / 4)];
  }
  /* the answering notes: the closest contacts (up to 3), each a short while after the changed note */
  const ANS_N = 3, ansAt = k => NOTE_S * (0.55 + 0.4 * k);
  function answers(r) { return r.af && r.af.ct && r.mark != null ? r.af.ct.slice(0, ANS_N) : []; }
  function wrapText(x, t, w) {
    const out = []; let line = '';
    t.split(' ').forEach(wd => { const s = line ? line + ' ' + wd : wd; if (x.measureText(s).width > w && line) { out.push(line); line = wd; } else line = s; });
    if (line) out.push(line); return out;
  }
  function vChain(x, R, s) {
    const r = s.r, D = chainData(r), small = R.w < 420;
    const ph = s.live && s.cur ? s.cur.ph : null, cut = r.effect === 'frameshift' || r.effect === 'stop gained';
    /* labels: the title, then what the shape is */
    title(x, R, s, null);
    const one = r.effect === 'missense' || r.effect === 'silent';
    const lab = D.real ? 'AlphaFold predicted shape (normal protein); the ' + (r.effect === 'silent' ? 'place of the DNA change (same amino acid) is marked' : (one ? 'single letter ' : '') + 'change is marked')
                       : 'A drawing, not the real shape: no AlphaFold model matches this protein here';
    x.font = '10.5px system-ui,sans-serif'; x.fillStyle = D.real ? 'rgba(190,225,255,.75)' : 'rgba(255,255,255,.5)'; x.textAlign = 'left';
    const lines = wrapText(x, lab + (s.live ? '' : ' · press ▶ to play'), R.w - 20).slice(0, 2);
    lines.forEach((l, i) => x.fillText(l, R.x + 10, R.y + 30 + 12 * i));
    const top = 30 + 12 * lines.length;
    const PJ = q => projC(CAMC, R, q, top, 1.75);
    const pp = D.pts.map(PJ), tp = D.real ? null : D.tpts.map(PJ);
    const plA = i => { const v = D.pl && D.pl[i]; return v == null ? 1 : v < 50 ? 0.32 : v < 70 ? 0.62 : 1; };
    const fade = z => 0.4 + 0.6 * Math.max(0, Math.min(1, (z + 1.3) / 2.6));
    x.lineCap = 'round'; x.lineJoin = 'round';
    /* the whole protein, faint, behind */
    if (D.real && D.full.length > 1) {
      const fp = D.full.map(PJ); x.shadowBlur = 0; x.lineWidth = 1;
      for (let i = 1; i < fp.length; i++) { x.strokeStyle = 'rgba(140,170,230,' + (0.16 * fade((fp[i][2] + fp[i - 1][2]) / 2)).toFixed(3) + ')';
        x.beginPath(); x.moveTo(fp[i - 1][0], fp[i - 1][1]); x.lineTo(fp[i][0], fp[i][1]); x.stroke(); }
    }
    /* the window: a smooth thread (Catmull-Rom through the points), drawn far parts first, glow + core */
    const playedK = i => { const k0 = chainIdx(r, D, 'n', 0); return D.real ? (i >= k0 && i < k0 + r.normal.length) : true; };
    const segs = [], pts3 = D.pts, SUB = 4;
    const cr = (p0, p1, p2, p3, t) => p1.map((_, k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t));
    const drawThread = (pts, colOf) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        let prev = PJ(p1);
        for (let j = 1; j <= SUB; j++) { const q = PJ(cr(p0, p1, p2, p3, j / SUB)); segs.push([prev, q, colOf(i), (prev[2] + q[2]) / 2]); prev = q; }
      }
    };
    const mi = D.mi, tumorNow = ph === 't';
    drawThread(pts3, i => {
      const after = tumorNow && cut && D.real && i >= mi;
      const base = after ? [150, 150, 165] : playedK(i) ? [127, 212, 255] : [90, 140, 220];
      return [base, (after ? 0.35 : playedK(i) ? 1 : 0.55) * (D.real ? Math.min(plA(i), plA(i + 1) || 1) : 1)];
    });
    if (!D.real && ph !== 'n' && tp.length > 1) {   /* the drawn tumor thread bends differently after the change */
      const m = Math.min(r.mark == null ? tp.length : r.mark, tp.length - 1);
      drawThread(D.tpts.slice(m), () => [r.effect === 'frameshift' ? [255, 111, 176] : [255, 179, 92], 0.9]);
    }
    segs.sort((u, v) => u[3] - v[3]);
    x.globalCompositeOperation = 'lighter'; x.shadowBlur = 0;
    segs.forEach(([a, b, [c, al], z]) => { const f = fade(z) * al, w = small ? 1 : 1.25;
      x.strokeStyle = 'rgba(' + c + ',' + (0.13 * f).toFixed(3) + ')'; x.lineWidth = 7 * w * a[3]; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
      x.strokeStyle = 'rgba(' + c + ',' + (0.85 * f).toFixed(3) + ')'; x.lineWidth = 1.9 * w * a[3]; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); });
    x.globalCompositeOperation = 'source-over';
    /* a bead on every amino acid */
    pp.forEach((p, i) => { const f = fade(p[2]) * (D.real ? plA(i) : 1) * (playedK(i) ? 1 : 0.6);
      x.fillStyle = 'rgba(220,240,255,' + (0.7 * f).toFixed(3) + ')'; x.beginPath(); x.arc(p[0], p[1], (playedK(i) ? 1.8 : 1.3) * p[3], 0, 7); x.fill(); });
    /* contacts: gold beads joined to the changed amino acid; they light up as they answer */
    const pm = pp[mi], now = s.live && s.cur ? s.el : null, AN = answers(r);
    let markStep = null; if (s.live && s.cur) markStep = s.steps.find(st => st.ph === s.cur.ph && st.i === r.mark && st.m != null);
    D.ct.forEach((c, k) => {
      const q = PJ(c.p); let lit = 0;
      if (markStep && k < AN.length && now != null) { const t0 = markStep.t + ansAt(k), d = now - t0; if (d >= 0 && d < NOTE_S * 2.2) lit = 1 - d / (NOTE_S * 2.2); }
      if (markStep && now != null && now >= markStep.t && now < markStep.t + NOTE_S) lit = Math.max(lit, 0.35);
      if (pm) { x.shadowBlur = 0; x.setLineDash([2, 3]); x.lineWidth = 1 + lit; x.strokeStyle = 'rgba(255,216,74,' + (0.22 + 0.6 * lit).toFixed(3) + ')';
        x.beginPath(); x.moveTo(pm[0], pm[1]); x.lineTo(q[0], q[1]); x.stroke(); x.setLineDash([]); }
      glow(x, '#ffd84a', 6 + 22 * lit); x.fillStyle = 'rgba(255,216,74,' + (0.45 + 0.55 * lit).toFixed(3) + ')';
      x.beginPath(); x.arc(q[0], q[1], (2.6 + 3.5 * lit) * q[3], 0, 7); x.fill();
      if (lit > 0.4 || (!small && D.ct.length <= 4)) { x.shadowBlur = 0; x.fillStyle = 'rgba(255,230,150,' + (0.55 + 0.45 * lit).toFixed(3) + ')';
        x.font = '9.5px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText(((PMUSIC_DATA.aa && PMUSIC_DATA.aa[c.a]) || c.a).split(' ')[0] + c.n, q[0] + 6, q[1] - 5); }
    });
    /* the changed amino acid: orange, pulsing */
    if (pm) { const t = Date.now() / 300;
      glow(x, '#ff8c1a', 18); x.fillStyle = '#ff9a2e'; x.beginPath(); x.arc(pm[0], pm[1], 4.2 * pm[3], 0, 7); x.fill();
      glow(x, '#ff8c1a', 24); x.strokeStyle = 'rgba(255,150,40,' + (0.55 + 0.35 * Math.sin(t)).toFixed(3) + ')'; x.lineWidth = 2;
      x.beginPath(); x.arc(pm[0], pm[1], (9 + 2 * Math.sin(t)) * pm[3], 0, 7); x.stroke();
      x.shadowBlur = 0; x.fillStyle = 'rgba(255,190,120,.95)'; x.font = '600 10px system-ui,sans-serif';
      const w = tumorNow ? (r.tumor[r.mark] || '') : (r.normal[r.mark] || ''), nm = w === '*' ? 'stop' : ((PMUSIC_DATA.aa && PMUSIC_DATA.aa[w]) || w).split(' ')[0];
      const l1 = nm + ' ' + r.pos + (tumorNow && r.effect !== 'silent' ? ' (tumor)' : ''),
            l2 = tumorNow && cut && D.real ? (r.effect === 'stop gained' ? '■ the tumor protein stops here' : 'new letters from here: shape not known') : '';
      const right = pm[0] + 12 + Math.max(x.measureText(l1).width, x.measureText(l2).width) > R.x + R.w - 6, lx = right ? pm[0] - 12 : pm[0] + 12;
      x.textAlign = right ? 'right' : 'left'; x.fillText(l1, lx, pm[1] + 4);
      if (l2) { x.fillStyle = '#ff6b6b'; x.fillText(l2, lx, pm[1] + 17); }
    }
    /* the letter sounding now: a white bead gliding along the thread */
    if (s.live && s.cur && s.cur.m != null && !s.cur.done) {
      const f = Math.max(0, Math.min(1, (s.el - s.cur.t) / NOTE_S));
      const pts = !D.real && s.cur.ph === 't' ? tp : pp;
      const k = chainIdx(r, D, s.cur.ph, s.cur.i), k1 = chainIdx(r, D, s.cur.ph, s.cur.i + 1);
      const p0 = pts[k], p1 = k1 >= 0 ? pts[k1] || p0 : p0;
      if (p0) { const X = p0[0] + (p1[0] - p0[0]) * f, Y = p0[1] + (p1[1] - p0[1]) * f; glow(x, '#fff', 26); x.fillStyle = '#fff'; x.beginPath(); x.arc(X, Y, 5.5 * p0[3], 0, 7); x.fill(); }
    }
    if (!D.real && tp && tp.length < pp.length && ph !== 'n') { const p = tp[tp.length - 1]; if (p) { x.shadowBlur = 0; x.fillStyle = '#ff6b6b'; x.font = '10.5px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText('■ stops here', p[0] + 8, p[1] + 4); } }
    /* credit and hint along the bottom */
    x.shadowBlur = 0; x.font = '9.5px system-ui,sans-serif'; x.fillStyle = 'rgba(255,255,255,.38)'; x.textAlign = 'left';
    if (D.real) x.fillText('AlphaFold DB ' + (r.af.acc || '') + ' (CC BY 4.0)' + (D.ct.length ? ' · gold = touching in 3D' : ''), R.x + 10, R.y + R.h - 7);
    if (R.w > 520) { x.textAlign = 'right'; x.fillText('drag to turn · pinch to zoom', R.x + R.w - 8, R.y + R.h - 7); }
  }
  /* the three directions of the cloud, measured on the notes of one 25-letter window (up to a stop):
     average note, average jump between neighbouring notes, spread (standard deviation of the notes) */
  function feats(notes) { const v = []; for (const m of notes) { if (m == null) break; v.push(m); }
    if (!v.length) return null; let j = 0; for (let i = 1; i < v.length; i++) j += Math.abs(v[i] - v[i - 1]);
    const mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length);
    return [mean, v.length > 1 ? j / (v.length - 1) : 0, sd]; }
  function cloudData() {
    if (VIS.cloud) return VIS.cloud;
    const C = ROWS.filter(hasMusic).map(r => ({r, n: feats(r.nn), t: feats(r.nt)})).filter(c => c.n && c.t);
    /* each direction centred on its median and scaled so 90% of the points fall inside the box; the few far ones
       (mostly proteins cut short) are drawn in gently past it, in the same order */
    const med = [], wid = [];
    [0, 1, 2].forEach(k => { const v = C.flatMap(c => [c.n[k], c.t[k]]).sort((a, b) => a - b), q = p => v[Math.min(v.length - 1, Math.floor(p * v.length))];
      med[k] = q(0.5); const d = v.map(z => Math.abs(z - med[k])).sort((a, b) => a - b); wid[k] = Math.max(0.01, d[Math.min(d.length - 1, Math.floor(0.9 * d.length))]); });
    const T = Math.tanh(1);
    const nz = f => f.map((v, k) => Math.tanh((v - med[k]) / wid[k]) / T);
    C.forEach(c => { c.a = nz(c.n); c.b = nz(c.t); c.same = Math.hypot(c.a[0] - c.b[0], c.a[1] - c.b[1], c.a[2] - c.b[2]) < 0.04; });
    return (VIS.cloud = C);
  }
  /* camera: yaw turns around the up axis, pitch tilts; held = last time a hand moved it (auto-turn waits 4 s) */
  const CAM = {yaw: 0.7, pitch: 0.32, zoom: 1, held: 0, ptr: new Map(), pinch: null, moved: 0};
  const clampZ = z => Math.max(0.5, Math.min(4, z));
  function proj(R, v) {
    const cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw), cp = Math.cos(CAM.pitch), sp = Math.sin(CAM.pitch);
    const x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy;
    const y2 = v[1] * cp - z1 * sp, z2 = v[1] * sp + z1 * cp;
    const f = Math.min(R.w, R.h - 44) * 1.15 * CAM.zoom, k = f / (4 - z2);
    return [R.x + R.w / 2 + x1 * k, R.y + 26 + (R.h - 26) / 2 - y2 * k, z2, k / (f / 4)];
  }
  function camStep() {
    if ((CAM.ptr.size && CAM.tgt !== 'chain') || Date.now() - CAM.held < 4000) return;
    const c = RUN && RUN.r && cloudData().find(z => z.r === RUN.r);
    if (c) {   /* turn so the pair now playing faces the viewer */
      const v = [(c.a[0] + c.b[0]) / 2, 0, (c.a[2] + c.b[2]) / 2];
      if (Math.hypot(v[0], v[2]) > 0.15) { let d = -Math.atan2(v[0], v[2]) - CAM.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); CAM.yaw += d * 0.07; return; }
    }
    CAM.yaw += 0.0055;
  }
  function vCloud(x, R, s) {
    const C = cloudData(); if (!C.length) return;
    const small = R.w < 420;
    const K = []; for (let i = 0; i < 8; i++) K.push(proj(R, [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]));
    x.shadowBlur = 0; x.lineWidth = 1; x.strokeStyle = 'rgba(160,190,255,.11)';
    [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([i, j]) => {
      x.beginPath(); x.moveTo(K[i][0], K[i][1]); x.lineTo(K[j][0], K[j][1]); x.stroke(); });
    /* three labelled axes from the low corner */
    x.font = (small ? '9.5px' : '10.5px') + ' system-ui,sans-serif';
    [[1, 'higher average note', '#a9c4ff'], [2, 'bigger jumps', '#b9f0d8'], [4, 'wider spread', '#ffd9a8']].forEach(([j, lab, col]) => {
      x.strokeStyle = col; x.globalAlpha = 0.55; x.lineWidth = 1.4; x.beginPath(); x.moveTo(K[0][0], K[0][1]); x.lineTo(K[j][0], K[j][1]); x.stroke();
      x.globalAlpha = 0.9; x.fillStyle = col; const dx = K[j][0] - K[0][0], dy = K[j][1] - K[0][1], L = Math.hypot(dx, dy) || 1;
      const tx = K[j][0] + dx / L * 8, ty = K[j][1] + dy / L * 8 + 3;
      const t = lab + ' →', tw = x.measureText(t).width, al = dx < -4 ? 'right' : dx > 4 ? 'left' : 'center';
      const lo = R.x + 4 + (al === 'right' ? tw : al === 'center' ? tw / 2 : 0), hi = R.x + R.w - 4 - (al === 'left' ? tw : al === 'center' ? tw / 2 : 0);
      x.textAlign = al; x.fillText(t, Math.max(lo, Math.min(hi, tx)), Math.max(R.y + 44, Math.min(R.y + R.h - 6, ty)));
      x.globalAlpha = 1; });
    /* the points, far ones first; colours add up where they overlap */
    const P3 = C.map(c => ({c, p: proj(R, c.a), q: proj(R, c.b)}));
    P3.sort((u, v) => (u.p[2] + u.q[2]) - (v.p[2] + v.q[2]));
    VIS.pts = [];
    x.globalCompositeOperation = 'lighter';
    const fade = z => 0.45 + 0.45 * Math.max(0, Math.min(1, (z + 1.7) / 3.4));
    P3.forEach(({c, p, q}) => {
      x.shadowBlur = 0; x.strokeStyle = 'rgba(255,255,255,' + (0.1 * fade((p[2] + q[2]) / 2) + 0.04).toFixed(3) + ')'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke();
      const dot = (z, col, rgb) => { const a = fade(z[2]); glow(x, col, 8 * z[3]); x.fillStyle = 'rgba(' + rgb + ',' + a.toFixed(3) + ')';
        x.beginPath(); x.arc(z[0], z[1], (small ? 2.8 : 3.4) * z[3], 0, 7); x.fill(); };
      if (c.same) dot(p, '#b56bff', '181,107,255');
      else { dot(p, '#4c9dff', '76,157,255'); dot(q, '#ff5a4e', '255,90,78'); }
      VIS.pts.push([p[0], p[1], c.r], [q[0], q[1], c.r]); });
    x.globalCompositeOperation = 'source-over';
    /* the gene playing (glows with each note), the selected one, and the one under the pointer */
    const live = s.live && s.cur, beat = live && !s.cur.done && s.cur.m != null ? Math.max(0, 1 - (s.el - s.cur.t) / NOTE_S) : 0;
    [[s.r, true], [VIS.hov !== s.r ? VIS.hov : null, false]].forEach(([rr, main]) => { if (!rr) return; const z = P3.find(u => u.c.r === rr); if (!z) return;
      const pts = [[z.p, 'n'], [z.q, 't']];
      pts.forEach(([pt, ph]) => {
        const on = main && live && s.cur.ph === ph, R0 = 7 * pt[3];
        if (on) { glow(x, '#fff', 18 + 22 * beat); x.fillStyle = 'rgba(255,255,255,' + (0.55 + 0.45 * beat).toFixed(3) + ')'; x.beginPath(); x.arc(pt[0], pt[1], (4 + 4 * beat) * pt[3], 0, 7); x.fill(); }
        glow(x, '#ffd84a', 14); x.strokeStyle = main ? '#ffd84a' : 'rgba(255,255,255,.85)'; x.lineWidth = on ? 2.2 : 1.5;
        x.beginPath(); x.arc(pt[0], pt[1], R0 + (on ? 6 * beat : 0), 0, 7); x.stroke(); });
      x.shadowBlur = 0; x.fillStyle = main ? '#ffd84a' : '#fff'; x.font = '600 11px system-ui,sans-serif';
      const q = z.q, right = q[0] > R.x + R.w - 110; x.textAlign = right ? 'right' : 'left';
      x.fillText(rr.gene + (main && live ? (s.cur.ph === 'n' ? ' · normal' : ' · tumor') : ''), q[0] + (right ? -12 : 12), q[1] - 9); });
    /* title, key and hint */
    x.shadowBlur = 0; x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '600 12px system-ui,sans-serif';
    x.fillText(small ? 'All mutations in 3D' : 'All mutations in 3D: normal vs tumor', R.x + 10, R.y + 16);
    x.font = '600 11px system-ui,sans-serif';
    x.fillStyle = '#4c9dff'; x.fillText('● normal', R.x + 10, R.y + 31); x.fillStyle = '#ff5a4e'; x.fillText('● tumor', R.x + 72, R.y + 31);
    x.fillStyle = '#b56bff'; x.fillText('● same', R.x + 128, R.y + 31);
    x.fillStyle = 'rgba(255,255,255,.4)'; x.font = '10px system-ui,sans-serif'; x.textAlign = 'right';
    if (R.w > 560) x.fillText(RUN && RUN.mode === 'all' ? 'turning to the gene playing' : 'drag to turn · pinch to zoom · tap a point to play', R.x + R.w - 8, R.y + 16);
  }
  function visHit(e, rad) {
    if (in3d(e) !== 'cloud') return null;
    const c = e.currentTarget, b = c.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
    const R = (VIS.rects || []).find(([v, R]) => v === 'cloud' && mx >= R.x && mx <= R.x + R.w && my >= R.y && my <= R.y + R.h);
    if (!R || !VIS.pts) return null; let best = null, bd = (rad || 12) * (rad || 12);
    VIS.pts.forEach(([px, py, r]) => { const d = (px - mx) * (px - mx) + (py - my) * (py - my); if (d < bd) { bd = d; best = r; } });
    return best;
  }
  /* which 3D picture (cloud or chain) is under the pointer, or null */
  function in3d(e) {
    const b = e.currentTarget.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
    const h = (VIS.rects || []).find(([v, R]) => (v === 'cloud' || v === 'chain') && mx >= R.x && mx <= R.x + R.w && my >= R.y && my <= R.y + R.h);
    return h ? h[0] : null;
  }
  const inCloud = e => !!in3d(e);
  const camOf = v => v === 'chain' ? CAMC : CAM;
  function cloudOn() {
    if (!ROOT || !ROOT.isConnected || document.hidden || !/^(cloud|chain|all)$/.test(VIS.view)) return false;
    const c = ROOT.querySelector('.pm-cv'), b = c && c.getBoundingClientRect();
    return !!b && b.width > 0 && b.bottom > 0 && b.top < (window.innerHeight || document.documentElement.clientHeight || 800);
  }
  /* the cloud keeps turning: a timer (not requestAnimationFrame), drawing only while the picture is on screen */
  setInterval(() => { if (!cloudOn()) return; if (VIS.view !== 'chain') camStep();
    if (VIS.view !== 'cloud' && !(CAM.ptr.size && CAM.tgt === 'chain') && Date.now() - CAMC.held > 4000) CAMC.yaw += 0.006;
    if (!RUN) visDraw(); }, 40);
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
      const a = s[i], sil = r.effect === 'silent' && i === r.mark, chg = !sil && ph === 't' && (i >= o.length || a !== o[i]);
      const cls = [chg ? 'chg' : '', sil ? 'dna' : '', cur === i ? 'cur' : ''].filter(Boolean).join(' ');
      const nm = (P.aa && P.aa[a]) || a;
      const tip = nm + ' · ' + noteName(notes[i]) + (sil ? ' · the DNA changed here (' + silentWhy(r) + '): same amino acid' : '');
      h += '<span' + (cls ? ' class="' + cls + '"' : '') + ' title="' + esc(tip) + '">' + esc(a) + '</span>';
      if (a === '*') { ended = true; break; }
    }
    if (ended && ph === 't') for (let i = s.length; i < o.length; i++) h += '<span class="gone" title="no protein after the stop">·</span>';
    return h;
  }
  /* silent: the DNA letter changed but the codon still makes the same amino acid */
  const aaShort = a => ((P.aa && P.aa[a]) || a || '').split(' ')[0];
  function silentWhy(r) {
    const c = (r.dna || '').split('>'), a = r.normal && r.mark != null ? r.normal[r.mark] : '';
    return c.length === 2 ? c[0] + ' → ' + c[1] + ', both ' + aaShort(a) : '';
  }
  function silentTag(r) {
    if (r.effect !== 'silent') return '';
    return '<div class="pm-sil" title="The DNA changed (' + esc(silentWhy(r)) + '), but both codons make the same amino acid, so the protein and the melody stay the same. Turn on the DNA layer to hear the changed letter.">silent: DNA changed, protein didn\'t<span>' + esc(silentWhy(r)) + '</span></div>';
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
      '<div class="pm-bar pm-ctl"><button class="pm-b big" data-act="all" title="Plays every gene in the list, in the order shown, and starts again at the top until you press Stop">▶ Play all</button>' +
        '<button class="pm-b" data-act="loop" title="Repeats one gene until you press Stop. Press ▶ on another row, or a point in the cloud, to loop that one instead" aria-pressed="false">🔁 Loop gene</button>' +
        '<select class="pm-sel" data-act="lwhat" aria-label="What the loop plays"><option value="both">normal then tumor</option><option value="tumor">tumor only</option></select>' +
        '<button class="pm-b stop" data-act="stop">■ Stop</button>' +
        (P.full && (P.full.pieces || []).length ? '<button class="pm-b" data-act="full" title="Go to the recorded pieces">🎧 ' + esc(P.full.title || 'Full pieces') + ' ↓</button>' : '') +
        '<button class="pm-b" data-act="dna" title="A soft second voice under the melody: each amino acid\'s three mRNA letters (A, C, G, U), one low note per letter. A silent change sounds different only here. Starts with the next piece; this browser remembers the choice"></button>' +
        '<button class="pm-b" data-act="snd" title="How the notes are played: Web Audio (made live in the page) or an audio file made from the same notes. If you hear nothing, try the other one; this browser remembers the choice"></button><span class="pm-sep"></span>' +
        '<label class="pm-muted pm-tempo" title="Speed of the notes; a change starts with the next piece">Tempo <input type="range" min="0.5" max="2" step="0.25" data-act="tempo" aria-label="Tempo"><b></b></label></div>' +
      '<div class="pm-bar"><span class="pm-muted">Show</span>' +
        [['all', 'All'], ['changed', 'Protein changed'], ['tracked', P.tracked_label || 'Tracked'], ['flag', '⚑ Flagged']].map(([k, l]) =>
          '<button class="pm-b" data-only="' + k + '">' + esc(l) + '</button>').join('') + '</div>' +
      '<div class="pm-now nfKeep" aria-live="polite"></div><div class="pm-snd nfKeep"></div>' +
      '<div class="pm-vis nfKeep"><div class="pm-bar"><span class="pm-muted">Picture</span>' +
        [['letters', 'Letters'], ['voices', 'Four voices'], ['chain', 'Chain'], ['cloud', 'Cloud of all'], ['all', 'All four']].map(([k, l]) =>
          '<button class="pm-b" data-vis="' + k + '">' + l + '</button>').join('') + '</div>' +
        '<canvas class="pm-cv" aria-label="Picture that follows the music"></canvas><div class="pm-vnote pm-x-note"></div></div>' +
      fullHtml() +
      '<div class="pm-tw"><table class="pm-t"><thead><tr>' +
        '<th class="nos"></th><th data-s="gene">Gene</th><th data-s="pct" title="Share of the tumor sample reads that carry the change">Tumor reads</th>' +
        '<th data-s="eff">Change</th><th class="nos">DNA codon</th><th class="nos">mRNA codon</th><th class="nos">Amino acid</th><th data-s="len" class="pm-hide-n">Protein</th>' +
        '<th class="nos">Normal / tumor, 25 amino acids around the change</th></tr></thead><tbody></tbody></table></div>' +
      '<div class="pm-foot pm-x-foot">' + esc(P.source || '') + '</div>' +
      (P.af_credit ? '<div class="pm-foot pm-x-af">' + esc(P.af_credit) + '</div>' : '');
    root.querySelector('[data-act=all]').onclick = () => { LOOP = false; start(shown().filter(hasMusic), 'all'); };
    root.querySelector('[data-act=stop]').onclick = () => { LOOP = false; fullPause(); stopAll(); };
    fullWire(root);
    root.querySelector('[data-act=loop]').onclick = () => setLoop(!LOOP);
    root.querySelector('[data-act=snd]').onclick = () => {
      V.snd = fileNow() ? 'web' : 'file'; AUTOFILE = ''; save();
      const again = RUN && RUN.rows, m = RUN && RUN.mode, i = RUN ? RUN.idx : 0;
      if (again) start(again.slice(i).concat(again.slice(0, i)), m);   /* the piece playing now, again, the new way */
      sndBtn(); };
    sndBtn(root);
    root.querySelector('[data-act=dna]').onclick = () => { V.dna = !dnaOn(); V.dnaPick = 1; save(); dnaBtn(); };
    dnaBtn(root);
    const lw = root.querySelector('[data-act=lwhat]'); lw.value = V.lwhat === 'tumor' ? 'tumor' : 'both';
    lw.onchange = () => { V.lwhat = lw.value; save(); };
    const tp = root.querySelector('[data-act=tempo]'), tpl = tp.nextElementSibling;
    const tpShow = () => { tpl.textContent = (+tempo().toFixed(2)) + '×'; };
    tp.value = tempo(); tpShow();
    tp.oninput = () => { V.tempo = +tp.value; save(); tpShow(); if (!RUN) { applyTempo(); visDraw(); } };
    root.querySelectorAll('[data-only]').forEach(b => b.onclick = () => { V.only = b.dataset.only; save(); table(); });
    root.querySelectorAll('th[data-s]').forEach(th => th.onclick = () => {
      const s = th.dataset.s; if (V.sort === s) V.dir = -V.dir; else { V.sort = s; V.dir = s === 'gene' || s === 'eff' ? 1 : -1; } save(); table(); });
    root.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => { VIS.view = V.vis = b.dataset.vis; V.visPick = 1; save(); visBtns(); visDraw(); });
    const cv = root.querySelector('.pm-cv');
    /* the cloud: drag turns (a finger turns it sideways; an up-down swipe scrolls the page), two fingers or ctrl + scroll
       zoom, a click or tap on a point plays that gene */
    cv.addEventListener('pointerdown', e => {
      const v3 = in3d(e); if (!v3) return; if (!CAM.ptr.size) CAM.tgt = v3; const T = camOf(CAM.tgt);
      CAM.ptr.set(e.pointerId, [e.clientX, e.clientY]); CAM.moved = 0; T.held = Date.now();
      if (CAM.ptr.size === 2) { const [p, q] = [...CAM.ptr.values()]; CAM.pinch = {d: Math.hypot(p[0] - q[0], p[1] - q[1]), z: T.zoom}; }
      if (e.pointerType !== 'touch') { try { cv.setPointerCapture(e.pointerId); } catch (er) {} } });
    cv.addEventListener('pointermove', e => {
      const prev = CAM.ptr.get(e.pointerId);
      if (prev) {
        const dx = e.clientX - prev[0], dy = e.clientY - prev[1], T = camOf(CAM.tgt); CAM.ptr.set(e.pointerId, [e.clientX, e.clientY]);
        CAM.moved += Math.abs(dx) + Math.abs(dy); T.held = Date.now();
        if (CAM.ptr.size >= 2 && CAM.pinch) { const [p, q] = [...CAM.ptr.values()]; T.zoom = clampZ(CAM.pinch.z * Math.hypot(p[0] - q[0], p[1] - q[1]) / Math.max(1, CAM.pinch.d)); }
        else { T.yaw += dx * 0.01; if (e.pointerType !== 'touch') T.pitch = Math.max(-1.35, Math.min(1.35, T.pitch + dy * 0.01)); }
        if (CAM.moved > 5) cv.style.cursor = 'grabbing';
        if (!RUN) visDraw(); return; }
      if (e.pointerType !== 'mouse') return;
      const r = visHit(e); cv.style.cursor = r ? 'pointer' : inCloud(e) ? 'grab' : '';
      if (r !== VIS.hov) { VIS.hov = r; if (!RUN) visDraw(); } });
    const up = e => {
      if (!CAM.ptr.has(e.pointerId)) return; CAM.ptr.delete(e.pointerId); if (CAM.ptr.size < 2) CAM.pinch = null; camOf(CAM.tgt).held = Date.now();
      cv.style.cursor = '';
      if (e.type === 'pointerup' && CAM.moved < 6 && !CAM.ptr.size) {
        const r = visHit(e, e.pointerType === 'touch' ? 20 : 12);
        if (r) { VIS.hov = r; if (RUN && RUN.mode === 'one' && RUN.r === r) stopAll(); else start([r]); } } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && VIS.hov && !CAM.ptr.size) { VIS.hov = null; if (!RUN) visDraw(); } });
    cv.addEventListener('wheel', e => {
      const v3 = (e.ctrlKey || e.metaKey) && in3d(e); if (!v3) return;   /* a plain scroll scrolls the page */
      const T = camOf(v3); e.preventDefault(); T.zoom = clampZ(T.zoom * Math.exp(-e.deltaY * 0.01)); T.held = Date.now(); if (!RUN) visDraw(); }, {passive: false});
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
        '<td class="pm-eff">' + esc(r.effect) + silentTag(r) + '</td>' +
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
  const fileNow = () => V.snd === 'file' || !!AUTOFILE;
  const dnaOn = () => V.dna === true;
  function dnaBtn(root) {
    root = root || ROOT; const b = root && root.querySelector('[data-act=dna]'); if (!b) return;
    b.textContent = 'DNA layer: ' + (dnaOn() ? 'on' : 'off'); b.classList.toggle('on', dnaOn()); b.setAttribute('aria-pressed', dnaOn() ? 'true' : 'false');
  }
  function sndBtn(root) {
    root = root || ROOT; const b = root && root.querySelector('[data-act=snd]'); if (!b) return;
    const file = fileNow();
    b.textContent = 'Sound: ' + (file ? 'audio file' : 'Web Audio'); b.classList.toggle('on', file);
  }
  function mark() {
    if (!ROOT) return;
    const k = RUN && RUN.r ? RUN.r.k : -1;
    ROOT.querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('play', +tr.dataset.k === k));
    ROOT.querySelectorAll('.pm-play').forEach(b => { const on = +b.dataset.k === k; b.classList.toggle('on', on); b.textContent = on ? '■' : '▶'; });
    const all = ROOT.querySelector('[data-act=all]'); if (all) all.classList.toggle('on', !!(RUN && RUN.mode === 'all'));
    const lp = ROOT.querySelector('[data-act=loop]'); if (lp) { lp.classList.toggle('on', LOOP); lp.setAttribute('aria-pressed', LOOP ? 'true' : 'false'); }
    const st = ROOT.querySelector('[data-act=stop]'); if (st) st.classList.toggle('live', !!RUN || fullOn());
  }
  function follow() {
    if (!ROOT || !RUN || RUN.mode === 'one') return;
    const tr = ROOT.querySelector('tbody tr[data-k="' + RUN.r.k + '"]'), tw = ROOT.querySelector('.pm-tw');
    if (tr && tw) { const top = tr.offsetTop - tw.clientHeight / 2; tw.scrollTo({top: Math.max(0, top), behavior: 'smooth'}); }
  }
  /* how loud the page's own output is right now, 0..1 (null = cannot tell) */
  const BUF = new Float32Array(1024);
  function level() {
    if (!METER) return null;
    try { METER.getFloatTimeDomainData(BUF); } catch (e) { return null; }
    let m = 0; for (let i = 0; i < BUF.length; i++) { const v = Math.abs(BUF[i]); if (v > m) m = v; } return m;
  }
  let LVL = 0, HEARD = 0;
  /* the sound line under "Now playing": a level bar while notes sound, or what is stopping the sound */
  function soundLine() {
    if (!ROOT || !RUN) return;
    const el = ROOT.querySelector('.pm-snd'); if (!el) return;
    let html;
    if (RUN.mute) { html = '<span class="pm-snd-wait">🔈 Playing without sound: the browser waits for a tap or click before it plays sound. Tap anywhere on the page.</span>';
      if (el._h !== html) { el._h = html; el.innerHTML = html; } return; }
    if (FILE) {
      const a = AUD, moving = a && !a.paused && a.currentTime > 0;
      const why = AUTOFILE && V.snd !== 'file' ? ' (switched by itself: ' + esc(AUTOFILE) + ')' : '';
      if (SNDERR) html = '<span class="pm-snd-bad">Sound error: ' + esc(SNDERR) + '</span>';
      else if (!moving && Date.now() - RUN.pat > 900) html = '<span class="pm-snd-bad">🔇 The browser has not started the audio file. Press ▶ again.</span>';
      else html = '🔊 <b>audio file</b>' + why + (moving ? ' · playing ' + a.currentTime.toFixed(1) + ' s · not hearing it? check the volume, the output (headphones, Bluetooth) and that the tab isn\'t muted' : '');
      if (el._h !== html) { el._h = html; el.innerHTML = html; }
      return;
    }
    const st = AC ? AC.state : 'none', lv = level();
    if (lv != null) { LVL = Math.max(lv, LVL * 0.85); if (lv > 0.01) HEARD = Date.now(); }
    if (SNDERR) html = '<span class="pm-snd-bad">Sound error: ' + esc(SNDERR) + '</span>';
    else if (st !== 'running' && Date.now() - RUN.at > 700)
      html = '<span class="pm-snd-bad">🔇 The browser has not started the sound (' + esc(st) + '). Press ▶ again.</span>';
    else if (lv == null) html = '';
    else html = '🔊 <b>Web Audio</b> <span class="pm-meter"><i style="width:' + Math.min(100, Math.round(LVL * 220)) + '%"></i></span> ' +
      (Date.now() - HEARD < 1500 ? 'sound is playing · not hearing it? try <b>Sound: audio file</b>, and check the volume, the output and that the tab isn\'t muted' : '');
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
  }
  function codonHtml(r, ph, i) {
    const c = codonAt(r, ph, i); if (!c) return '';
    return ' · mRNA <b class="pm-cod">' + c.split('').map((b, j) => ph === 't' && 3 * i + j === r.mc ? '<u>' + b + '</u>' : b).join('') + '</b>';
  }
  function paint() {
    if (!ROOT) return;
    const box = ROOT.querySelector('.pm-now'); if (!box) return;
    if (!RUN || !RUN.r) {
      box.innerHTML = '<div class="pm-nh">Press ▶ on a row, or <b>Play all</b> to go through every gene until you press Stop, or <b>🔁 Loop gene</b> to repeat one. Each piece plays the normal protein, a short pause, then the tumor version; the changed note is louder.</div>';
      box.classList.remove('pm-big'); box._key = null; return; }
    const r = RUN.r, c = RUN.cur, ph = c ? c.ph : 'n', i = c && !c.done ? c.i : -1;
    const a = c ? (ph === 'n' ? r.normal : r.tumor)[c.i] : '', nm = a ? ((P.aa && P.aa[a]) || a) : '';
    const key = r.k + ph + i + RUN.mode + RUN.idx + RUN.lap;
    if (box._key === key) return; box._key = key;
    box.classList.add('pm-big');
    const head = RUN.mode === 'all' ? (RUN.idx + 1) + ' of ' + RUN.rows.length + (RUN.lap ? ' (round ' + (RUN.lap + 1) + ')' : '') + ' · plays on until Stop · '
      : RUN.mode === 'loop' ? '🔁 looping' + (V.lwhat === 'tumor' ? ' tumor only' : '') + (RUN.lap ? ' · ' + (RUN.lap + 1) + '×' : '') + ' · ' : '';
    box.innerHTML = '<div class="pm-nh">' + head + 'Now playing <b>' + esc(r.gene) + '</b> ' + esc((r.change || '').replace(/ \(.*\)$/, '')) +
      ' · <b>' + (ph === 'n' ? 'normal' : 'tumor') + '</b>' + (i >= 0 ? ' · ' + esc(nm) + ' → ' + noteName((ph === 'n' ? r.nn : r.nt)[i]) + codonHtml(r, ph, i) : '') + '</div>' +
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
  window.ProteinMusic = {plan, start, stop: stopAll, rows: () => ROWS, run: () => RUN, hooks, loop: setLoop, looping: () => LOOP, cam: CAM, cloud: cloudData, proj, chainCam: CAMC, chain: chainData, chainIdx, ac: () => AC, level, aud: () => AUD, file: () => FILE, renderWav, autoplay: () => autoplay(0), muted: () => !!(RUN && RUN.mute)};
  const saved = store.get('selected', []);
  if (saved.includes(SID) && !sel.includes(SID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
  /* a direct link opens only this panel: <site>/#protein-music (or ?panel=protein-music). A link with a hash also
     keeps the phone start screen closed. */
  function route() {
    if (!/^#protein-?music$/i.test(location.hash) && new URLSearchParams(location.search).get('panel') !== 'protein-music') return;
    if (!(soloLab && soloLab.key === 'id:' + SID)) onlyLab('id:' + SID, [SID], NAME);
    setTimeout(() => { const el = document.querySelector('.cmp[data-id="' + SID + '"]'); if (el) el.scrollIntoView({block: 'start'}); }, 400);
    setTimeout(() => autoplay(0), 600);   /* opened by its own link: start playing, as the standalone page does */
  }
  setTimeout(route, 300); window.addEventListener('hashchange', route);
})();
