/* Radiation treatment (its own section in the Library, right after Imaging) of the lab viewer (labs.html). Loaded after ct_view.js by make_lab_view.py, only when
   local/imaging/rt/rt.json exists (made outside this repo from a radiation plan export, DICOM-RT). Everything about the patient
   comes from RT_DATA and the plan file, never from this code.
   Panels:
     rt:beam2d = the same session as two flat pictures side by side: the room view (the planning CT cut in the plane the machine head
                 swings in, the beam passing through the target, the plan dose as a colour wash with its scale in cGy) and the
                 beam's-eye view (leaves, jaws, opening, outlines), plus a strip of dose units per step
     rt:beam3d = one treatment session played back in 3D: see-through skin and skull, the outlined target and organs, every arc of
                 the machine head, the beam shaped by the leaves (multileaf collimator) at each control point, the dose shells, and a
                 small beam's-eye picture of the leaves that can be minimized
   Data: RT_DATA = {plans: [{key, file, mb, title, where, dates, sub, labels: {gtv, ptv, boost}, src, arcs, mu, doses: [Gy], word?, stem?, note?}], note}
         More than one plan: a "Plan" chooser in both panels (the choice is kept in rt.plan); the first plan in the list is the default.
         word = what one beam of the plan is called ("arc", the default, or "field" for a beam that stays in one place); stem: false = no brainstem outline;
         a plan's own note replaces the shared one. labels lists only the outlines the plan has.
         plan file (fetched once from imaging/<file>, .rtplan.json) = {mesh: {name: {v: base64 int16 0.1 mm, f: base64 uint32}},
           beams: [{mu, coll, couch, bounds: [mm], cps: [{g, w, jx, jy, a: [mm], b: [mm], o: {gtv, ptv, boost: [[x, y, …]]}}],
             room: {gtv, ptv, boost}, ct: base64 JPEG, dose: base64 PNG}], total_mu, doses, fov: mm, dose_scale: {max_gy, min_gy, stops: [[r, g, b]]}, word?, bev_half?: mm}
         bev_half = how far from the beam centre the leaf pictures reach (26 mm when absent; a whole-brain field needs about 115).
         Machine-head angles may run past 360 (a full turn written without a jump); they are shown modulo 360.
         Coordinates: mm from the isocentre, patient axes (x left, y back, z up the body); beams in IEC 61217 angles.
   Real = everything in the plan file. Illustration = the machine's drawn distance, the playback speed, the glide between control
   points and the "beams so far" glow (not a dose calculation). */
