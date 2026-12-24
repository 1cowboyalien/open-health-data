/* Radiation dose (its own section in the Library, right after Radiation treatment) of the lab viewer (labs.html). Loaded after
   rt_beam_view.js by make_lab_view.py, only when local/imaging/dose/bodydose.json exists (made outside this repo from a whole-body
   CT, radiation dose files and the recorded doses of each scan). Everything about the patient, including every sentence about
   what a number rests on, comes from BODYDOSE_DATA and the data file, never from this code.
   Panel:
     rdose:body = one 3D model of the whole body (a cloud of points: skin, soft tissue, bone, lungs, a denser set in the head) with
                  every radiation treatment and every scan that uses ionizing radiation added up as a glow. Blue = the lowest dose
                  now in view, white = the highest; the scale re-fits to what is shown. All sources, one group, or one treatment or
                  scan. The dose is counted up to the viewer's locked cursor date (ohd:date); with no lock, up to today. A click on
                  the panel's own strip locks the cursor there, so every other panel follows.
   Data: BODYDOSE_DATA = {file, mb, n, first, last, built}
         data file (fetched once from imaging/<file>, .rtplan.json so the viewer server serves it) =
           {meta: {n, nb, z: {top, bottom, apex, low, hips}, headc: [mm], t0, top_from_gy, top_note, stand_from_gy, stand_note, lesion_note, lesions: [{d: 'YYYY-MM-DD', items: [{n, cc, loops}]}], sub, note, not_drawn, outline_note, peak_keys: [source key], outlines: [{key, est, targets: [{label, peak: {'<keys joined by +>': Gy}, at: [mm], r, loops: [[x,y,z,…mm]]}]}],
                   sources: [{g: tx|ct|pet|nm|xr, d, end?, name, basis, key? | parts: [{k: all|band|head|label|blob|arm, d: mGy, …}]}]},
            pos: base64 int16 (x, y, z in 1/20 mm, n points), lab: base64 uint8 (tissue 0–7 | head 8 | left arm 16 | right arm 32),
            tx: {key: base64 uint16 (dose per point, code c: mGy = 10^((c-1)/65534*8.3-3))}}
         The first nb points are the body, the rest the denser head set (drawn smaller).
   Scale: below a switch-over (about a third of the highest dose shown, rounded) each step is ten times the one before; above it the
   scale runs in even steps and takes the top 40% of the bar, so the highest spots stand apart. Each pixel shows the highest dose
   along its line of sight (maximum blending), so spots inside the head show through.
   The totals are plain sums of absorbed dose: a picture of exposure, not a risk estimate. */