(() => {
  if (typeof RT_DATA === 'undefined' || !RT_DATA.plans || !RT_DATA.plans.length) return;
  const ID = 'rt:beam3d', ID2 = 'rt:beam2d', PLANS = RT_DATA.plans;
  let P = PLANS.find(p => p.key === store.get('rt.plan', '')) || PLANS[0];
  const unitNow = () => [P.where, P.dates].filter(Boolean).join(' · ');
  const PANELS = {[ID]: {title: 'Radiation treatment · 3D beam playback', get unit() { return unitNow(); }, h0: 560},
                  [ID2]: {title: 'Radiation treatment · Room and beam\'s-eye view', get unit() { return unitNow(); }, h0: 470}};
  const BODIES = new Map();
  const st = Object.assign({skin: true, skull: true, org: true, trail: true, dose: false, spin: true, bev: true, speed: 1}, store.get('rt.view', {}));
  const save = () => store.set('rt.view', st);
  const st2 = Object.assign({trail: true, dose: false, speed: 1}, store.get('rt.view2', {}));
  const save2 = () => store.set('rt.view2', st2);
  /* names of the outlines: only the ones the plan lists (a plan with no labels gets all three, by their plain names) */
  const labOf = p => p.labels || {gtv: 'Tumour as outlined', ptv: 'Treated margin', boost: 'Boost'};
  const outKey = L => [['#ff5d5d', L.gtv], ['#ffc34d', L.ptv], ['#fff', L.boost]].filter(r => r[1]);
  const wordOf = p => p.word === 'field' ? 'field' : 'arc', cap = w => w[0].toUpperCase() + w.slice(1), deg = g => ((Math.round(g) % 360) + 360) % 360;
  const noteOf = p => p.note || RT_DATA.note || '';
  const touch = matchMedia('(hover: none)').matches;

  if (!document.getElementById('rtbCss')) { const s = document.createElement('style'); s.id = 'rtbCss'; s.textContent = `
.rtb .stage{position:relative;border-radius:8px;overflow:hidden;background:#04060a;color:#e6edf3}
.rtb canvas.gl{display:block;width:100%;height:100%;cursor:grab;touch-action:pan-y}
.rtb .hud{position:absolute;left:12px;top:8px;right:60px;font-size:15px;font-weight:600;pointer-events:none;line-height:1.35;text-shadow:0 0 4px #000}
.rtb .hud small{display:block;font-size:12px;font-weight:400;color:#b8c4d0}
.rtb .hint{position:absolute;right:10px;bottom:8px;max-width:48%;font-size:11px;color:#9aa7b4;pointer-events:none;text-align:right;text-shadow:0 0 3px #000}
.rtb .zoom{position:absolute;right:10px;top:10px;display:flex;flex-direction:column;gap:6px}
.rtb .stage button{background:rgba(27,36,48,.9);color:#e6edf3;border:1px solid #33415a;border-radius:7px;cursor:pointer;font:inherit}
.rtb .zoom button{width:40px;height:40px;font-size:22px;line-height:1;padding:0}
.rtb .zoom button.txt{font-size:11px}
.rtb .bev{position:absolute;left:10px;bottom:10px;width:min(180px,34%);aspect-ratio:1;border:1px solid #33415a;border-radius:8px;overflow:hidden}
.rtb .bev canvas{display:block;width:100%;height:100%}
.rtb .bev span{position:absolute;left:7px;top:5px;right:36px;font-size:10px;line-height:1.2;pointer-events:none;text-shadow:0 0 3px #000}
.rtb .bev button{position:absolute;right:4px;top:4px;width:30px;height:26px;padding:0;font-size:18px;line-height:1}
.rtb .bevshow{position:absolute;left:10px;bottom:10px;font-size:12px;padding:5px 10px}
.rtb .msg{position:absolute;left:0;right:0;top:45%;text-align:center;font-size:13px;color:#b8c4d0}
.rtb .bar{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:12px;margin:8px 0 0}
.rtb .bar input[type=range]{flex:1;min-width:140px}
.rtb .bar label{display:flex;gap:4px;align-items:center;cursor:pointer}
.rtb .bar button{font-size:11px;padding:1px 8px;line-height:17px}
.rtb .rtbkey{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;margin-top:8px;color:var(--muted)}

.rtb .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}
.rtb .two figure{margin:0;background:#000;border-radius:8px;overflow:hidden;position:relative}
.rtb .two canvas{display:block;width:100%;height:auto}
.rtb .two figcaption{padding:5px 9px;background:#131a23;color:#b8c4d0;font-size:11px}
.rtb canvas.strip{display:block;width:100%;height:auto;border-radius:6px;background:#0a0e14;margin-top:8px}
.rtb .rtbkey i{display:inline-block;width:12px;height:9px;border-radius:2px;margin-right:4px;vertical-align:middle}`; document.head.appendChild(s); }

  /* ---- the plan file: fetched once, shared by every mount; a failed load can be tried again ---- */
  let keepT = 0, keepT2 = 0; const loads = {};   // keepT: where the playback was, so a redraw of the panel (resize, refresh) carries on from there
  const load = () => { const p = P; return loads[p.key] || (loads[p.key] = fetch('imaging/' + p.file).then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { delete loads[p.key]; throw e; })); };
  /* the plan chooser (only with more than one plan): both panels change together and start that plan from its beginning */
  const setPlan = key => { const p = PLANS.find(x => x.key === key); if (!p || p === P) return; P = p; store.set('rt.plan', p.key); keepT = keepT2 = 0;
    if (typeof render === 'function') render(); else BODIES.forEach((b, id) => { if (b.isConnected) MOUNT[id](b, hOf(id, PANELS[id].h0)); }); };
  const chooser = () => { if (PLANS.length < 2) return null; const l = el('label'), s = el('select'); s.style.cssText = 'font-size:12px;max-width:100%'; s.setAttribute('aria-label', 'Radiation plan');
    PLANS.forEach(p => { const o = el('option', '', p.title || p.key); o.value = p.key; s.appendChild(o); }); s.value = P.key; s.onchange = () => setPlan(s.value); l.append('Plan ', s); const d = el('div', 'bar'); d.style.margin = '0 0 8px'; d.appendChild(l); return d; };

  const RAD = Math.PI / 180, SAD = 1000, RD = 300, S0 = 1 - RD / SAD, S1 = 1.2, ARC_SEC = 12;
  const lerp = (a, b, f) => a + (b - a) * f;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function mount(body, h) {
    if (body._rtbStop) body._rtbStop();
    body.innerHTML = '';
    const root = el('div', 'rtb'), stage = el('div', 'stage'); stage.style.height = h + 'px';
    const LAB = labOf(P), WD = wordOf(P), ch = chooser(); if (ch) root.appendChild(ch);
    const cv = el('canvas', 'gl'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Radiation beam playback in 3D');
    const hud = el('div', 'hud'), hint = el('div', 'hint', 'Head shown upright · drag to turn · ' + (touch ? 'pinch or + − to zoom' : '+ − or ctrl + scroll to zoom'));
    const zoomBox = el('div', 'zoom'), zin = el('button', '', '+'), zout = el('button', '', '−'), zre = el('button', 'txt', 'Reset');
    zin.title = 'Zoom in'; zout.title = 'Zoom out'; zre.title = 'Reset the view'; zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out');
    zoomBox.append(zin, zout, zre);
    const bevBox = el('div', 'bev'), bevCv = el('canvas'), bevHide = el('button', '', '−'), bevShow = el('button', 'bevshow', 'Show the leaves');
    bevCv.width = bevCv.height = 480; bevHide.title = 'Minimize the leaf picture'; bevHide.setAttribute('aria-label', 'Minimize the leaf picture');
    bevBox.append(bevCv, el('span', '', 'Looking down the beam: the leaves'), bevHide);
    const msg = el('div', 'msg', 'Loading the plan' + (P.mb ? ' (' + P.mb + ' MB)…' : '…'));
    stage.append(cv, hud, hint, zoomBox, bevBox, bevShow, msg); root.appendChild(stage);
    const bar1 = el('div', 'bar'), play = el('button', '', 'Pause'), pos = el('input'), speed = el('select');
    pos.type = 'range'; pos.min = 0; pos.max = 3000; pos.value = 0; pos.setAttribute('aria-label', 'Position in the session');
    [['0.5', 'Half speed'], ['1', 'Normal speed'], ['2', 'Double speed']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; speed.appendChild(o); }); speed.value = String(st.speed);
    speed.style.fontSize = '12px'; bar1.append(play, pos, speed);
    const bar2 = el('div', 'bar');
    const tick = (key, label) => { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = !!st[key]; c.onchange = () => { st[key] = c.checked; save(); }; l.append(c, label); bar2.appendChild(l); return c; };
    tick('skin', 'Skin'); tick('skull', 'Skull'); tick('org', P.stem === false ? 'Eyes, optic nerves' : 'Eyes, optic nerves, brainstem'); tick('trail', 'Beams so far');
    const cDose = tick('dose', 'Final dose shells'), cSpin = tick('spin', 'Turn slowly');
    const vLeaf = el('button', '', 'Close-up of the leaves'), vBack = el('button', '', 'From behind'), vTop = el('button', '', 'From above'), vSide = el('button', '', 'From the right side');
    bar2.append(vLeaf, vBack, vTop, vSide);
    const key = el('div', 'rtbkey');
    outKey(LAB).concat([['#73b3ff', 'Eyes'], ['#66e680', 'Optic nerves and chiasm']], P.stem === false ? [] : [['#bf80f2', 'Brainstem']],
      [['#8fe3ff', 'Beam now'], ['#3c78d8', 'Beams so far (a glow, not dose)']], (P.doses || []).map((g, i) => [['#ff5926', '#ff9933', '#8066ff'][i] || '#ff7a3c', 'Dose shell ' + Math.round(g * 100).toLocaleString('en-US') + ' cGy'])).forEach(([c, t]) => {
      const s = el('span'), i = el('i'); i.style.background = c; if (c === '#fff') i.style.border = '1px solid var(--muted)'; s.append(i, t); key.appendChild(s); });
    const note = el('div', 'sub'); note.style.marginTop = '6px';
    note.textContent = (P.title ? P.title + '. ' : '') + (P.sub ? P.sub + '. ' : '') + (noteOf(P) ? noteOf(P) + ' ' : '') +
      'From the plan file (real): the skin and skull surfaces from the planning CT, the outlines, the ' + WD + 's with their couch and machine-head angles, every leaf position, the dose units per step and the dose shells' +
      (P.src ? ' (' + P.src + ')' : '') + '. Illustration: the machine is drawn 30 cm from the target (really 1 m), the playback speed, the straight glide between steps, and the blue "beams so far" glow, ' +
      'which is not a dose calculation. Dose shells: each is the surface where the plan dose equals that many centigray (cGy; 100 cGy = 1 Gy), total for all sessions of this plan. The leaves on the machine are drawn at the size of the beam where it leaves the drawn head.';
    root.append(bar1, bar2, key, note); body.appendChild(root);

    let stopped = false, glRef = null;
    body._rtbStop = () => { stopped = true; if (glRef) { const x = glRef.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } body._rtbStop = null; };
    const setBev = v => { st.bev = v; save(); bevBox.style.display = v ? '' : 'none'; bevShow.style.display = v ? 'none' : ''; };
    bevHide.onclick = () => setBev(false); bevShow.onclick = () => setBev(true); setBev(st.bev);
    load().then(D => { if (!stopped && root.isConnected) run(D); }, () => { msg.textContent = 'The plan file could not be loaded. Click to try again.'; msg.style.pointerEvents = 'auto'; msg.style.cursor = 'pointer';
      msg.onclick = () => mount(body, h); });

    function run(D) {
      const gl = cv.getContext('webgl2', {antialias: true, alpha: false});
      if (!gl) { msg.textContent = 'This picture needs WebGL 2, which this browser does not offer.'; return; }
      glRef = gl; msg.remove();
      const HB = D.bev_half || 26, HL = D.bev_half || 27.5, HS = Math.max(1, HL / 27.5), BARMM = HB > 60 ? 50 : 10;   // half-widths of the leaf pictures and the drawn leaf bank; scale bar 1 or 5 cm
      const VS = `#version 300 es
in vec3 p;in vec3 n;in vec2 s;uniform mat4 mvp;uniform mat3 nm;out vec3 vn;out vec2 vs;
void main(){vn=nm*n;vs=s;gl_Position=mvp*vec4(p,1.);}`;
      const FS = `#version 300 es
precision mediump float;in vec3 vn;in vec2 vs;uniform vec4 col;uniform int mode;uniform float pw;uniform float base;uniform float prog;out vec4 o;
void main(){float d=abs(normalize(vn).z);
 if(mode==0){o=vec4(col.rgb*(.3+.7*d),1.);}
 else if(mode==1){float a=(base+(1.-base)*pow(1.-d,pw))*col.a;o=vec4(col.rgb*a,1.);}
 else if(mode==2){float a=col.a*vs.y*(vs.x<prog?1.:0.);o=vec4(col.rgb*a,1.);}
 else if(mode==4){o=vec4(col.rgb*vs.y,1.);}
 else{o=vec4(col.rgb,1.);}}`;
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(pr, 0, 'p'); gl.bindAttribLocation(pr, 1, 'n'); gl.bindAttribLocation(pr, 2, 's'); gl.linkProgram(pr); gl.useProgram(pr);
      const U = {}; ['mvp', 'nm', 'col', 'mode', 'pw', 'base', 'prog'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
      const b64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
      /* surfaces: patient (x, y, z) → scene (x, z, −y), so the head stands upright and faces the viewer at yaw 0 */
      const mesh = m => { const vi = new Int16Array(b64(m.v)), f = new Uint32Array(b64(m.f)), nv = vi.length / 3, Pp = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
        for (let i = 0; i < nv; i++) { Pp[3 * i] = vi[3 * i] / 10; Pp[3 * i + 1] = vi[3 * i + 2] / 10; Pp[3 * i + 2] = -vi[3 * i + 1] / 10; }
        for (let i = 0; i < f.length; i += 3) { const a = 3 * f[i], b = 3 * f[i + 1], c = 3 * f[i + 2], ux = Pp[b] - Pp[a], uy = Pp[b + 1] - Pp[a + 1], uz = Pp[b + 2] - Pp[a + 2], wx = Pp[c] - Pp[a], wy = Pp[c + 1] - Pp[a + 1], wz = Pp[c + 2] - Pp[a + 2];
          const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; for (const q of [a, b, c]) { N[q] += nx; N[q + 1] += ny; N[q + 2] += nz; } }
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        let bf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bf); gl.bufferData(gl.ARRAY_BUFFER, Pp, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        bf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bf); gl.bufferData(gl.ARRAY_BUFFER, N, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
        bf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, f, gl.STATIC_DRAW);
        return {vao, n: f.length}; };
      const G = {}; for (const k in D.mesh) G[k] = mesh(D.mesh[k]);
      const dyn = () => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0); return {vao, pb, sb, n: 0}; };
      const fill = (o, Pp, S) => { gl.bindBuffer(gl.ARRAY_BUFFER, o.pb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Pp), gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, o.sb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.DYNAMIC_DRAW); o.n = Pp.length / 3; };
      /* beam coordinates (x along the leaves, y across them, z toward the source) → scene: collimator, gantry, then couch turn */
      const toGL = (b, g, x, y, z) => { const c = b.coll * RAD, x1 = x * Math.cos(c) - y * Math.sin(c), y1 = x * Math.sin(c) + y * Math.cos(c), a = g * RAD, x2 = x1 * Math.cos(a) + z * Math.sin(a), z2 = -x1 * Math.sin(a) + z * Math.cos(a), t = -b.couch * RAD;
        return [x2 * Math.cos(t) - y1 * Math.sin(t), x2 * Math.sin(t) + y1 * Math.cos(t), z2]; };
      const NA = D.beams.length; let maxRate = 0, off = 0;
      D.beams.forEach(b => { b.ns = b.cps.length - 1; b.off = off; off += b.ns; b.rate = []; for (let i = 0; i < b.ns; i++) { const r = (b.cps[i + 1].w - b.cps[i].w) * b.mu / Math.max(1e-6, Math.abs(b.cps[i + 1].g - b.cps[i].g)); b.rate.push(r); maxRate = Math.max(maxRate, r); } });
      const at = (k, p) => { const b = D.beams[k]; p = Math.max(0, Math.min(b.ns, p)); const i = Math.min(b.ns - 1, Math.floor(p)), f = p - i, c0 = b.cps[i], c1 = b.cps[i + 1];
        return {g: lerp(c0.g, c1.g, f), w: lerp(c0.w, c1.w, f), a: c0.a.map((v, j) => lerp(v, c1.a[j], f)), b: c0.b.map((v, j) => lerp(v, c1.b[j], f)), jx: [lerp(c0.jx[0], c1.jx[0], f), lerp(c0.jx[1], c1.jx[1], f)],
          jy: [lerp(c0.jy[0], c1.jy[0], f), lerp(c0.jy[1], c1.jy[1], f)], rate: b.rate[i], o: (f < .5 ? c0 : c1).o}; };
      const openings = (b, s) => { const r = []; for (let j = 0; j < s.a.length; j++) { const y0 = Math.max(b.bounds[j], s.jy[0]), y1 = Math.min(b.bounds[j + 1], s.jy[1]), x0 = Math.max(s.a[j], s.jx[0]), x1 = Math.min(s.b[j], s.jx[1]); if (y1 > y0 && x1 - x0 > 0.05) r.push([x0, x1, y0, y1]); } return r; };
      const prism = (b, g, r, Pp, S, sv, al) => { const src = toGL(b, g, 0, 0, SAD), cs = [[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(c => toGL(b, g, c[0], c[1], 0));
        const pt = (c, s) => [src[0] + (c[0] - src[0]) * s, src[1] + (c[1] - src[1]) * s, src[2] + (c[2] - src[2]) * s];
        for (let i = 0; i < 4; i++) { const a = cs[i], d = cs[(i + 1) % 4], q = [pt(a, S0), pt(d, S0), pt(d, S1), pt(a, S0), pt(d, S1), pt(a, S1)]; for (const v of q) { Pp.push(v[0], v[1], v[2]); S.push(sv, al); } } };
      const WIDE = HS > 1.5;   /* a whole-brain field: every beam overlaps every other one over the whole head */
      const trail = dyn(); if (WIDE) { const Pp = [], S = [];
        /* hundreds of faint layers would each round to nothing on screen, so the glow is built from about 32 equal shares of the plan's dose units */
        D.beams.forEach((b, k) => { const n = Math.max(3, Math.round(32 * b.mu / Math.max(1e-6, D.total_mu)));
          for (let j = 0; j < n; j++) { const f = (j + .5) / n; let i = 0; while (i < b.ns - 1 && b.cps[i + 1].w < f) i++;
            const w0 = b.cps[i].w, w1 = b.cps[i + 1].w, pp = i + (w1 > w0 ? Math.max(0, Math.min(1, (f - w0) / (w1 - w0))) : 0), s = at(k, pp), o = openings(b, s); if (!o.length) continue;
            prism(b, s.g, [Math.min(...o.map(q => q[0])), Math.max(...o.map(q => q[1])), Math.min(...o.map(q => q[2])), Math.max(...o.map(q => q[3]))], Pp, S, b.off + pp, 1); } }); fill(trail, Pp, S); }
      else { const Pp = [], S = []; D.beams.forEach((b, k) => { for (let i = 0; i < b.ns; i++) { const s = at(k, i + .5), o = openings(b, s); if (!o.length || s.rate <= 0) continue;
        const r = [Math.min(...o.map(q => q[0])), Math.max(...o.map(q => q[1])), Math.min(...o.map(q => q[2])), Math.max(...o.map(q => q[3]))]; prism(b, s.g, r, Pp, S, b.off + i + 1, s.rate / maxRate); } }); fill(trail, Pp, S); }
      const tracks = D.beams.map(b => { const o = dyn(), Pp = [], S = []; for (const c of b.cps) { const v = toGL(b, c.g, 0, 0, RD); Pp.push(v[0], v[1], v[2]); S.push(0, 1); } fill(o, Pp, S); return o; });
      const cur = dyn(), head = dyn(), leaves = dyn();
      const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = v; } return o; };
      const persp = (f, as, n, fr) => { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / as; o[5] = t; o[10] = (fr + n) / (n - fr); o[11] = -1; o[14] = 2 * fr * n / (n - fr); return o; };
      const tr = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
      const rx = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
      const ry = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
      let yaw = 2.5, pitch = 0.25, dist = 980, t = keepT < D.beams.length ? keepT : 0, playing = true, lastT = null, drag = null, follow = false, fz = HS, vis = true, pinch = 0;
      const setU = (col, mode, pw, base) => { gl.uniform4fv(U.col, col); gl.uniform1i(U.mode, mode); gl.uniform1f(U.pw, pw || 1); gl.uniform1f(U.base, base || 0); };
      const drawMesh = m => { if (!m) return; gl.bindVertexArray(m.vao); gl.vertexAttrib2f(2, 0, 1); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
      const drawDyn = (o, prim) => { gl.bindVertexArray(o.vao); gl.vertexAttrib3f(1, 0, 0, 1); gl.drawArrays(prim, 0, o.n); };

      /* beam's-eye picture: leaves (grey), jaws (dashed), the opening (bright) and the outlines as seen from the source */
      const bc = bevCv.getContext('2d'), BW = 480, BS = BW / (2 * HB);
      const poly = (arr, fx, fy) => { bc.beginPath(); for (let i = 0; i < arr.length; i += 2) { const x = fx(arr[i]), y = fy(arr[i + 1]); i ? bc.lineTo(x, y) : bc.moveTo(x, y); } bc.closePath(); };
      function drawBev(b, s, on) { const c = BW / 2, fx = x => c + x * BS, fy = y => c - y * BS, o = s.o || {}; bc.fillStyle = '#05070a'; bc.fillRect(0, 0, BW, BW);
        bc.fillStyle = on ? 'rgba(143,227,255,' + (0.3 + 0.6 * s.rate / maxRate).toFixed(3) + ')' : 'rgba(143,227,255,.06)';
        for (const [x0, x1, y0, y1] of openings(b, s)) bc.fillRect(fx(x0), fy(y1), (x1 - x0) * BS, (y1 - y0) * BS);
        bc.fillStyle = 'rgba(255,93,93,.55)'; for (const p of o.gtv || []) { poly(p, fx, fy); bc.fill(); }
        bc.fillStyle = 'rgba(255,255,255,.9)'; for (const p of o.boost || []) { poly(p, fx, fy); bc.fill(); }
        for (let j = 0; j < s.a.length; j++) { const y0 = fy(b.bounds[j + 1]), hh = (b.bounds[j + 1] - b.bounds[j]) * BS, xa = fx(s.a[j]), xb = Math.max(fx(s.b[j]), xa);
          bc.fillStyle = 'rgba(127,139,153,.88)'; bc.strokeStyle = '#2a323d'; bc.lineWidth = 1;
          if (xa > 0) { bc.fillRect(0, y0, xa, hh); bc.strokeRect(0, y0 + .5, xa, hh - 1); } if (xb < BW) { bc.fillRect(xb, y0, BW - xb, hh); bc.strokeRect(xb, y0 + .5, BW - xb, hh - 1); } }
        bc.strokeStyle = '#ffc34d'; bc.lineWidth = 2.5; for (const p of o.ptv || []) { poly(p, fx, fy); bc.stroke(); }
        bc.strokeStyle = '#6cb6ff'; bc.lineWidth = 1.5; bc.setLineDash([7, 6]); bc.strokeRect(fx(s.jx[0]), fy(s.jy[1]), (s.jx[1] - s.jx[0]) * BS, (s.jy[1] - s.jy[0]) * BS); bc.setLineDash([]);
        bc.strokeStyle = '#e6edf3'; bc.lineWidth = 2; bc.beginPath(); bc.moveTo(18, BW - 18); bc.lineTo(18 + BARMM * BS, BW - 18); bc.stroke(); bc.fillStyle = '#e6edf3'; bc.font = '18px system-ui'; bc.fillText(BARMM / 10 + ' cm', 22, BW - 26); }

      let shiftX = 0;
      function render() {
        const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(2, cv.clientWidth * dpr | 0), h = Math.max(2, cv.clientHeight * dpr | 0); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        gl.viewport(0, 0, w, h); gl.clearColor(.015, .022, .035, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const tt = Math.min(t, NA - 1e-5), k = Math.floor(tt), b = D.beams[k], p = (tt - k) * b.ns, s = at(k, p), ops = openings(b, s), done = t >= NA, on = !done && s.rate > 0 && ops.length > 0;
        let V; if (follow) { const hp = toGL(b, s.g, 0, 0, RD - 2), ex = toGL(b, s.g, 35 * fz, -60 * fz, RD - 2 - 148 * fz), up = toGL(b, s.g, 0, 1, 0);
          const f = [hp[0] - ex[0], hp[1] - ex[1], hp[2] - ex[2]], fl = Math.hypot(...f); f.forEach((v, i) => f[i] = v / fl); const sx = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]], sl = Math.hypot(...sx); sx.forEach((v, i) => sx[i] = v / sl);
          const u = [sx[1] * f[2] - sx[2] * f[1], sx[2] * f[0] - sx[0] * f[2], sx[0] * f[1] - sx[1] * f[0]];
          V = new Float32Array([sx[0], u[0], -f[0], 0, sx[1], u[1], -f[1], 0, sx[2], u[2], -f[2], 0, -(sx[0] * ex[0] + sx[1] * ex[1] + sx[2] * ex[2]), -(u[0] * ex[0] + u[1] * ex[1] + u[2] * ex[2]), f[0] * ex[0] + f[1] * ex[1] + f[2] * ex[2], 1]); }
        else V = mul(tr(0, 0, -dist), mul(rx(pitch), mul(ry(yaw), tr(0, -15, -35))));
        // keep the head clear of the leaf picture: on a narrow panel the whole scene slides to the right by just enough
        const cw = cv.clientWidth || 1, bw = st.bev ? bevBox.offsetWidth : 0, want = bw ? Math.min(.22 * cw, Math.max(0, bw + 24 - (cw / 2 - .32 * cv.clientHeight))) * 2 / cw : 0;
        shiftX += (want - shiftX) * .15; if (Math.abs(want - shiftX) < .001) shiftX = want;
        const P = persp(32 * RAD, w / h, follow ? 10 : 50, 4000); P[8] = -shiftX;
        gl.uniformMatrix4fv(U.mvp, false, mul(P, V)); gl.uniformMatrix3fv(U.nm, false, new Float32Array([V[0], V[1], V[2], V[4], V[5], V[6], V[8], V[9], V[10]]));
        gl.uniform1f(U.prog, b.off + p + .5);
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
        if (st.org) { setU([.45, .7, 1, 1], 0); drawMesh(G.eyes); drawMesh(G.eyes2); setU([.4, .9, .5, 1], 0); drawMesh(G.optic); drawMesh(G.optic2); drawMesh(G.optic3); setU([.75, .5, .95, 1], 0); drawMesh(G.stem); }
        setU([1, 1, 1, 1], 0); drawMesh(G.boost);
        { const Pp = [], S = [], q = (x, y, z) => { const v = toGL(b, s.g, x, y, z); Pp.push(v[0], v[1], v[2]); S.push(0, 1); }, hh = 40 * HS, c = [[-hh, -hh], [hh, -hh], [hh, hh], [-hh, hh]], z0 = RD, z1 = RD + 70;
          for (let i = 0; i < 4; i++) { const a = c[i], d = c[(i + 1) % 4]; q(a[0] * .5, a[1] * .5, z0); q(d[0] * .5, d[1] * .5, z0); q(d[0], d[1], z1); q(a[0] * .5, a[1] * .5, z0); q(d[0], d[1], z1); q(a[0], a[1], z1); }
          q(c[0][0], c[0][1], z1); q(c[1][0], c[1][1], z1); q(c[2][0], c[2][1], z1); q(c[0][0], c[0][1], z1); q(c[2][0], c[2][1], z1); q(c[3][0], c[3][1], z1);
          fill(head, Pp, S); setU(on ? [.75, .83, .9, 1] : [.4, .45, .52, 1], 3); drawDyn(head, gl.TRIANGLES); }
        { const Pp = [], S = [], kz = 1 - (RD - 2) / SAD, z = RD - 2, L = HL, q = (x, y, shd) => { const v = toGL(b, s.g, x * kz, y * kz, z); Pp.push(v[0], v[1], v[2]); S.push(0, shd); },
            quad = (x0, x1, y0, y1, shd) => { if (x1 <= x0) return; q(x0, y0, shd); q(x1, y0, shd); q(x1, y1, shd); q(x0, y0, shd); q(x1, y1, shd); q(x0, y1, shd); };
          for (let j = 0; j < s.a.length; j++) { const y0 = b.bounds[j], y1 = b.bounds[j + 1], shd = j % 2 ? .6 : .8, a = Math.max(-L, Math.min(L, s.a[j])), bb = Math.max(a, Math.min(L, s.b[j])); quad(-L, a, y0, y1, shd); quad(bb, L, y0, y1, shd * .9); }
          fill(leaves, Pp, S); setU([.78, .83, .9, 1], 4); drawDyn(leaves, gl.TRIANGLES); }
        if (st.bev) drawBev(b, s, on);
        tracks.forEach((o, i) => { setU(i === k ? [.8, .9, 1, 1] : [.3, .36, .45, 1], 3); drawDyn(o, gl.LINE_STRIP); });
        gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        setU([1, .3, .3, .75], 1, 1.5, .35); drawMesh(G.gtv);
        setU([1, .76, .3, .6], 1, 2, .08); drawMesh(G.ptv);
        if (st.dose) { const ds = D.doses || []; [[1, .35, .15, .7, 2, .1], [1, .6, .2, .5, 2.5, .05], [.5, .4, 1, .4, 3, .03]].forEach((c, i) => { if (ds[i] != null) { setU(c.slice(0, 4), 1, c[4], c[5]); drawMesh(G['dose' + ds[i]]); } }); }
        if (st.skull) { setU([.9, .86, .78, .34], 1, 2.2, 0); drawMesh(G.skull); }
        if (st.skin) { setU([.5, .68, .95, .42], 1, 3, 0); drawMesh(G.skin); }
        if (st.trail) { setU([.16, .42, 1, WIDE ? (st.dose ? .007 : .016) : (st.dose ? .01 : .028)], 2); gl.bindVertexArray(trail.vao); gl.vertexAttrib3f(1, 0, 0, 1); gl.drawArrays(gl.TRIANGLES, 0, trail.n); }
        if (on) { const Pp = [], S = []; for (const r of ops) prism(b, s.g, r, Pp, S, 0, 1); fill(cur, Pp, S); setU([.56, .89, 1, WIDE ? .02 + .018 * Math.min(1, s.rate / maxRate) : .05 + .11 * s.rate / maxRate], 2); /* a wide field is dozens of leaf openings side by side: kept faint so the head stays visible */ drawDyn(cur, gl.TRIANGLES); }
        let mu = 0; for (let m = 0; m < k; m++) mu += D.beams[m].mu; mu += s.w * b.mu;
        hud.textContent = done ? 'All ' + NA + ' ' + WD + 's done' : cap(WD) + ' ' + (k + 1) + ' of ' + NA + ' · couch ' + Math.round(b.couch) + '°';
        const sm = el('small', '', 'Machine head ' + deg(s.g) + '° · beam ' + (on ? 'on' : 'off') + ' · ' + Math.round(mu) + ' of ' + Math.round(D.total_mu) + ' dose units (MU)'); hud.appendChild(sm);
        pos.value = Math.round(t * 1000);
      }
      const setPlay = v => { playing = v; play.textContent = v ? 'Pause' : 'Play'; };
      const zoom = f => { if (follow) fz = Math.max(.35, Math.min(3 * HS, fz * f)); else dist = Math.max(250, Math.min(2200, dist * f)); };
      const view = (y, p) => { follow = false; vLeaf.style.outline = ''; yaw = y; pitch = p; cSpin.checked = st.spin = false; save(); };
      pos.max = NA * 1000;
      play.onclick = () => { if (!playing && t >= NA) { t = 0; cDose.checked = st.dose = false; } setPlay(!playing); };
      pos.oninput = () => { t = +pos.value / 1000; };
      speed.onchange = () => { st.speed = +speed.value; save(); };
      zin.onclick = () => zoom(.8); zout.onclick = () => zoom(1.25); zre.onclick = () => { fz = HS; dist = 980; if (!follow) { yaw = 2.5; pitch = .25; } };
      vLeaf.onclick = () => { follow = !follow; vLeaf.style.outline = follow ? '1px solid var(--accent)' : ''; if (follow) { cSpin.checked = st.spin = false; save(); } };
      vBack.onclick = () => view(Math.PI, .15); vTop.onclick = () => view(Math.PI, 1.45); vSide.onclick = () => view(Math.PI / 2, .1);
      const pts = new Map();
      cv.onpointerdown = e => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) { drag = [e.clientX, e.clientY]; cv.style.cursor = 'grabbing'; } else { drag = null; pinch = 0; } try { cv.setPointerCapture(e.pointerId); } catch (x) {} };
      cv.onpointermove = e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
        if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; if (touch && Math.abs(dy) > Math.abs(dx) * 1.5) return;
        yaw += dx * .008; pitch = Math.max(-1.5, Math.min(1.5, pitch + dy * .008)); drag = [e.clientX, e.clientY]; };
      cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); drag = null; pinch = 0; cv.style.cursor = 'grab'; };
      cv.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(e.deltaY * .01)); }, {passive: false});
      if (window.IntersectionObserver) new IntersectionObserver(es => { vis = es[es.length - 1].isIntersecting; }).observe(stage);
      body._rtbState = () => ({t, playing, dist, fz, follow, vis});   // for checks from the console
      body._rtbSeek = v => { t = v; };
      function frame(ts) {
        if (stopped || !root.isConnected) { if (!stopped && body._rtbStop) body._rtbStop(); return; }
        if (lastT !== null && vis) { const dt = Math.min(.1, (ts - lastT) / 1000); if (st.spin && !drag && !follow) yaw += dt * .12;
          if (playing) { t += dt / ARC_SEC * st.speed; if (t >= NA) { t = NA; cDose.checked = st.dose = true; setPlay(false); } } }
        keepT = t; lastT = ts; if (vis) render(); requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
  }


  /* ================= the flat layout: room view + beam's-eye view ================= */
  function mount2d(body, h) {
    if (body._rtbStop) body._rtbStop();
    body.innerHTML = '';
    const S = 720, root = el('div', 'rtb'), two = el('div', 'two'); two.style.maxWidth = (2 * h + 10) + 'px';
    const LAB = labOf(P), WD = wordOf(P), ch = chooser(); if (ch) root.appendChild(ch);
    const mk = (cap, lab) => { const f = el('figure'), c = el('canvas'); c.width = c.height = S; c.setAttribute('role', 'img'); c.setAttribute('aria-label', lab); const fc = el('figcaption', '', cap); f.append(c, fc); two.appendChild(f); return [c, fc]; };
    const [room, roomCap] = mk('', 'Room view of the beam through the head'), [bev] = mk('Beam\'s-eye view: looking down the beam from the machine. Grey bars = leaves; bright gap = where radiation passes.', 'Beam\'s-eye view of the leaves');
    const strip = el('canvas', 'strip'); strip.width = 1440; strip.height = 100; strip.setAttribute('role', 'img'); strip.setAttribute('aria-label', 'Dose units given at each step of each ' + WD);
    const msg = el('div', 'sub', 'Loading the plan' + (P.mb ? ' (' + P.mb + ' MB)…' : '…'));
    const bar = el('div', 'bar'), play = el('button', '', 'Pause'), arcs = el('span'), pos = el('input'), speed = el('select');
    arcs.style.cssText = 'display:flex;gap:4px'; pos.type = 'range'; pos.min = 0; pos.max = 3000; pos.value = 0; pos.setAttribute('aria-label', 'Position in the session');
    [['0.5', 'Half speed'], ['1', 'Normal speed'], ['2', 'Double speed']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; speed.appendChild(o); }); speed.value = String(st2.speed); speed.style.fontSize = '12px';
    const tick = (key, label) => { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = !!st2[key]; c.onchange = () => { st2[key] = c.checked; save2(); }; l.append(c, label); return [l, c]; };
    const [lT] = tick('trail', 'Beam paths so far'), [lD, cDose] = tick('dose', 'Final dose (colour scale in cGy)');
    const stat = el('span'); stat.style.cssText = 'color:var(--muted)';
    bar.append(play, arcs, pos, speed, lT, lD);
    const key = el('div', 'rtbkey');
    outKey(LAB).concat([['#7f8b99', 'Leaves'], ['#6cb6ff', 'Jaws (outer frame, dashed)'], ['#8fe3ff', 'Beam'], ['#3c78d8', 'Beam paths so far (a glow, not dose)']]).forEach(([c, t]) => {
      const s = el('span'), i = el('i'); i.style.background = c; if (c === '#fff') i.style.border = '1px solid var(--muted)'; s.append(i, t); key.appendChild(s); });
    const note = el('div', 'sub'); note.style.marginTop = '6px';
    note.textContent = (P.title ? P.title + '. ' : '') + (noteOf(P) ? noteOf(P) + ' ' : '') +
      'Room view: the planning CT cut in the plane the machine head swings in, seen from the foot of the couch when the couch is straight; when the couch is turned the cut through the head is tilted. ' +
      'From the plan file (real): the angles, every leaf and jaw position, the dose units per step (the strip), the outlines, the CT and the final dose. ' +
      'Final dose is the plan\'s total for every ' + WD + ' and every session of this plan, in centigray (cGy; 100 cGy = 1 Gy); the file does not hold dose ' + WD + ' by ' + WD + ', so it cannot be shown building up. ' +
      'Illustration: the machine drawing and its distance, the playback speed, the straight glide between steps and the blue "beam paths so far" glow.';
    const st1 = el('div', 'bar'); st1.appendChild(stat);
    const doseKey = el('div', 'dosekey nfKeep'); doseKey.style.cssText = 'max-width:420px;margin-top:8px;display:none';
    root.append(msg, two, doseKey, strip, bar, st1, key, note); body.appendChild(root);
    let stopped = false; body._rtbStop = () => { stopped = true; body._rtbStop = null; };
    load().then(D => { if (!stopped && root.isConnected) run(D); }, () => { msg.textContent = 'The plan file could not be loaded. Click to try again.'; msg.style.cursor = 'pointer'; msg.onclick = () => mount2d(body, h); });

    function run(D) {
      if (!D.fov || !D.beams[0].ct) { msg.textContent = 'This plan file has no room-view pictures yet (rebuild it).'; return; }
      msg.remove();
      const rc = room.getContext('2d'), bc = bev.getContext('2d'), sc = strip.getContext('2d'), RS = S / D.fov, HB = D.bev_half || 26, BARMM = HB > 60 ? 50 : 10, BS = S / (2 * HB), NA = D.beams.length;
      const trailCv = document.createElement('canvas'); trailCv.width = trailCv.height = S; const tc = trailCv.getContext('2d'); let trailArc = -1, trailSeg = -1;
      const imgs = D.beams.map(b => { const c = new Image(); c.src = 'data:image/jpeg;base64,' + b.ct; const d = new Image(); d.src = 'data:image/png;base64,' + b.dose; return {c, d}; });
      let maxRate = 0, nTot = 0; D.beams.forEach(b => { b.ns = b.cps.length - 1; b.off2 = nTot; nTot += b.ns; b.rate2 = []; for (let i = 0; i < b.ns; i++) { const r = (b.cps[i + 1].w - b.cps[i].w) * b.mu / Math.max(1e-6, Math.abs(b.cps[i + 1].g - b.cps[i].g)); b.rate2.push(r); maxRate = Math.max(maxRate, r); } });
      const at = (k, p) => { const b = D.beams[k]; p = Math.max(0, Math.min(b.ns, p)); const i = Math.min(b.ns - 1, Math.floor(p)), f = p - i, c0 = b.cps[i], c1 = b.cps[i + 1];
        return {g: lerp(c0.g, c1.g, f), w: lerp(c0.w, c1.w, f), a: c0.a.map((v, j) => lerp(v, c1.a[j], f)), b: c0.b.map((v, j) => lerp(v, c1.b[j], f)), jx: [lerp(c0.jx[0], c1.jx[0], f), lerp(c0.jx[1], c1.jx[1], f)],
          jy: [lerp(c0.jy[0], c1.jy[0], f), lerp(c0.jy[1], c1.jy[1], f)], rate: b.rate2[i], o: (f < .5 ? c0 : c1).o}; };
      const openings = (b, s) => { const r = []; for (let j = 0; j < s.a.length; j++) { const y0 = Math.max(b.bounds[j], s.jy[0]), y1 = Math.min(b.bounds[j + 1], s.jy[1]), x0 = Math.max(s.a[j], s.jx[0]), x1 = Math.min(s.b[j], s.jx[1]); if (y1 > y0 && x1 - x0 > 0.05) r.push([x0, x1, y0, y1]); } return r; };
      const extent = (b, ops) => { const c = Math.cos(b.coll * RAD), n = Math.sin(b.coll * RAD); let lo = 1e9, hi = -1e9; for (const [x0, x1, y0, y1] of ops) for (const x of [x0, x1]) for (const y of [y0, y1]) { const e = x * c - y * n; lo = Math.min(lo, e); hi = Math.max(hi, e); } return hi > lo ? [lo, hi] : null; };
      const beamPath = (ctx, g, ext) => { const a = g * RAD, ux = Math.cos(a), uy = Math.sin(a), dx = -Math.sin(a), dy = Math.cos(a), c = S / 2, R = S * .43, far = S;
        ctx.beginPath(); ctx.moveTo(c - dx * R + ux * ext[0] * RS * .55, c - dy * R + uy * ext[0] * RS * .55); ctx.lineTo(c - dx * R + ux * ext[1] * RS * .55, c - dy * R + uy * ext[1] * RS * .55);
        ctx.lineTo(c + dx * far + ux * ext[1] * RS * 1.6, c + dy * far + uy * ext[1] * RS * 1.6); ctx.lineTo(c + dx * far + ux * ext[0] * RS * 1.6, c + dy * far + uy * ext[0] * RS * 1.6); ctx.closePath(); };
      const poly = (ctx, arr, fx, fy) => { ctx.beginPath(); for (let i = 0; i < arr.length; i += 2) { const x = fx(arr[i]), y = fy(arr[i + 1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); };
      const outl = (ctx, o, fx, fy, lw) => { o = o || {};
        ctx.fillStyle = 'rgba(255,93,93,.55)'; for (const p of o.gtv || []) { poly(ctx, p, fx, fy); ctx.fill(); }
        ctx.strokeStyle = '#ffc34d'; ctx.lineWidth = lw; for (const p of o.ptv || []) { poly(ctx, p, fx, fy); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255,255,255,.9)'; for (const p of o.boost || []) { poly(ctx, p, fx, fy); ctx.fill(); } };
      const WIDE2 = HB > 60; let trailP = 0, trailAcc = 0;
      function updateTrail(k, p) { const b = D.beams[k]; if (trailArc !== k || p < (WIDE2 ? trailP : trailSeg)) { tc.clearRect(0, 0, S, S); trailArc = k; trailSeg = 0; trailP = 0; trailAcc = 0; }
        tc.globalCompositeOperation = 'lighter';
        if (WIDE2) { /* whole-brain beams all overlap: the glow grows with the dose units given so far in this beam and stops short of hiding the picture */
          while (trailP < p) { const q = Math.min(p, trailP + 1), s0 = at(k, trailP), s1 = at(k, q); trailAcc += .55 * Math.max(0, s1.w - s0.w); trailP = q;
            if (trailAcc >= .02) { const e = extent(b, openings(b, s1)); if (e) { tc.fillStyle = 'rgba(60,170,255,' + trailAcc.toFixed(4) + ')'; beamPath(tc, s1.g, e); tc.fill(); } trailAcc = 0; } } return; }
        while (trailSeg + 1 <= p && trailSeg < b.ns) { const s = at(k, trailSeg + .5), e = extent(b, openings(b, s)); if (e && s.rate > 0) { tc.fillStyle = 'rgba(60,170,255,' + (0.05 * 26 / HB * s.rate / maxRate).toFixed(4) + ')'; beamPath(tc, s.g, e); tc.fill(); } trailSeg++; } }
      /* colour scale for the dose wash: the builder's own colour stops, labelled in cGy (page text, so it stays readable at any size) */
      const ds = D.dose_scale;
      if (ds && ds.stops) { const max = ds.max_gy * 100, n = ds.stops.length - 1;
        const grad = el('div'); grad.style.cssText = 'height:12px;border-radius:3px;background:linear-gradient(to right,' + ds.stops.map((c, i) => 'rgb(' + c.join(',') + ') ' + Math.round(i / n * 100) + '%').join(',') + ')';
        const tk = el('div'); tk.style.cssText = 'display:flex;justify-content:space-between;font-size:11px;margin-top:2px';
        [0, .25, .5, .75, 1].forEach(f => tk.appendChild(el('span', '', Math.round(max * f).toLocaleString('en-US') + (f === 1 ? '+' : ''))));
        const ttl = el('div', '', 'Plan dose, all sessions of this plan, in centigray (cGy). Colour = dose; under ' + Math.round(ds.min_gy * 100) + ' cGy is not coloured.'); ttl.style.cssText = 'font-size:11px;margin-bottom:3px';
        doseKey.append(ttl, grad, tk); }
      function drawRoom(k, p, s, ops, on) { const b = D.beams[k], c = S / 2; rc.fillStyle = '#000'; rc.fillRect(0, 0, S, S);
        if (imgs[k].c.complete && imgs[k].c.naturalWidth) rc.drawImage(imgs[k].c, 0, 0, S, S);
        if (st2.dose && imgs[k].d.complete && imgs[k].d.naturalWidth) rc.drawImage(imgs[k].d, 0, 0, S, S);
        if (st2.trail) { updateTrail(k, p); rc.drawImage(trailCv, 0, 0); }
        const e = extent(b, ops); if (on && e) { rc.fillStyle = 'rgba(143,227,255,' + (WIDE2 ? 0.1 + 0.1 * Math.min(1, s.rate / maxRate) : 0.2 + 0.5 * s.rate / maxRate).toFixed(3) + ')'; beamPath(rc, s.g, e); rc.fill(); }
        outl(rc, b.room, x => c + x * RS, y => c + y * RS, 1.5);
        rc.strokeStyle = 'rgba(120,140,165,.5)'; rc.lineWidth = 2; rc.setLineDash([4, 6]); rc.beginPath(); rc.arc(c, c, S * .43, 0, 7); rc.stroke(); rc.setLineDash([]);
        const a = s.g * RAD; rc.save(); rc.translate(c + Math.sin(a) * S * .43, c - Math.cos(a) * S * .43); rc.rotate(a);
        rc.fillStyle = '#c9d4e0'; rc.strokeStyle = '#5d6b7c'; rc.lineWidth = 2; rc.beginPath(); rc.moveTo(-46, -30); rc.lineTo(46, -30); rc.lineTo(46, 2); rc.lineTo(22, 26); rc.lineTo(-22, 26); rc.lineTo(-46, 2); rc.closePath(); rc.fill(); rc.stroke();
        rc.fillStyle = on ? '#8fe3ff' : '#44505e'; rc.fillRect(-14, 20, 28, 7); rc.restore();
        rc.fillStyle = '#e6edf3'; rc.font = '600 22px system-ui'; rc.fillText(cap(WD) + ' ' + (k + 1) + ' · head at ' + deg(s.g) + '°', 16, 32);
        rc.font = '14px system-ui'; rc.fillStyle = '#b8c4d0'; rc.fillText('back of the head, resting on the couch', c - 120, S - 12);
        const ix = S - 92, iy = 92; rc.save(); rc.translate(ix, iy); rc.fillStyle = 'rgba(13,17,23,.85)'; rc.strokeStyle = '#33415a'; rc.lineWidth = 1; rc.beginPath(); rc.rect(-78, -78, 156, 156); rc.fill(); rc.stroke();
        rc.fillStyle = '#5d6b7c'; rc.fillRect(-26, -70, 52, 16); rc.strokeStyle = '#8fe3ff'; rc.setLineDash([3, 4]); rc.beginPath(); rc.moveTo(-70, 0); rc.lineTo(70, 0); rc.stroke(); rc.setLineDash([]);
        rc.rotate(-b.couch * RAD); rc.fillStyle = '#2b3848'; rc.fillRect(-17, -22, 34, 88); rc.fillStyle = '#e9c9a8'; rc.beginPath(); rc.ellipse(0, -6, 11, 14, 0, 0, 7); rc.fill(); rc.restore();
        rc.fillStyle = '#b8c4d0'; rc.font = '13px system-ui'; rc.fillText('From above: couch ' + Math.round(b.couch) + '°', ix - 74, iy + 96); }
      function drawBev(k, s, ops, on) { const b = D.beams[k], c = S / 2, fx = x => c + x * BS, fy = y => c - y * BS; bc.fillStyle = '#05070a'; bc.fillRect(0, 0, S, S);
        bc.fillStyle = on ? 'rgba(143,227,255,' + (0.25 + 0.6 * s.rate / maxRate).toFixed(3) + ')' : 'rgba(143,227,255,.06)';
        for (const [x0, x1, y0, y1] of ops) bc.fillRect(fx(x0), fy(y1), (x1 - x0) * BS, (y1 - y0) * BS);
        outl(bc, s.o, fx, fy, 2.5);
        for (let j = 0; j < s.a.length; j++) { const y0 = fy(b.bounds[j + 1]), hh = (b.bounds[j + 1] - b.bounds[j]) * BS, xa = fx(s.a[j]), xb = Math.max(fx(s.b[j]), xa);
          bc.fillStyle = 'rgba(127,139,153,.86)'; bc.strokeStyle = '#2a323d'; bc.lineWidth = 1;
          if (xa > 0) { bc.fillRect(0, y0, xa, hh); bc.strokeRect(0, y0 + .5, xa, hh - 1); } if (xb < S) { bc.fillRect(xb, y0, S - xb, hh); bc.strokeRect(xb, y0 + .5, S - xb, hh - 1); } }
        bc.strokeStyle = '#ffc34d'; bc.lineWidth = 2; for (const p of (s.o && s.o.ptv) || []) { poly(bc, p, fx, fy); bc.stroke(); }
        bc.strokeStyle = '#6cb6ff'; bc.lineWidth = 1.5; bc.setLineDash([7, 6]); bc.strokeRect(fx(s.jx[0]), fy(s.jy[1]), (s.jx[1] - s.jx[0]) * BS, (s.jy[1] - s.jy[0]) * BS); bc.setLineDash([]);
        bc.strokeStyle = '#e6edf3'; bc.lineWidth = 2; bc.beginPath(); bc.moveTo(20, S - 22); bc.lineTo(20 + BARMM * BS, S - 22); bc.stroke(); bc.fillStyle = '#e6edf3'; bc.font = '15px system-ui'; bc.fillText(BARMM / 10 + ' cm', 24, S - 30);
        bc.font = '600 22px system-ui'; bc.fillText(on ? 'Beam on' : 'Beam off', 16, 32); }
      function drawStrip(k, p) { const W = strip.width, H = strip.height, bw = W / nTot; sc.clearRect(0, 0, W, H);
        D.beams.forEach((b, m) => { b.rate2.forEach((r, i) => { sc.fillStyle = (m < k || (m === k && i < p)) ? '#58a6ff' : '#2b3848'; const hh = r / maxRate * (H - 30); sc.fillRect((b.off2 + i) * bw + (bw > 4 ? 1 : 0), H - 6 - hh, Math.max(1, bw - 2), hh); });
          sc.fillStyle = '#9aa7b4'; sc.font = '20px system-ui'; sc.fillText(cap(WD) + ' ' + (m + 1) + ' · ' + Math.round(b.mu) + ' MU', b.off2 * bw + 8, 22);
          if (m) { sc.strokeStyle = '#33415a'; sc.beginPath(); sc.moveTo(b.off2 * bw, 0); sc.lineTo(b.off2 * bw, H); sc.stroke(); } });
        sc.strokeStyle = '#fff'; sc.lineWidth = 2; sc.beginPath(); sc.moveTo((D.beams[k].off2 + p) * bw, 0); sc.lineTo((D.beams[k].off2 + p) * bw, H); sc.stroke(); }
      let t = keepT2 < NA ? keepT2 : 0, playing = true, lastT = null, vis = true;
      const arcBtns = D.beams.map((b, i) => { const x = el('button', '', cap(WD) + ' ' + (i + 1)); x.onclick = () => { t = i; }; arcs.appendChild(x); return x; });
      function render() { const tt = Math.min(t, NA - 1e-5), k = Math.floor(tt), b = D.beams[k], p = (tt - k) * b.ns, s = at(k, p), ops = openings(b, s), on = t < NA && s.rate > 0 && ops.length > 0;
        drawRoom(k, p, s, ops, on); drawBev(k, s, ops, on); drawStrip(k, p); doseKey.style.display = st2.dose ? '' : 'none';
        let mu = 0; for (let m = 0; m < k; m++) mu += D.beams[m].mu; mu += s.w * b.mu;
        const area = ops.reduce((a, r) => a + (r[1] - r[0]) * (r[3] - r[2]), 0) / 100;
        stat.textContent = cap(WD) + ' ' + (k + 1) + ' of ' + NA + ' · machine head ' + deg(s.g) + '° · couch ' + Math.round(b.couch) + '° · beam ' + (on ? 'on' : 'off') + ' · opening ' + area.toFixed(1) + ' cm² · ' + Math.round(mu) + ' of ' + Math.round(D.total_mu) + ' dose units (MU)';
        roomCap.textContent = 'Room view: ' + (WD === 'field' ? 'the machine head stays in one place for each field. ' : 'the machine head swings around the head. ') + (b.couch ? 'Couch turned ' + Math.round(b.couch) + '°, so the cut through the head is tilted.' : 'Couch straight: a level slice, seen from the feet.');
        pos.value = Math.round(t * 1000); arcBtns.forEach((x, i) => { x.style.outline = i === k ? '1px solid var(--accent)' : ''; }); }
      const setPlay = v => { playing = v; play.textContent = v ? 'Pause' : 'Play'; };
      pos.max = NA * 1000; play.onclick = () => { if (!playing && t >= NA) { t = 0; cDose.checked = st2.dose = false; } setPlay(!playing); };
      pos.oninput = () => { t = +pos.value / 1000; }; speed.onchange = () => { st2.speed = +speed.value; save2(); };
      if (window.IntersectionObserver) new IntersectionObserver(es => { vis = es[es.length - 1].isIntersecting; }).observe(two);
      body._rtbState = () => ({t, playing, vis}); body._rtbSeek = v => { t = v; };
      function frame(ts) { if (stopped || !root.isConnected) { if (!stopped && body._rtbStop) body._rtbStop(); return; }
        if (lastT !== null && vis && playing) { t += Math.min(.1, (ts - lastT) / 1000) / 18 * st2.speed; if (t >= NA) { t = NA; cDose.checked = st2.dose = true; save2(); setPlay(false); } }
        keepT2 = t; lastT = ts; if (vis) render(); requestAnimationFrame(frame); }
      requestAnimationFrame(frame);
    }
  }

  /* ================= plug into the viewer's hooks (after ct_view.js) ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => typeof id === 'string' && id.startsWith('rt:');
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? PANELS[id].title : o.title(id);
  MRD.unit = id => mine(id) ? PANELS[id].unit : o.unit(id);
  MRD.h0 = id => mine(id) ? PANELS[id].h0 : o.h0(id);
  const MOUNT = {[ID]: mount, [ID2]: mount2d};
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body); MOUNT[id](body, hOf(id, PANELS[id].h0)); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (b && b.isConnected) MOUNT[id](b, hOf(id, PANELS[id].h0)); };

  /* Library: its own section, "Radiation treatment", right after Imaging */
  MRD.section = (elx, q) => {
    o.section(elx, q);
    if (q && !'radiation treatment plan radiotherapy radiosurgery srs whole brain wbrt hippocampus hippocampal beam leaves leaf collimator mlc linac arc field dose 3d gantry couch'.includes(q)) return;
    const ids = [ID, ID2];
    const SEC = section(elx, 'rt', 'Radiation treatment', RT_DATA.plans.length + (RT_DATA.plans.length > 1 ? ' plans' : ' plan'), false, 'sec', q);
    const img = [...elx.children].find(d => d.tagName === 'DETAILS' && d !== SEC && d.querySelector(':scope>summary .st') && d.querySelector(':scope>summary .st').textContent === 'Imaging');
    if (img && img.nextSibling !== SEC) elx.insertBefore(SEC, img.nextSibling);
    panelBtns(SEC, 'Radiation treatment panel', 'grp:rt', ids, 'Radiation treatment');
    const row = (id, label, count, tip) => {
      const d = document.createElement('div'); d.className = 't';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(id); cb.setAttribute('aria-label', 'Show ' + PANELS[id].title);
      cb.onclick = e => { e.stopPropagation(); setLabSel([id], cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
      const only = onlyBtn('Show only ' + PANELS[id].title + ' (deselect the others)', () => onlyLab('id:' + id, [id], PANELS[id].title), soloLab && soloLab.key === 'id:' + id);   // shows on hover, like the imaging rows
      d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([id], cb.checked); };
      SEC.appendChild(d);
    };
    const na = PLANS.length > 1 ? PLANS.length + ' plans' : (P.arcs || '') + (P.arcs ? ' ' + wordOf(P) + 's' : '');
    row(ID, '3D beam playback', na, 'One session played back in 3D: the machine head on its arcs, the leaves shaping the beam, the target, nearby organs and the dose shells');
    row(ID2, 'Room and beam\'s-eye view', na, 'The same session as two flat pictures: the beam crossing the planning CT, and the leaves seen from the machine; dose colour scale in cGy');
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