(() => {
  if (typeof BODYDOSE_DATA === 'undefined' || !BODYDOSE_DATA.file) return;
  const ID = 'rdose:body', B = BODYDOSE_DATA;
  const PANEL = {title: 'Radiation dose · Whole body', unit: B.n + ' treatments and scans · all added up on one 3D model', h0: 600};
  const G = {tx: ['Radiation treatment', '#ff7a3d'], ct: ['CT', '#4aa3ff'], pet: ['PET/CT', '#a58bff'], nm: ['Bone and heart scans', '#2fd3a0'], xr: ['X-ray, mammogram, lines', '#a5a39a']};
  const st = Object.assign({grp: 'all', one: -1, spin: true, out: true, lab: true}, store.get('rdose.view', {}));
  const save = () => store.set('rdose.view', st);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const touch = matchMedia('(hover: none)').matches;

  if (!document.getElementById('bdzCss')) { const s = document.createElement('style'); s.id = 'bdzCss'; s.textContent = `
.bdz{font-size:12.5px}
.bdz .leg{color:var(--muted);font-size:12px}
.bdz .lbar{height:14px;border-radius:4px;margin-top:3px;background:linear-gradient(90deg,#1e5bff 0%,#17b6ff 18%,#19d9a0 36%,#b6e11f 52%,#ffd21f 62%,#ff7a1a 70%,#e6141e 77.5%,#ff38c0 79.5%,#ffa6e6 90%,#fff 100%);box-shadow:inset 0 0 0 1px var(--line)}
.bdz .ticks{position:relative;height:18px;font-size:11px;color:var(--ink2)}
.bdz .ticks span{position:absolute;top:2px;transform:translateX(-50%);white-space:nowrap}
.bdz .ticks span.e0{transform:none;color:var(--accent);font-weight:600}.bdz .ticks span.e1{transform:translateX(-100%);font-weight:600;color:var(--ink)}
.bdz .ticks span.kn{font-weight:600;color:var(--ink)}
.bdz .ticks i{position:absolute;top:-14px;width:1px;height:14px;background:rgba(0,0,0,.45)}
.bdz .chips{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}
.bdz .chips button,.bdz .views button{font:inherit;font-size:12px;padding:2px 9px;border-radius:7px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
.bdz .chips button.on{background:var(--ink);color:var(--card);border-color:var(--ink)}
.bdz .main{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:14px}
.bdz .stage{position:relative;border-radius:8px;overflow:hidden;background:#000;color:#e6edf3;min-height:260px}
.bdz .stage canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:pan-y}
.bdz .stage .msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;color:#b8c4d0}
.bdz .stage .tlab{position:absolute;left:0;top:0;font-size:11px;font-weight:600;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000,0 1px 2px #000;pointer-events:none;white-space:nowrap;will-change:transform}
.bdz .stage .hint{position:absolute;left:9px;bottom:7px;font-size:11px;color:#8b98a8;pointer-events:none}
.bdz .stage .zoom{position:absolute;right:8px;top:8px;display:flex;gap:4px}
.bdz .stage .zoom button{background:rgba(27,36,48,.9);color:#e6edf3;border:1px solid #33415a;border-radius:7px;cursor:pointer;font:inherit;min-width:26px;line-height:22px;padding:0 7px}
.bdz .views{display:flex;flex-wrap:wrap;gap:5px 6px;margin-top:8px;align-items:center}
.bdz .views label{margin-left:auto;display:flex;align-items:center;gap:5px;color:var(--muted);cursor:pointer}
.bdz .side .big{font-size:21px;font-weight:600;color:var(--ink)}
.bdz .side .m{color:var(--muted);font-size:12px}
.bdz .side select{width:100%;margin:3px 0 8px;font-size:12px}
.bdz .side .basis{font-size:12px;color:var(--ink2);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px;margin-bottom:10px;min-height:48px}
.bdz .side .row{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--line)}
.bdz .side .row b{font-weight:600;text-align:right}
.bdz .tl{position:relative;height:54px;margin-top:4px;border:1px solid var(--line);border-radius:8px;cursor:pointer;overflow:hidden;background:#111113}
.bdz .tl .t{position:absolute;width:3px;margin-left:-1px;border-radius:1px}
.bdz .tl .cur{position:absolute;top:0;bottom:0;width:2px;background:#fff;z-index:3}
.bdz .tl .shade{position:absolute;top:0;bottom:0;right:0;background:rgba(0,0,0,.6);z-index:2}
.bdz .years{position:relative;height:16px;font-size:11px;color:var(--muted)}.bdz .years span{position:absolute;transform:translateX(-50%)}
.bdz .key{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11.5px;color:var(--ink2);margin-top:2px}
.bdz .key i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
.bdz .note{font-size:12px;color:var(--muted);margin-top:10px;line-height:1.5}.bdz .note b{color:var(--ink2);font-weight:600}
@media (max-width:760px){.bdz .main{grid-template-columns:minmax(0,1fr)}}`; document.head.appendChild(s); }

  /* ---- built once and moved into whichever panel body is current (one WebGL context for the life of the page) ---- */
  let R = null;
  function build() {
    const root = el('div', 'bdz');
    const leg = el('div', 'leg', 'Total dose up to the chosen date. Blue = lowest dose now in view, white = highest.');
    const lbar = el('div', 'lbar'), ticks = el('div', 'ticks'), stretch = el('div', 'leg');
    const chips = el('div', 'chips'), main = el('div', 'main'), left = el('div'), stage = el('div', 'stage'), cv = el('canvas');
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Whole-body radiation dose in 3D');
    const msg = el('div', 'msg', 'Loading the body model' + (B.mb ? ' (' + B.mb + ' MB)…' : '…'));
    const hint = el('div', 'hint', 'Drag to turn · ' + (touch ? 'pinch or + − to zoom · ▲ ▼ to move' : '+ − or ctrl + scroll to zoom · ▲ ▼ or shift + drag to move up and down'));
    const zoom = el('div', 'zoom'), zin = el('button', '', '+'), zout = el('button', '', '−'), pup = el('button', '', '▲'), pdn = el('button', '', '▼');
    pup.title = 'Move the picture up'; pdn.title = 'Move the picture down'; pup.setAttribute('aria-label', 'Move the picture up'); pdn.setAttribute('aria-label', 'Move the picture down');
    zin.title = 'Zoom in'; zout.title = 'Zoom out'; zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out'); zoom.append(zin, zout, pup, pdn);
    stage.append(cv, hint, zoom, msg);
    const views = el('div', 'views'), vb = el('button', '', 'Whole body'), vh = el('button', '', 'Head close-up'), vc = el('button', '', 'Chest close-up'), play = el('button', '', '▶ Play the timeline'), today = el('button', '', 'Up to today');
    today.title = 'Unlock the cursor: count every treatment and scan up to today';
    const spinL = el('label'), spin = el('input'); spin.type = 'checkbox'; spin.checked = !!st.spin; spinL.append(spin, 'turn slowly');
    const outL = el('label'), outC = el('input'); outC.type = 'checkbox'; outC.checked = st.out !== false; outL.append(outC, 'treated areas'); outL.style.display = 'none'; spinL.style.marginLeft = '10px';
    const labL = el('label'), labC = el('input'); labC.type = 'checkbox'; labC.checked = st.lab !== false; labL.append(labC, 'lesion numbers'); labL.style.display = 'none'; labL.style.marginLeft = '10px';
    const soL = el('label'), soC = el('input'); soC.type = 'checkbox'; soC.checked = st.so !== false; soL.append(soC, 'targets stand out'); soL.style.display = 'none'; soL.style.marginLeft = '10px';
    soL.title = 'Colour only the dose above a level named by the data file, so the small high-dose spots stand out from the tissue around them';
    const lesL = el('label'), lesC = el('input'); lesC.type = 'checkbox'; lesC.checked = st.les !== false; lesL.append(lesC, 'lesion shapes'); lesL.style.display = 'none'; lesL.style.marginLeft = '10px';
    const lesEl = el('div', 'm'); lesEl.style.marginBottom = '8px'; lesEl.style.display = 'none';
    labL.title = 'Show or hide the lesion number beside each outlined target (shown once the picture is zoomed in on the head)';
    views.append(vb, vh, vc, play, today, outL, lesL, labL, soL, spinL); left.append(stage, views);
    const side = el('div', 'side'), dateEl = el('div', 'big'), countEl = el('div', 'm'), one = el('select'), basis = el('div', 'basis');
    one.setAttribute('aria-label', 'Show one treatment or scan'); countEl.style.marginBottom = '8px';
    const AN = ['Head and neck', 'Chest', 'Belly and pelvis', 'Thighs', 'Arms (raised, as scanned)'], ANAME = ['head or neck', 'chest', 'belly or pelvis', 'thigh', 'arm'];
    const aEl = AN.map(n => { const r = el('div', 'row'), b = el('b'); r.append(el('span', '', n), b); return [r, b]; });
    const hotR = el('div', 'row'), hot = el('b'); hotR.style.cssText = 'border:0;margin-top:4px'; hotR.append(el('span', '', 'Hottest point'), hot);
    side.append(el('div', 'm', 'Dose counted up to'), dateEl, countEl, lesEl, el('div', 'm', 'Show one treatment or scan'), one, basis, el('div', 'm', 'By area: typical · highest point'), ...aEl.map(a => a[0]), hotR);
    main.append(left, side);
    const tlLab = el('div', 'leg', 'Click the strip to lock the date here and on every chart. Top row: treatment courses; bottom row: scans.'); tlLab.style.marginTop = '10px';
    const tl = el('div', 'tl'), cur = el('div', 'cur'), shade = el('div', 'shade'), years = el('div', 'years'), key = el('div', 'key'), note = el('div', 'note');
    tl.append(cur, shade);
    root.append(leg, lbar, ticks, stretch, chips, main, tlLab, tl, years, key, note);
    R = {root, stage};

    const D = s => new Date(s + 'T12:00:00').getTime();
    const b2a = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
    const fmt = v => v <= 0 ? 'none' : v < 0.01 ? '<0.01 mGy' : v < 1 ? v.toPrecision(2) + ' mGy' : v < 100 ? v.toFixed(1) + ' mGy' : v < 1000 ? Math.round(v) + ' mGy' : (v / 1000).toFixed(v < 1e5 ? 1 : 0) + ' Gy';
    const fail = t => { msg.textContent = t; msg.style.display = ''; };

    fetch('imaging/' + B.file).then(r => { if (!r.ok) throw 0; return r.json(); }).then(start).catch(e => { console.error(e); fail('The body model could not be loaded.'); R = null; });

    function start(DATA) {
      const M = DATA.meta, N = M.n;
      const pi = b2a(DATA.pos, Int16Array), lab = b2a(DATA.lab, Uint8Array);
      const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { X[i] = pi[3 * i] / 20; Y[i] = pi[3 * i + 1] / 20; Z[i] = pi[3 * i + 2] / 20; pos[3 * i] = X[i]; pos[3 * i + 1] = Y[i]; pos[3 * i + 2] = Z[i]; }
      const TXD = {}; for (const k in DATA.tx) { const c = b2a(DATA.tx[k], Uint16Array), a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = Math.pow(10, (c[i] - 1) / 65534 * 8.3 - 3); TXD[k] = a; }
      const S = M.sources.map(s => Object.assign({}, s, {t: D(s.d), e: s.end ? D(s.end) : null, cache: null}));
      const T0 = D(M.t0 || B.first), T1 = Math.max(Date.now(), D(B.last) + 864e5);
      /* one source's dose at every point (mGy): a stored array for treatments, simple shapes for scans */
      function arr(s) { if (s.cache) return s.cache; if (s.key) return s.cache = TXD[s.key]; const a = new Float32Array(N);
        for (const p of s.parts) {
          if (p.k === 'all') for (let i = 0; i < N; i++) a[i] += p.d;
          else if (p.k === 'band') for (let i = 0; i < N; i++) { const z = Z[i], q = z < p.z0 ? p.z0 - z : z > p.z1 ? z - p.z1 : 0; a[i] += q ? p.d * 0.05 * Math.exp(-q / 60) : p.d; }
          else if (p.k === 'head') for (let i = 0; i < N; i++) { const z = Z[i]; a[i] += ((lab[i] & 8) && z >= p.z0) ? p.d : p.d * 0.05 * Math.exp(-Math.max(0, p.z0 - z) / 60); }
          else if (p.k === 'label') for (let i = 0; i < N; i++) { if ((lab[i] & 7) === p.l) a[i] += p.d; }
          else if (p.k === 'blob') { const c = p.c, r2 = 2 * p.r * p.r; for (let i = 0; i < N; i++) { const q = (X[i] - c[0]) ** 2 + (Y[i] - c[1]) ** 2 + (Z[i] - c[2]) ** 2; if (q < r2 * 9) a[i] += p.d * Math.exp(-q / r2); } }
          else if (p.k === 'arm') { const bit = p.side === 'L' ? 16 : 32; for (let i = 0; i < N; i++) a[i] += (lab[i] & bit) ? p.d : p.d * 0.01; }
        } return s.cache = a; }
      const area = new Uint8Array(N); for (let i = 0; i < N; i++) { const l = lab[i], z = Z[i]; area[i] = (l & 8) ? 0 : (l & 48) ? 4 : z > M.z.apex + 25 ? 0 : z >= M.z.low ? 1 : z >= M.z.hips - 60 ? 2 : 3; }
      if (st.one >= S.length) st.one = -1; if (st.grp !== 'all' && !G[st.grp]) st.grp = 'all';
      let T = T1, playing = null; const tot = new Float32Array(N), ld = new Float32Array(N);
      const lockNow = () => { const t = typeof window.lockT === 'function' ? window.lockT() : null; return t == null ? T1 : Math.min(T1, t); };
      T = lockNow();

      [['all', 'All sources']].concat(Object.keys(G).filter(g => S.some(s => s.g === g)).map(k => [k, G[k][0]])).forEach(c => { const b = el('button', '', c[1]); b.dataset.g = c[0]; b.onclick = () => { st.grp = c[0]; st.one = -1; one.value = '-1'; save(); sync(); }; chips.appendChild(b); });
      const o0 = el('option', '', 'All in the group chosen above'); o0.value = '-1'; one.appendChild(o0);
      Object.keys(G).forEach(g => { const og = document.createElement('optgroup'); og.label = G[g][0]; S.forEach((s, i) => { if (s.g !== g) return; const o = el('option', '', s.d + ' · ' + s.name); o.value = i; og.appendChild(o); }); if (og.children.length) one.appendChild(og); });
      one.value = String(st.one); one.onchange = () => { st.one = +one.value; save(); sync(); };
      const pc = t => Math.max(0, Math.min(100, (t - T0) / (T1 - T0) * 100));
      const marks = S.map(s => { const d = el('div', 't'); d.title = s.d + ' ' + s.name; d.style.background = (G[s.g] || G.xr)[1]; d.style.left = pc(s.t) + '%';
        if (s.g === 'tx') { d.style.top = '6px'; d.style.height = '18px'; d.style.width = 'max(5px,' + (pc(s.e || s.t) - pc(s.t)) + '%)'; d.style.marginLeft = '0'; } else { d.style.top = '30px'; d.style.height = '18px'; } tl.appendChild(d); return d; });
      for (let y = new Date(T0).getFullYear() + 1; y <= new Date(T1).getFullYear(); y++) { const e = el('span', '', y); e.style.left = pc(D(y + '-01-01')) + '%'; years.appendChild(e); }
      Object.keys(G).forEach(k => { if (!S.some(s => s.g === k)) return; const sp = el('span'), i = el('i'); i.style.background = G[k][1]; sp.append(i, G[k][0]); key.appendChild(sp); });
      note.append(el('b', '', 'What each part rests on. '), (M.sub ? M.sub + ' ' : '') + (M.note || '') + ' ');
      if (M.outline_note) note.append(el('b', '', 'Outlines. '), M.outline_note + ' ');
      if (M.not_drawn) note.append(el('b', '', 'Not drawn: '), M.not_drawn + '. ');
      note.append('MRI, ultrasound and echo use no ionizing radiation. Treatment dose and scan dose are added as plain absorbed dose: a picture of exposure, not a risk estimate.');
      const stopPlay = () => { if (playing) { clearTimeout(playing); playing = null; play.textContent = '▶ Play the timeline'; } };
      tl.onclick = e => { stopPlay(); const r = tl.getBoundingClientRect(), t = T0 + (T1 - T0) * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        if (typeof window.setLock === 'function') window.setLock(t); else { T = t; sync(); } };
      today.onclick = () => { stopPlay(); if (typeof window.setLock === 'function' && window.lockT() != null) window.setLock(null); else { T = T1; sync(); } };
      play.onclick = () => { if (playing) { stopPlay(); T = lockNow(); sync(); return; }
        const t0 = performance.now(); play.textContent = '■ Stop'; const step = () => { const f = Math.min(1, (performance.now() - t0) / 24000); T = T0 + (T1 - T0) * f; sync(); if (f < 1) playing = setTimeout(step, 50); else { playing = null; play.textContent = '▶ Play the timeline'; } }; playing = setTimeout(step, 0); };
      document.addEventListener('ohd:date', e => { if (playing) return; const t = e.detail && e.detail.t; T = t == null ? T1 : Math.min(T1, t); if (root.isConnected) sync(); else stale = true; });
      let stale = false, lmin = 0, lmax = 1, bLd = null;
      R.fresh = () => { chipsOn(); one.value = String(st.one); if (stale || true) { if (!playing) T = lockNow(); sync(); stale = false; } };
      R.setGrp = g => { st.grp = g; st.one = -1; one.value = '-1'; save(); if (root.isConnected) sync(); };
      const chipsOn = () => chips.querySelectorAll('button').forEach(b => b.classList.toggle('on', st.one < 0 && b.dataset.g === st.grp));

      function sync() {
        chipsOn(); tot.fill(0); let n = 0, m = 0; const single = st.one, grp = st.grp;
        S.forEach((s, i) => { const inF = single >= 0 ? i === single : (grp === 'all' || s.g === grp); marks[i].style.opacity = inF ? 1 : 0.18; if (!inF) return; m++; if (T < s.t) return; n++;
          const fr = s.e ? Math.min(1, Math.max(0.03, (T - s.t) / (s.e - s.t))) : 1, a = arr(s); for (let k = 0; k < N; k++) tot[k] += a[k] * fr; });
        let mn = Infinity, mx = 0, im = -1; const amax = [0, 0, 0, 0, 0], bins = [[], [], [], [], []];
        for (let k = 0; k < N; k++) { const v = tot[k]; if (v > 0) { if (v < mn) mn = v; if (v > mx) { mx = v; im = k; } } const a = area[k]; if (v > amax[a]) amax[a] = v; if (k % 7 === 0) bins[a].push(v); }
        if (mx <= 0) { mn = 1; mx = 10; } if (mx / mn < 1.5) mn = mx / 1.5; lmin = Math.log10(mn); lmax = Math.log10(mx);
        /* the switch-over from "ten times per step" to even steps: about a third of the highest dose, rounded to 1, 2, 3 or 5 */
        const e10 = Math.pow(10, Math.floor(Math.log10(0.3 * mx))), mm = 0.3 * mx / e10; let knee = (mm < 1.5 ? 1 : mm < 2.5 ? 2 : mm < 4 ? 3 : mm < 7.5 ? 5 : 10) * e10, KF = 0.6; if (knee <= mn * 1.2 || knee >= mx * 0.9) { knee = mn; KF = 0; }
        /* a second switch-over named by the data file (meta.top_from_gy): everything above it gets the pink-to-white end of the scale */
        const TOPF = 0.785; let k2 = M.top_from_gy ? M.top_from_gy * 1000 : 0; if (!KF || k2 < knee * 1.15 || k2 > mx * 0.97) k2 = 0;
        /* "targets stand out": colours start at a level named by the data file (meta.stand_from_gy); everything at or below it is the lowest blue */
        const SF = soC.checked && M.stand_from_gy ? M.stand_from_gy * 1000 : 0, SO = SF > mn && SF < mx * 0.9;
        if (SO && (k2 < SF * 1.15 || k2 > mx * 0.97)) k2 = M.top_from_gy && M.top_from_gy * 1000 > SF * 1.15 && M.top_from_gy * 1000 < mx * 0.97 ? M.top_from_gy * 1000 : 0;
        const lk = Math.log10(knee), posf = SO ? (v => v <= SF ? 0 : !k2 ? (v - SF) / (mx - SF) : v <= k2 ? TOPF * (v - SF) / (k2 - SF) : TOPF + (1 - TOPF) * (v - k2) / (mx - k2)) : v => v <= knee ? (KF ? KF * (Math.log10(v) - lmin) / (lk - lmin) : 0) : !k2 ? KF + (1 - KF) * (v - knee) / (mx - knee) : v <= k2 ? KF + (TOPF - KF) * (v - knee) / (k2 - knee) : TOPF + (1 - TOPF) * (v - k2) / (mx - k2);
        for (let k = 0; k < N; k++) { const v = tot[k]; ld[k] = v > 0 ? Math.max(0, Math.min(1, posf(v))) : -100; }
        aEl.forEach((a, i) => { const b = bins[i].sort((p, q) => p - q); a[1].textContent = amax[i] > 0 ? fmt(b[b.length >> 1]) + ' · ' + fmt(amax[i]) : 'none'; });
        hot.textContent = im < 0 || n === 0 ? 'none' : fmt(mx) + ', ' + ANAME[area[im]];
        dateEl.textContent = new Date(T).toLocaleDateString('en-US', {year: 'numeric', month: 'short', day: 'numeric'}) + (T >= T1 ? ' (today)' : '');
        countEl.textContent = n + ' of ' + m + ' selected treatments and scans counted';
        lesCap(); cur.style.left = pc(T) + '%'; shade.style.left = pc(T) + '%';
        basis.textContent = '';
        if (single >= 0) { const s = S[single]; basis.append(el('b', '', s.name), el('br'), s.d + (s.end ? ' to ' + s.end : ''), el('br'), s.basis || ''); }
        else basis.textContent = grp === 'all' ? 'Everything added together. Pick a group or one item to see what its numbers rest on.' : 'All ' + G[grp][0].toLowerCase() + ' added together.';
        ticks.textContent = '';
        const tk = (v, c, left) => { const f = left != null ? left : posf(v); if (left == null) { const i = el('i'); i.style.left = f * 100 + '%'; ticks.appendChild(i); } const sp = el('span', c || '', fmt(v)); sp.style.left = f * 100 + '%'; ticks.appendChild(sp); };
        if (n === 0) { stretch.textContent = 'Nothing in this selection had happened yet on this date.'; }
        else if (SO) { const s0 = el('span', 'e0', '\u2264 ' + fmt(SF)); s0.style.left = '0%'; ticks.appendChild(s0); tk(mx, 'e1', 1);
          const sp = (mx - SF) / 3.2, es = Math.pow(10, Math.floor(Math.log10(sp))), ms = sp / es, stp = (ms < 1.5 ? 1 : ms < 3.5 ? 2 : ms < 7.5 ? 5 : 10) * es;
          if (k2) tk(k2, 'kn'); for (let v = Math.ceil(SF / stp + 0.3) * stp; v < mx; v += stp) { const f = posf(v); if (f > 0.09 && f < 0.92 && !(k2 && Math.abs(f - TOPF) < 0.06)) tk(v); }
          stretch.textContent = (M.stand_note || 'Colours show only the dose above ' + fmt(SF) + '; everything at or below it is the lowest blue.') + (k2 && M.top_note ? ' ' + M.top_note : ''); }
        else { tk(mn, 'e0', 0); tk(mx, 'e1', 1);
          if (KF) { for (let p = Math.ceil(lmin); p < lk - 0.25; p++) { if (posf(Math.pow(10, p)) > 0.09) tk(Math.pow(10, p)); } tk(knee, 'kn'); }
          const sp = (mx - knee) / 3.2, es = Math.pow(10, Math.floor(Math.log10(sp))), ms = sp / es, stp = (ms < 1.5 ? 1 : ms < 3.5 ? 2 : ms < 7.5 ? 5 : 10) * es;
          if (k2) tk(k2, 'kn'); for (let v = knee + stp; v < mx; v += stp) { const f = posf(v); if (f > 0.09 && f < 0.92 && !(k2 && Math.abs(f - TOPF) < 0.06)) tk(v); }
          stretch.textContent = KF ? 'Below ' + fmt(knee) + ' each step is ten times the one before; above it the scale runs in even steps, so the highest spots stand apart.' + (k2 ? ' ' + (M.top_note || 'Above ' + fmt(k2) + ' the scale turns pink, then white.') : '') : 'This range is narrow, so the scale runs in even steps.'; }
        if (gl && bLd) { gl.bindBuffer(gl.ARRAY_BUFFER, bLd); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ld); }
      }

      const gl = cv.getContext('webgl2', {antialias: false});
      if (!gl) { fail('This browser has no WebGL2, so the model cannot be drawn. The numbers at the side still work.'); sync(); return; }
      msg.style.display = 'none';
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
      const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return p; };
      /* pass 1: every point as a round sprite, kept by maximum (red = position on the scale, green = faint body and bone shading) */
      const P1 = prog(`#version 300 es
in vec3 aPos;in float aLd;in float aLab;uniform vec3 uC;uniform vec2 uRot;uniform float uZoom;uniform vec2 uView;out float vT;out float vG;
void main(){vec3 p=aPos-uC;float c=cos(uRot.x),s=sin(uRot.x);float x=p.x*c+p.y*s,y=-p.x*s+p.y*c;c=cos(uRot.y);s=sin(uRot.y);float z=p.z*c-y*s;y=p.z*s+y*c;
gl_Position=vec4(x*uZoom*2./uView.x,z*uZoom*2./uView.y,0.,1.);float tis=mod(aLab,8.);bool nat=aLab>=64.;
gl_PointSize=max(2.,(nat?2.6:6.2)*uZoom);vT=aLd<-50.?0.:0.03+0.97*clamp(aLd,0.,1.);
vG=(tis==2.?.95:tis==3.?.12:.38)*(.3+.7*clamp(.5-y/520.,0.,1.));}`, `#version 300 es
precision highp float;in float vT;in float vG;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float f=1.-.45*r;o=vec4(vT*f,vG*f,0.,1.);}`);
      /* pass 2: colour ramp, the faint body where there is no dose, and a small glow around the very top of the scale */
      const P2 = prog(`#version 300 es
in vec2 aQ;out vec2 uv;void main(){uv=aQ*.5+.5;gl_Position=vec4(aQ,0.,1.);}`, `#version 300 es
precision highp float;in vec2 uv;uniform sampler2D uT;uniform vec2 uPx;out vec4 o;
vec3 ramp(float t){const int n=10;float st[10]=float[10](0.,.18,.36,.52,.62,.70,.775,.795,.90,1.);
vec3 c[10]=vec3[10](vec3(.118,.357,1.),vec3(.09,.714,1.),vec3(.098,.851,.627),vec3(.714,.882,.122),vec3(1.,.824,.122),vec3(1.,.478,.102),vec3(.902,.078,.118),vec3(1.,.22,.753),vec3(1.,.65,.9),vec3(1.));
for(int i=1;i<n;i++)if(t<=st[i])return mix(c[i-1],c[i],(t-st[i-1])/(st[i]-st[i-1]));return c[9];}
void main(){vec4 s=texture(uT,uv);float t=s.r;vec3 col=t>.012?ramp((t-.03)/.97)*(.6+.4*t):vec3(0.);
col+=vec3(.42,.52,.72)*s.g*.3*(1.-smoothstep(0.,.2,t));float g=0.;
for(int i=0;i<16;i++){float a=float(i)*.3927;float r=(mod(float(i),2.)==0.?3.:7.);g+=max(0.,texture(uT,uv+vec2(cos(a),sin(a))*r*uPx).r-.86);}
col+=vec3(1.,.93,.86)*g*.16;o=vec4(col,1.);}`);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const buf = (d, loc, sz, usage) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, usage || gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, 0, 0); return b; };
      buf(pos, gl.getAttribLocation(P1, 'aPos'), 3);
      const lf = new Float32Array(N); for (let i = 0; i < N; i++) lf[i] = lab[i] + (i >= M.nb ? 64 : 0); buf(lf, gl.getAttribLocation(P1, 'aLab'), 1);
      bLd = buf(ld, gl.getAttribLocation(P1, 'aLd'), 1, gl.DYNAMIC_DRAW);
      const vq = gl.createVertexArray(); gl.bindVertexArray(vq); buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.getAttribLocation(P2, 'aQ'), 2);
      const tex = gl.createTexture(), fbo = gl.createFramebuffer(); let W = 0, Hh = 0;
      function size() { const d = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d); if (!w || !h) return false; if (w === W && h === Hh) return true; W = w; Hh = h; cv.width = w; cv.height = h;
        gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return true; }
      const len = M.z.top - M.z.bottom;
      const V = {body: {c: [0, 0, (M.z.top + M.z.bottom) / 2], mm: len + 50}, head: {c: M.headc, mm: 270}, chest: {c: [0, 0, (M.z.apex + M.z.low) / 2 + 20], mm: 430}};
      const cam = {c: V.body.c.slice(), mm: V.body.mm, yaw: 0.45, pitch: 0.05}; let goal = null;
      const go = k => { goal = {c: V[k].c.slice(), mm: V[k].mm}; }; vb.onclick = () => go('body'); vh.onclick = () => go('head'); vc.onclick = () => go('chest');
      const zoomBy = f => { goal = null; cam.mm = Math.max(60, Math.min(1400, cam.mm * f)); }; zin.onclick = () => zoomBy(0.8); zout.onclick = () => zoomBy(1.25);
      /* move the picture up or down: px = screen pixels, positive = picture goes down */
      const shiftBy = px => { goal = null; const h = cv.clientHeight || 1; cam.c[2] = Math.max(M.z.bottom, Math.min(M.z.top, cam.c[2] + px * cam.mm / h)); };
      pup.onclick = () => shiftBy(-0.15 * (cv.clientHeight || 1)); pdn.onclick = () => shiftBy(0.15 * (cv.clientHeight || 1));
      spin.onchange = () => { st.spin = spin.checked; save(); };
      const ptr = new Map(); let pinch = 0;
      cv.oncontextmenu = e => e.preventDefault();
      cv.onpointerdown = e => { ptr.set(e.pointerId, [e.clientX, e.clientY, e.shiftKey || e.button === 2]); cv.setPointerCapture(e.pointerId); if (spin.checked) { spin.checked = st.spin = false; save(); } pinch = 0; };
      cv.onpointermove = e => { const p = ptr.get(e.pointerId); if (!p) return;
        if (ptr.size === 1 && p[2]) shiftBy(e.clientY - p[1]);
        else if (ptr.size === 1) { cam.yaw += (e.clientX - p[0]) * 0.01; cam.pitch = Math.max(-1.3, Math.min(1.3, cam.pitch + (e.clientY - p[1]) * 0.01)); }
        ptr.set(e.pointerId, [e.clientX, e.clientY, p[2]]);
        if (ptr.size === 2) { const a = [...ptr.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (pinch && d) zoomBy(pinch / d); pinch = d; } };
      cv.onpointerup = cv.onpointercancel = e => { ptr.delete(e.pointerId); pinch = 0; };
      cv.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.0015)); }, {passive: false});
      cv.ondblclick = () => { go('body'); cam.pitch = 0.05; };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) spin.checked = false;
      let vis = true; if (window.IntersectionObserver) new IntersectionObserver(es => { vis = es[es.length - 1].isIntersecting; }).observe(stage);
      /* outlines of treated areas: line loops from the data file, drawn over the finished picture (dark edge, then white) */
      const OL = [], LS = []; let olBuf = null, vol = null;
      const lesNow = () => { let r = null; for (const e of LS) { if (e.t <= T) r = e; else break; } return r; };
      const lesCap = () => { const e = lesC.checked && LS.length ? lesNow() : null; lesEl.style.display = lesC.checked && LS.length ? '' : 'none';
        lesEl.textContent = e ? 'Lesion shapes (green): ' + e.n + ' outlined on the scan of ' + new Date(e.t).toLocaleDateString('en-US', {year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'}) : 'Lesion shapes: no outlined scan yet on this date'; };
      { const seg = [];
        (M.outlines || []).forEach(o => { const si = S.findIndex(s => s.key === o.key); if (si < 0) return; const first = seg.length / 3;
          (o.targets || []).forEach(t => (t.loops || []).forEach(l => { const n = l.length / 3; for (let j = 0; j < n; j++) { if (o.est && j % 5 > 2) continue; const k = (j + 1) % n; seg.push(l[3 * j], l[3 * j + 1], l[3 * j + 2], l[3 * k], l[3 * k + 1], l[3 * k + 2]); } }));
          if (seg.length / 3 > first) OL.push({si, first, count: seg.length / 3 - first}); });
        /* the lesions themselves (meta.lesions: one entry per scan date, line loops per lesion); the entry on or before the date shown is drawn */
        (M.lesions || []).forEach(e => { const t = Date.parse(e.d + 'T00:00:00Z'), first = seg.length / 3; if (isNaN(t)) return;
          (e.items || []).forEach(it => (it.loops || []).forEach(l => { const n = l.length / 3; for (let j = 0; j < n; j++) { const k = (j + 1) % n; seg.push(l[3 * j], l[3 * j + 1], l[3 * j + 2], l[3 * k], l[3 * k + 1], l[3 * k + 2]); } }));
          if (seg.length / 3 > first) LS.push({t, d: e.d, first, count: seg.length / 3 - first, n: (e.items || []).length}); });
        LS.sort((a, b) => a.t - b.t);
        if (LS.length) { lesL.style.display = ''; if (M.lesion_note) lesL.title = M.lesion_note; lesC.onchange = () => { st.les = lesC.checked; save(); lesCap(); }; }
        if (seg.length) { vol = gl.createVertexArray(); gl.bindVertexArray(vol); olBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, olBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(seg), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); }
        if (OL.length) {
          outL.style.display = ''; if (M.outline_note) outL.title = M.outline_note; outC.onchange = () => { st.out = outC.checked; save(); }; } }
      /* lesion numbers beside the targets: text from the data file, placed over the picture each frame */
      const TL = []; (M.outlines || []).forEach(o => { const si = S.findIndex(s => s.key === o.key); if (si < 0) return; (o.targets || []).forEach(t => { if (!t.label || !t.at) return; const d = el('div', 'tlab', t.label); d.style.display = 'none'; stage.appendChild(d); TL.push({si, at: t.at, r: t.r || 0, d, label: t.label, peak: t.peak || null, pk: ''}); }); });
      const PK = (M.peak_keys || []).map(k => [k, S.findIndex(s => s.key === k)]).filter(a => a[1] >= 0);   // courses the labels' highest-dose numbers are split by
      if (M.stand_from_gy) { soL.style.display = ''; soC.onchange = () => { st.so = soC.checked; save(); sync(); }; }
      if (TL.length) { labL.style.display = ''; labC.onchange = () => { st.lab = labC.checked; save(); }; }
      function placeLabels() { if (!TL.length) return; const w = cv.clientWidth, h = cv.clientHeight, z = h / cam.mm, on = labC.checked && z >= 1, cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), used = [], pk = on ? PK.filter(a => olShown({si: a[1]})).map(a => a[0]).join('+') : '';
        for (const t of TL) { let show = on && olShown(t), X = 0, Y = 0;
          if (show && t.peak && t.pk !== pk) { t.pk = pk; const v = t.peak[pk]; t.d.textContent = v == null ? t.label : t.label + ' · ' + (v >= 10 ? Math.round(v) : v) + ' Gy'; }
          if (show) { const tw = t.d.textContent.length * 6.4 + 6, px = t.at[0] - cam.c[0], py = t.at[1] - cam.c[1], pz = t.at[2] - cam.c[2], x = px * cy + py * sy, y = -px * sy + py * cy, zz = pz * cp - y * sp;
            X = w / 2 + x * z + t.r * z * 0.75 + 4; Y = h / 2 - zz * z - t.r * z * 0.75 - 15;
            show = X > 2 && Y > 2 && X < w - 30 && Y < h - 14 && !used.some(u => (X < u[0] + u[3] && u[0] < X + tw && Math.abs(u[1] - Y) < 13) || (u[2] === t.d.textContent && Math.hypot(u[0] - X, u[1] - Y) < 90)); if (show) used.push([X, Y, t.d.textContent, tw]); }
          t.d.style.display = show ? '' : 'none'; if (show) t.d.style.transform = 'translate(' + X.toFixed(1) + 'px,' + Y.toFixed(1) + 'px)'; } }
      const P3 = prog(`#version 300 es
layout(location=0) in vec3 aPos;uniform vec3 uC;uniform vec2 uRot;uniform float uZoom;uniform vec2 uView;uniform vec2 uOff;
void main(){vec3 p=aPos-uC;float c=cos(uRot.x),s=sin(uRot.x);float x=p.x*c+p.y*s,y=-p.x*s+p.y*c;c=cos(uRot.y);s=sin(uRot.y);float z=p.z*c-y*s;
gl_Position=vec4((x*uZoom+uOff.x)*2./uView.x,(z*uZoom+uOff.y)*2./uView.y,0.,1.);}`, `#version 300 es
precision mediump float;uniform vec4 uCol;out vec4 o;void main(){o=uCol;}`);
      const U3 = n => gl.getUniformLocation(P3, n), u3 = {C: U3('uC'), R: U3('uRot'), Z: U3('uZoom'), V: U3('uView'), O: U3('uOff'), K: U3('uCol')};
      const olShown = o => { const s = S[o.si]; return (st.one >= 0 ? o.si === st.one : (st.grp === 'all' || s.g === st.grp)) && T >= s.t; };
      function drawOutlines() { const on = outC.checked ? OL.filter(olShown) : [], le = lesC.checked ? lesNow() : null; if (!on.length && !le) return;
        gl.useProgram(P3); gl.bindVertexArray(vol); gl.uniform3fv(u3.C, cam.c); gl.uniform2f(u3.R, cam.yaw, cam.pitch); gl.uniform1f(u3.Z, Hh / cam.mm); gl.uniform2f(u3.V, W, Hh);
        const px = Math.max(1, Math.round(window.devicePixelRatio || 1));
        const pass = (offs, col) => { gl.uniform4fv(u3.K, col); for (const f of offs) { gl.uniform2f(u3.O, f[0] * px, f[1] * px); for (const o of on) gl.drawArrays(gl.LINES, o.first, o.count); } };
        if (on.length) pass([[-1, -1], [2, -1], [-1, 2], [2, 2], [-1, 0.5], [2, 0.5], [0.5, -1], [0.5, 2]], [0, 0, 0, 1]); if (on.length) pass([[0, 0], [1, 0], [0, 1], [1, 1]], [1, 1, 1, 1]);
        if (le) { const pl = (offs, col) => { gl.uniform4fv(u3.K, col); for (const f of offs) { gl.uniform2f(u3.O, f[0] * px, f[1] * px); gl.drawArrays(gl.LINES, le.first, le.count); } };
          pl([[-1, 0], [1, 0], [0, -1], [0, 1]], [0, 0, 0, 1]); pl([[0, 0], [0.5, 0.5]], [0.22, 1, 0.42, 1]); } }
      const U = n => gl.getUniformLocation(P1, n), uC = U('uC'), uRot = U('uRot'), uZoom = U('uZoom'), uView = U('uView'), uT = gl.getUniformLocation(P2, 'uT'), uPx = gl.getUniformLocation(P2, 'uPx');
      function frame() { requestAnimationFrame(frame); if (!vis || !root.isConnected || !size()) return; if (spin.checked) cam.yaw += 0.005;
        if (goal) { let d = 0; for (let i = 0; i < 3; i++) { cam.c[i] += (goal.c[i] - cam.c[i]) * 0.12; d += Math.abs(goal.c[i] - cam.c[i]); } cam.mm += (goal.mm - cam.mm) * 0.12; if (d < 0.5 && Math.abs(goal.mm - cam.mm) < 1) goal = null; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(P1); gl.bindVertexArray(vao); gl.uniform3fv(uC, cam.c); gl.uniform2f(uRot, cam.yaw, cam.pitch); gl.uniform1f(uZoom, Hh / cam.mm); gl.uniform2f(uView, W, Hh);
        gl.drawArrays(gl.POINTS, 0, N);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, Hh); gl.disable(gl.BLEND); gl.useProgram(P2); gl.bindVertexArray(vq); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(uT, 0); gl.uniform2f(uPx, 1 / W, 1 / Hh); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); drawOutlines(); placeLabels(); }
      R.test = {cam, go, shiftBy, S, frame, OL, olShown, TL, LS, lesNow, get T() { return T; }};   // for checks from the console
      sync(); requestAnimationFrame(frame);
    }
    return R;
  }
  function mount(body, h) {
    if (!R) build();
    body.innerHTML = ''; R.stage.style.height = Math.max(260, h) + 'px'; body.appendChild(R.root); if (R.fresh) R.fresh();
  }
  window.__bodyDose = () => R;

  /* ================= plug into the viewer's hooks (after rt_beam_view.js) ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID; let BODY = null;
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANEL.title : o.title(id);
  MRD.unit = id => mine(id) ? PANEL.unit : o.unit(id);
  MRD.h0 = id => mine(id) ? PANEL.h0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODY = body; mount(body, hOf(ID, PANEL.h0)); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); if (BODY && BODY.isConnected) mount(BODY, hOf(ID, PANEL.h0)); };

  /* Library: its own section, "Radiation dose", right after Radiation treatment (or after Imaging). One row for the panel and one
     row per group of sources; each has its own "only". */
  MRD.section = (elx, q) => {
    o.section(elx, q);
    if (q && !'radiation dose exposure whole body 3d model glow total cumulative treatment ct pet bone scan muga x-ray xray mammogram mgy gray'.includes(q)) return;
    const SEC = section(elx, 'rdose', 'Radiation dose', B.n + ' sources', false, 'sec', q);
    const titled = t => [...elx.children].find(d => d.tagName === 'DETAILS' && d !== SEC && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === t);
    const after = titled('Radiation treatment') || titled('Imaging');
    if (after && after.nextSibling !== SEC) elx.insertBefore(SEC, after.nextSibling);
    panelBtns(SEC, 'Radiation dose panel', 'grp:rdose', [ID], 'Radiation dose');
    const row = (label, count, tip, key, grp) => {
      const d = document.createElement('div'); d.className = 't';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(ID) && (grp == null || (st.grp === grp && st.one < 0)); cb.setAttribute('aria-label', 'Show ' + PANEL.title + (grp ? ': ' + G[grp][0] + ' only' : ''));
      const pick = () => { if (grp != null) { st.grp = grp; st.one = -1; save(); if (R && R.setGrp) R.setGrp(grp); } };
      const tog = on => { if (grp != null && on) pick(); if (grp != null && !on) { st.grp = 'all'; save(); if (R && R.setGrp) R.setGrp('all'); if (sel.includes(ID)) { list(); return; } } setLabSel([ID], grp != null ? true : on); };
      cb.onclick = e => { e.stopPropagation(); tog(cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip; if (grp != null) nm.style.paddingLeft = '14px';
      const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
      const only = onlyBtn('Show only ' + PANEL.title + (grp ? ', ' + G[grp][0] + ' only' : '') + ' (deselect the others)', () => { pick(); if (grp == null) { st.grp = 'all'; st.one = -1; save(); if (R && R.setGrp) R.setGrp('all'); } onlyLab(key, [ID], grp ? 'Radiation dose · ' + G[grp][0] : PANEL.title); }, soloLab && soloLab.key === key);
      d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; tog(cb.checked); };
      SEC.appendChild(d);
    };
    row('Whole-body 3D model', B.n, 'Every radiation treatment and every scan that uses ionizing radiation, added up as a glow on one 3D model of the body; follows the locked cursor date', 'id:' + ID, null);
    Object.keys(G).forEach(g => row(G[g][0] + ' only', '', 'The same model counting only this group', 'item:rdose:' + g, g));
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
