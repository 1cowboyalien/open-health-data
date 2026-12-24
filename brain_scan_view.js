// Brain MRI timelapse drawn from the scans themselves (the phone start screen and Library → Imaging → Brain MRI → 3D timelapse,
// when the private scan pictures exist; phone_view.js mounts it and falls back to its glass model when this one cannot run).
// Each scan is a block of T1-after-contrast slices packed as tiles in one picture; a small ray-marcher draws the head cut open
// on a plane that always faces the viewer, with the cut face taken from the 1 mm picture. Lesion outlines in their viewer
// colours, this scan's bright vessels, a skin shell from one smooth head surface (opened by one lasso over the brain and the
// lesions, eyes marked inside it), radiation courses as a glow. Between scans the picture is a computed blend, labelled so.
// Controls: Lesions / Vessels / Skin chips, Brain only, Full detail, Turn slowly, Pause on each scan; sliders Cut depth,
// See-through and Glass; a lesion volume chart (tap to go to a scan) and a Play bar. Choices are kept in localStorage phone.scan.
// Data: private local/phone/scan/ (meta.json + one set of pictures per scan date), served by serve_viewer.py at /phone/scan/.
// three.js r128 from cdnjs; nothing is sent anywhere.
(function () {
  const BASE = '/phone/scan/', DAY = 864e5, VER = window.PHONE_SCAN_V ? '?v=' + window.PHONE_SCAN_V : '';
  const css = document.createElement('style');
  css.textContent = `
.phx.sc .ph3d{background:#05070b}
.phx.sc .meta{min-height:17px}.phx.sc .meta b{color:#ffb84d;font-weight:500}
.phx.sc .scchips{flex:none;display:flex;gap:6px;padding:5px 12px 0;overflow-x:auto;scrollbar-width:none;touch-action:pan-x}.phx.sc .scchips::-webkit-scrollbar{display:none}
#phHome.phx.sc .scchips{flex-wrap:wrap;overflow:visible}.phx .fullsite{display:block;margin:6px auto 0;background:none;border:0;color:#8fa0bd;font-size:12px;text-decoration:underline}
.phx.sc .scchips button,.phx.sc .scplay{flex:none;font:inherit;font-size:12px;line-height:1.3;color:#e8ecf4;background:#121722;border:1px solid #2a3346;border-radius:16px;padding:4px 11px;white-space:nowrap;min-height:28px;margin:0}
.phx.sc .scchips button.on{border-color:#4d8dff;background:#16233f}
.phx.sc .scsl{flex:none;display:flex;gap:14px;padding:3px 14px 0;font-size:11px;color:#9aa7bd}
.phx.sc .scsl label{flex:1;min-width:0;display:flex;flex-direction:column;margin:0}.phx.sc .scsl input{accent-color:#4d8dff;height:22px;width:100%;margin:0;padding:0}
.phx.sc .bars{height:84px}.phx.sc .bars canvas{touch-action:none}
.phx.sc .scbar{display:flex;align-items:center;gap:10px;padding:4px 0 0}
.phx.sc .scbar input{flex:1;min-width:0;accent-color:#4d8dff;height:26px;margin:0;padding:0}
.phx.sc .scn{font-size:12px;color:#9aa7bd;min-width:62px;text-align:right}`;
  document.head.appendChild(css);

  function ui(phone) {
    const touch = phone || matchMedia('(hover: none)').matches;
    return `<div class="top"><div class="kick"><span>Brain MRI timelapse · the real scan</span><span class="hint">☝︎ drag to turn · ${touch ? 'pinch' : 'ctrl + scroll'} to zoom</span></div>
 <div class="date">Loading…</div><div class="meta"></div></div>
 <div class="ph3d"><canvas class="g"></canvas></div>
 <div class="scchips"><button data-c="les"></button><button data-c="ves"></button><button data-c="skin"></button><button data-k="brain">Brain only</button><button data-k="full">Full detail</button><button data-k="spin">Turn slowly</button><button data-k="hold">Pause on each scan</button></div>
 <div class="scsl"><label>Cut depth<input class="sccut" type="range" min="-110" max="110" step="1" value="0"></label><label>See-through<input class="scsee" type="range" min="0" max="1" step="0.01" value="0.2"></label><label>Glass<input class="scglass" type="range" min="0" max="2" step="0.02" value="1"></label></div>
 <div class="sheet"><div class="lbl"><span>Lesion volume (mm³): each lesion · <b style="color:#fff">Total</b> · log scale</span><span class="sck2"></span></div>
 <div class="bars"><canvas></canvas></div>
 <div class="scbar"><button class="scplay">▶ Play</button><input class="sct" type="range" min="0" max="1" step="0.005" value="0" aria-label="Scan date"><span class="scn"></span></div>${phone ? `<div class="cards"></div>
 <button class="enter">Swipe up for the records ↑ <span style="font-weight:400;font-size:12px;opacity:.8">or tap</span></button>` : ''}
</div>`;
  }
  let loading = null;
  function load() {
    if (!loading) {
      const three = window.THREE ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      loading = Promise.all([three, fetch(BASE + 'meta.json').then(r => { if (!r.ok) throw 0; return r.json(); })]).then(([, M]) => M);
      loading.catch(() => { loading = null; });
    }
    return loading;
  }
  const MEM = {};   // where each picture was (scan, angle, zoom, cut), so a redrawn panel carries on from there

  const FRAG = `precision highp float;
varying vec3 vP;
uniform sampler2D tA, tB, hA, hB, cA, cB, xA, xB, lA, lB, sA, sB, tM, tF, tK;
uniform float full, steps, hasXA, hasXB;
uniform vec3 xn; uniform vec2 xgrid;
uniform float f, hasF, hasH, lesMode, vesScan, brainOnly, see, rad, radT, planeD, soft;
uniform vec4 lasso[32]; uniform float lassoOn, lassoSoft;
uniform float skin, sideD, glassK, hasK, zD, glassLines; uniform vec3 zN; uniform vec3 sideN, lightC;
uniform vec3 n, hn, fn, camO, planeN; uniform vec2 grid, hgrid, fgrid;
vec2 tile(vec3 p, float z, vec3 dims, vec2 g){
  float r = floor((z + 0.5) / g.x), c = z - r * g.x;   // +0.5: a slice number that is an exact multiple must not round down a row
  vec2 q = clamp(p.xy, 0.5 / dims.xy, 1.0 - 0.5 / dims.xy);
  return (vec2(c, r) + q) / g; }
float vol(sampler2D t, vec3 p){
  float z = clamp(p.z * n.z - 0.5, 0.0, n.z - 1.0), z0 = floor(z), z1 = min(z0 + 1.0, n.z - 1.0);
  return mix(texture2D(t, tile(p, z0, n, grid)).r, texture2D(t, tile(p, z1, n, grid)).r, z - z0); }
vec4 volN(sampler2D t, vec3 p){ float z = clamp(floor(p.z * n.z), 0.0, n.z - 1.0); return texture2D(t, tile(p, z, n, grid)); }
// the full-detail picture: the block's 0..1 covers 2 n slices of it along z
float volH(sampler2D t, vec3 p){
  float z = clamp(p.z * n.z * 2.0 - 0.5, 0.0, hn.z - 1.0), z0 = floor(z), z1 = min(z0 + 1.0, hn.z - 1.0);
  return mix(texture2D(t, tile(p, z0, hn, hgrid)).r, texture2D(t, tile(p, z1, hn, hgrid)).r, z - z0); }
// the finest picture (0.5 mm in the slice plane), only for dates acquired that finely
float volX(sampler2D t, vec3 p){
  float z = clamp(p.z * n.z * 2.0 - 0.5, 0.0, xn.z - 1.0), z0 = floor(z), z1 = min(z0 + 1.0, xn.z - 1.0);
  return mix(texture2D(t, tile(p, z0, xn, xgrid)).r, texture2D(t, tile(p, z1, xn, xgrid)).r, z - z0); }
vec3 flow(vec3 p){
  float z = clamp(floor(p.z * fn.z), 0.0, fn.z - 1.0);
  return (texture2D(tF, tile(p, z, fn, fgrid)).rgb * 255.0 - 128.0) * 0.05 / n; }
float inBrain(vec3 p){ return smoothstep(0.35, 0.6, volN(tM, p).r); }
float gs(vec3 p){ return volH(tK, p); }   // the smooth head surface (one for all dates): above 0.5 = inside the head
float dens(vec3 p){ return vol(tA, p) * (brainOnly > 0.5 ? inBrain(p) : 1.0); }
void main(){
  vec3 rd = normalize(vP - camO);
  vec3 t0 = (vec3(0.0) - camO) / rd, t1 = (vec3(1.0) - camO) / rd, tn = min(t0, t1), tf = max(t0, t1);
  float ta = max(max(tn.x, tn.y), max(tn.z, 0.0)), tb = min(tf.x, min(tf.y, tf.z));
  if (tb <= ta) discard;
  // where this ray meets the cut: that point is drawn from the full-detail picture
  float gH = -1.0, tp = (planeD - dot(camO, planeN)) / dot(rd, planeN);
  if (hasH > 0.5 && tp > ta && tp < tb){ vec3 p = camO + rd * tp, d = hasF > 0.5 ? flow(p) : vec3(0.0); vec3 qa = p - f * d, qb = p + (1.0 - f) * d;
    gH = mix(hasXA > 0.5 ? volX(xA, qa) : volH(hA, qa), hasXB > 0.5 ? volX(xB, qb) : volH(hB, qb), f); }
  const int STEPS = 220; float dt = (tb - ta) / steps;
  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);   // start each ray at a slightly different depth: no rings on curved surfaces
  vec3 col = vec3(0.0), gcol = vec3(1.0, 0.74, 0.14); float A = 0.0, glow = 0.0, halo = 0.0, vglow = 0.0, lesNear = 0.0, shade = -1.0, ghost = -1.0; vec3 ghostC = vec3(0.0);
  float k = mix(260.0, 22.0, see);
  bool needM = brainOnly > 0.5 || rad > 0.01;
  for (int i = 0; i < STEPS; i++){
    if (float(i) >= steps) break;
    vec3 p = camO + rd * (ta + (float(i) + jit) * dt);
    float s = dot(p, planeN) - planeD;         // mm in front of the cut (> 0: between the camera and the cut)
    float w = 1.0 - smoothstep(-soft, soft, s);
    // "keep one side": her right or left half of the head is left whole, so the skin there shows where the cut is
    float sd = (dot(p, sideN) - sideD) * (skin > 2.5 ? -1.0 : 1.0), kp = skin > 1.5 ? smoothstep(-soft, soft, sd) : 0.0;
    bool kept = kp > 0.5; w = max(w, kp);
    vec3 d = hasF > 0.5 ? flow(p) : vec3(0.0);
    vec3 pa = p - f * d, pb = p + (1.0 - f) * d;
    float g = full > 0.5 ? mix(volH(hA, pa), volH(hB, pb), f) : mix(vol(tA, pa), vol(tB, pb), f);
    bool onFace = kept ? (s > 0.0 && sd < 3.0) : s > -3.0;   // a cut face: the camera-facing cut, or the kept half's flat middle face
    if (gH >= 0.0 && onFace && s < soft) g = gH;
    float m = needM ? inBrain(p) : 1.0, keep = brainOnly > 0.5 ? m : 1.0;
    // "glass outline": the first skin the ray meets that is otherwise cut away is drawn as a faint shell, brightest at its edges
    if (skin > 0.5 && skin < 1.5 && ghost < 0.0 && hasK > 0.5 && (s > soft || brainOnly > 0.5) && gs(p) > 0.5){
      // find the exact depth of the skin between the last step and this one, so the shell is smooth and not stepped
      vec3 step3 = rd * dt, q = p; float lo = 0.0, hi2 = 1.0;
      for (int b = 0; b < 6; b++){ float mid = 0.5 * (lo + hi2); if (gs(p - step3 * (1.0 - mid)) > 0.5) hi2 = mid; else lo = mid; }
      q = p - step3 * (1.0 - hi2);
      vec3 e = 1.5 / n;
      vec3 gr = vec3(gs(q + vec3(e.x, 0, 0)) - gs(q - vec3(e.x, 0, 0)), gs(q + vec3(0, e.y, 0)) - gs(q - vec3(0, e.y, 0)), gs(q + vec3(0, 0, e.z)) - gs(q - vec3(0, 0, e.z))) * n;
      vec3 nr = length(gr) > 0.0001 ? -normalize(gr / n) : vec3(0.0);                      // points out of the head
      float rim = 1.0 - abs(dot(nr, normalize(rd * n)));
      float lit = max(0.0, dot(nr, normalize(lightC * n)));                               // a lamp up and to one side of the camera: gives the face its relief
      float sp = pow(max(0.0, dot(nr, normalize(normalize(lightC * n) - normalize(rd * n)))), 24.0);
      // contour lines every 5 mm from the front of the head to the back, like the outlines of a stack of slices: they show the nose and eye sockets face-on
      float cz = abs(dot(nr, normalize(zN / n))), wd = clamp(0.5 * sqrt(1.0 - cz * cz) / max(cz, 0.05), 0.3, 1.3);
      float dl = abs(fract((dot(q, zN) - zD) / 5.0 + 0.5) - 0.5) * 5.0, line = (1.0 - smoothstep(0.3 * wd, 1.1 * wd, dl)) * smoothstep(0.12, 0.5, cz) * glassLines;
      ghost = min(0.97, glassK * (0.5 + 0.45 * pow(rim, 1.6) + 0.22 * pow(lit, 1.5) + 0.5 * sp + 0.3 * line));   // a mostly solid shell outside the lasso   // shaded like a smooth 3D model: soft light, a highlight, bright edges
      float sk = min(1.0, 0.28 + 0.6 * pow(lit, 1.2) + 0.25 * pow(rim, 2.0));
      vec3 gc2 = mix(vec3(0.45, 0.27, 0.21), vec3(1.0, 0.82, 0.71), sk) + vec3(1.0, 0.95, 0.9) * (0.55 * sp + 0.5 * line);   // a warm skin tone: deep in the shade, light where the lamp falls
      ghostC = gc2; }   // laid over the picture at the end, once it is known whether a lesion lies behind it
    float a = (1.0 - exp(-k * smoothstep(0.07, 0.22, g) * dt)) * mix(0.02 * see, 1.0, w) * keep;
    // light on the first surface that is not the cut face (skin, or the brain's own surface): brighter where it faces the camera
    if (shade < 0.0 && a > 0.10 && !onFace){
      vec3 e = 3.0 / n;
      vec3 gr = vec3(dens(pa + vec3(e.x, 0, 0)) - dens(pa - vec3(e.x, 0, 0)), dens(pa + vec3(0, e.y, 0)) - dens(pa - vec3(0, e.y, 0)), dens(pa + vec3(0, 0, e.z)) - dens(pa - vec3(0, 0, e.z))) * n;
      shade = length(gr) > 0.0001 ? 0.42 + 0.58 * abs(dot(normalize(gr), normalize(rd * n))) : 1.0; }
    float gc = smoothstep(0.03, 0.94, g) * 1.04 * ((!onFace && shade >= 0.0) ? shade : 1.0);
    vec3 c = vec3(gc);
    if (rad > 0.01) c += vec3(1.0, 0.5, 0.08) * rad * 0.30 * m;       // whole-brain radiation: the brain glows
    if (lesMode > 0.5){
      vec4 la = mix(volN(lA, pa), volN(lB, pb), f); lesNear = max(lesNear, max(la.r, max(la.g, la.b))); float cov = full > 0.5 ? mix(volH(cA, pa), volH(cB, pb), f) : la.a;
      float fill = min(1.0, 2.2 * cov), edge = smoothstep(0.06, 0.26, cov) * (1.0 - smoothstep(full > 0.5 ? 0.7 : 0.55, full > 0.5 ? 0.97 : 0.85, cov));
      float lz = lesMode > 1.5 ? fill : max(edge, 0.22 * fill);       // outline: a bright shell, the scan's own pixels inside
      vec3 lc = mix(la.rgb, vec3(1.0, 0.72, 0.2), radT * 0.8);
      c = mix(c, lc, min(1.0, lz)); a = max(a, lz * w * 0.9 * keep);
      // through-tissue glow: for a lesion lying on the cut face in outline mode only its edge counts, so the scan's own pixels show inside it
      bool faceCut = lesMode < 1.5 && s > -2.5 && s < soft;
      float through = (faceCut ? lz : max(lz, 0.6 * fill)) * (1.0 - 0.45 * A);
      if (through > glow){ glow = through; gcol = lc; }
      if (!faceCut) halo += fill * dt * (1.0 - 0.5 * A) * (lesMode < 1.5 ? smoothstep(2.5, 6.0, abs(s)) : 1.0); }
    if (vesScan > 0.5) vglow = max(vglow, mix(volN(sA, pa).r, volN(sB, pb).r, f) * w * (1.0 - 0.8 * A));   // this scan's bright vessels, behind the cut only
    col += (1.0 - A) * a * c; A += (1.0 - A) * a;
    if (A > 0.985 && vesScan < 0.5 && lesMode < 0.5) break;
  }
  float lg = min(1.0, glow * 0.9 + halo * 7.0) * (lesMode > 1.5 ? 1.0 : 0.8) * (1.0 + radT * 0.4);
  lg = min(1.0, lg);
  col = mix(col, gcol, lg * 0.85) + gcol * 0.2 * lg; A = max(A, lg);
  float vg = smoothstep(0.26, 0.8, vglow);
  col = mix(col, vec3(0.95, 0.2, 0.26), vg * 0.8); A = max(A, vg * 0.8);
  // the glass and its lines open up over every lesion, so a lesion is never covered
  float ga = max(ghost, 0.0) * (1.0 - smoothstep(0.02, 0.22, lg)) * (1.0 - 0.9 * smoothstep(0.3, 0.95, lesNear));
  // one lasso around all the lesions: inside it the glass and its lines are taken away (lasso[i] = a corner and the outward direction of its edge, in screen pixels)
  float ld = -1.0e5; for (int i = 0; i < 32; i++) ld = max(ld, dot(gl_FragCoord.xy - lasso[i].xy, lasso[i].zw));
  ga *= 1.0 - 0.94 * lassoOn * (1.0 - smoothstep(-lassoSoft, lassoSoft, ld));
  col = ga * ghostC + (1.0 - ga) * col; A = ga + (1.0 - ga) * A;
  float rope = lassoOn * step(0.0, ghost) * (1.0 - smoothstep(0.25 * lassoSoft, 0.6 * lassoSoft, abs(ld))) * 0.55;   // the lasso itself, a thin line on the glass
  col = mix(col, vec3(1.0, 0.93, 0.86), rope); A = max(A, rope);
  gl_FragColor = vec4(col, A);
}`;

  // root: the .phx box holding ui(); onFail: called (after this picture has stopped) when the graphics chip cannot run it
  function run(root, M, inPanel, onFail) {
    const THREE = window.THREE, $ = s => root.querySelector(s), key = inPanel ? 'panel' : 'phone', mem = MEM[key] || {};
    const S = M.scans, [NX, NY, NZ] = M.n, T = S.map(s => Date.parse(s.date + 'T12:00:00Z'));
    const fd = (t, o) => new Date(t).toLocaleDateString('en-US', Object.assign({month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'}, o));
    const box = $('.ph3d'), R = new THREE.WebGLRenderer({canvas: $('canvas.g'), antialias: true, alpha: true});
    R.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 10, 4000);
    const world = new THREE.Group(); scene.add(world);
    // the head's own axes (left-right from the eyes, front-back from the brain's long axis): it stands upright and turns about its own upright axis
    { const r = M.R || [1, 0, 0, 0, 1, 0, 0, 0, 1], c = M.centre, t = i => -(r[i * 3] * c[0] + r[i * 3 + 1] * c[1] + r[i * 3 + 2] * c[2]);
      world.matrixAutoUpdate = false; world.matrix.set(r[0], r[1], r[2], t(0), r[3], r[4], r[5], t(1), r[6], r[7], r[8], t(2), 0, 0, 0, 1); }
    // each texture is one picture holding every slice of a block as tiles; made when first needed
    const L = new THREE.TextureLoader(), cache = {};
    let dirty = true, stopped = false;
    function tex(name, lin, lum) {
      if (cache[name]) return cache[name];
      const t = cache[name] = L.load(BASE + name + VER, t => { t.ok = true; if (lum) t.format = THREE.LuminanceFormat; t.needsUpdate = true; dirty = true; }, undefined, () => {});
      t.flipY = false; t.minFilter = t.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; t.generateMipmaps = false; return t;
    }
    // the full-detail picture (1 mm) is large: only the two dates in use are kept
    function hi(d, keep) { const name = d + '_h.jpg'; const t = tex(name, true, true); t.hi = true; keep.add(name); return t; }
    const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat); blank.needsUpdate = true;
    const U = {
      tA: {value: null}, tB: {value: null}, hA: {value: blank}, hB: {value: blank}, hasH: {value: 0},
      cA: {value: blank}, cB: {value: blank}, xA: {value: blank}, xB: {value: blank}, hasXA: {value: 0}, hasXB: {value: 0}, full: {value: 0}, steps: {value: 100},
      xn: {value: new THREE.Vector3(M.fine.n[0], M.fine.n[1], M.fine.n[2])}, xgrid: {value: new THREE.Vector2(M.fine.cols, M.fine.rows)},
      lA: {value: null}, lB: {value: null}, sA: {value: blank}, sB: {value: blank}, tM: {value: tex('brain.png', true, true)}, tF: {value: blank},
      f: {value: 0}, hasF: {value: 0}, lesMode: {value: 1}, vesScan: {value: 0}, brainOnly: {value: 0}, see: {value: 0.2}, rad: {value: 0}, radT: {value: 0}, skin: {value: 1}, glassK: {value: 1}, glassLines: {value: 0},
      lasso: {value: Array.from({length: 32}, () => new THREE.Vector4())}, lassoOn: {value: 0}, lassoSoft: {value: 6}, zN: {value: new THREE.Vector3()}, zD: {value: 0}, tK: {value: blank}, hasK: {value: 0},
      lightC: {value: new THREE.Vector3()}, sideN: {value: new THREE.Vector3()}, sideD: {value: 0},
      n: {value: new THREE.Vector3(NX, NY, NZ)}, grid: {value: new THREE.Vector2(M.cols, M.rows)},
      hn: {value: new THREE.Vector3(M.hi.n[0], M.hi.n[1], M.hi.n[2])}, hgrid: {value: new THREE.Vector2(M.hi.cols, M.hi.rows)},
      fn: {value: new THREE.Vector3(M.fn[0], M.fn[1], M.fn[2])}, fgrid: {value: new THREE.Vector2(M.fcols, M.frows)},
      camO: {value: new THREE.Vector3()}, planeN: {value: new THREE.Vector3()}, planeD: {value: 0}, soft: {value: 1.2}};
    const mat = new THREE.ShaderMaterial({uniforms: U, transparent: true, depthWrite: false, side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FRAG});
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5), mat);
    cube.matrixAutoUpdate = false; cube.matrix.set(...M.M); world.add(cube);
    // the average vessel paths (centre lines with a thickness) are only built when that choice is picked
    const ves = new THREE.Group(); world.add(ves); let vesBuilt = false;
    scene.add(new THREE.AmbientLight(0xffffff, 0.55)); const dl = new THREE.DirectionalLight(0xffffff, 0.9); scene.add(dl);
    function buildVes() { vesBuilt = true; const vm = new THREE.MeshLambertMaterial({color: 0xd8344a, transparent: true, opacity: 0.9});
      for (const v of M.vessels || []) { const pts = []; for (let i = 0; i < v.p.length; i += 3) pts.push(new THREE.Vector3(v.p[i], v.p[i + 1], v.p[i + 2]));
        if (pts.length < 2) continue; const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(4, pts.length * 2), Math.max(0.5, v.r * 0.8), 5, false), vm); m.renderOrder = 2; ves.add(m); } }
    // the eyes (placed from the scans' own globes): shown inside the skin shell when the cut has taken the face away
    const eyeG = new THREE.Group(); scene.add(eyeG);
    { const ball = new THREE.MeshPhongMaterial({color: 0xe6eeff, transparent: true, opacity: 0.6, shininess: 90, depthTest: false}), iris = new THREE.MeshPhongMaterial({color: 0x2a3d5c, transparent: true, opacity: 0.85, depthTest: false});
      for (const e of M.eyes || []) { const g = new THREE.Group(); g.position.set(e.c[0], e.c[1], e.c[2]); g.userData.c = new THREE.Vector3(e.c[0], e.c[1], e.c[2]);
        const b = new THREE.Mesh(new THREE.SphereGeometry(e.r, 28, 20), ball); b.renderOrder = 3; g.add(b);
        const i = new THREE.Mesh(new THREE.SphereGeometry(e.r * 0.48, 20, 14), iris); i.scale.z = 0.35; i.position.z = -e.r * 0.86; i.renderOrder = 4; g.add(i); eyeG.add(g); } }
    // ---- choices (kept in localStorage phone.scan) ----
    // Full detail: depth and lesion edges at 1 mm (the real limit of most scans) and, for dates acquired finer, a 0.5 mm cut face.
    // It needs far more memory, so a phone starts on standard; the button switches (not remembered).
    const maxTex = R.capabilities.maxTextureSize, phone = window.matchMedia('(max-width:760px) and (pointer:coarse)').matches, fineOK = maxTex >= 7000;
    const PREF = (() => { try { return JSON.parse(localStorage.getItem('phone.scan') || '{}') || {}; } catch (e) { return {}; } })();
    const show = {brain: !!PREF.brain, spin: PREF.spin !== false, hold: PREF.hold !== false, full: mem.full != null ? mem.full : !phone && maxTex >= 4096};
    const cyc = {les: ['outline', 'solid', 'off'], ves: ['this scan', 'average paths', 'off'], skin: ['glass outline', 'keep her right side', 'keep her left side', 'off']}, pick = {les: 0, ves: 0, skin: 0}, cname = {les: 'Lesions', ves: 'Vessels', skin: 'Skin'};
    for (const k in pick) { const v = PREF.pick && PREF.pick[k]; if (Number.isInteger(v) && v >= 0 && v < cyc[k].length) pick[k] = v; }
    if (PREF.see >= 0 && PREF.see <= 1) U.see.value = PREF.see; if (PREF.glass >= 0 && PREF.glass <= 2) U.glassK.value = PREF.glass;
    const save = () => { try { localStorage.setItem('phone.scan', JSON.stringify({pick, brain: show.brain, spin: show.spin, hold: show.hold, see: U.see.value, glass: U.glassK.value})); } catch (e) {} };
    const chips = root.querySelectorAll('.scchips [data-c]'), togs = root.querySelectorAll('.scchips [data-k]');
    const chipText = () => chips.forEach(b => { const k = b.dataset.c, v = cyc[k][pick[k]]; b.textContent = cname[k] + ': ' + v; b.classList.toggle('on', v !== 'off'); });
    chips.forEach(b => b.onclick = () => { const k = b.dataset.c; pick[k] = (pick[k] + 1) % cyc[k].length; chipText(); save(); dirty = true; });
    togs.forEach(b => { const k = b.dataset.k; b.classList.toggle('on', show[k]); b.onclick = () => { show[k] = !show[k]; b.classList.toggle('on', show[k]); save(); dirty = true; }; });
    chipText();
    let pos = mem.pos != null ? Math.min(S.length - 1, mem.pos) : S.length - 1, cut = mem.cut || 0;
    const ease = x => { if (!show.hold) return x; const y = Math.max(0, Math.min(1, (x - 0.22) / 0.56)); return y * y * (3 - 2 * y); };
    const timeAt = p => { const a = Math.min(S.length - 2, Math.floor(p)); return T[a] + (T[a + 1] - T[a]) * (p - a); };
    function setDate() {
      const a = Math.min(S.length - 2, Math.floor(pos)), b = a + 1, f = ease(pos - a), keep = new Set();
      U.tA.value = tex(S[a].date + '_v.jpg', true, true); U.tB.value = tex(S[b].date + '_v.jpg', true, true);
      U.lA.value = tex(S[a].date + '_l.png', true); U.lB.value = tex(S[b].date + '_l.png', true);
      const ft = tex(S[a].date + '_f.png', true); U.tF.value = ft; U.hasF.value = ft.ok ? 1 : 0; U.f.value = f;
      const vs = cyc.ves[pick.ves]; U.vesScan.value = vs === 'this scan' ? 1 : 0; ves.visible = vs === 'average paths'; if (ves.visible && !vesBuilt) buildVes();
      if (U.vesScan.value) { U.sA.value = tex(S[a].date + '_s.png', true, true); U.sB.value = tex(S[b].date + '_s.png', true, true); }
      U.lesMode.value = [1, 2, 0][pick.les]; U.brainOnly.value = show.brain ? 1 : 0; U.skin.value = [1, 2, 3, 0][pick.skin];
      if (U.skin.value === 1 && maxTex >= 4096) { const k = tex('skin.png', true, true); U.tK.value = k; U.hasK.value = k.ok ? 1 : 0; }
      // full detail for the date(s) in use: when resting on a scan only that one is needed
      const hA = hi(f > 0.98 ? S[b].date : S[a].date, keep), hB = hi(f < 0.02 ? S[a].date : S[b].date, keep);
      U.hA.value = hA; U.hB.value = hB; U.hasH.value = hA.ok && hB.ok ? 1 : 0;
      const big = (name, lin) => { const t = tex(name, lin, true); t.hi = true; keep.add(name); return t; };
      let fineNow = false;
      if (show.full) {
        const da = f > 0.98 ? S[b] : S[a], db = f < 0.02 ? S[a] : S[b];
        const cA = big(da.date + '_c.png', true), cB = big(db.date + '_c.png', true); U.cA.value = cA; U.cB.value = cB;
        U.full.value = hA.ok && hB.ok && cA.ok && cB.ok ? 1 : 0; U.steps.value = U.full.value ? 200 : 100;
        const xa = fineOK && da.fine ? big(da.date + '_x.jpg', true) : null, xb = fineOK && db.fine ? big(db.date + '_x.jpg', true) : null;
        if (xa) U.xA.value = xa; if (xb) U.xB.value = xb; U.hasXA.value = xa && xa.ok ? 1 : 0; U.hasXB.value = xb && xb.ok ? 1 : 0; fineNow = !!(U.hasXA.value && (f < 0.5 || U.hasXB.value));
      } else { U.full.value = 0; U.steps.value = 100; U.hasXA.value = U.hasXB.value = 0; }
      const pr = Math.min(show.full ? 2 : 1.5, devicePixelRatio || 1); if (R.getPixelRatio() !== pr) { R.setPixelRatio(pr); size(); }
      const detail = show.full ? (U.full.value ? ' · full detail, 1 mm' + (fineNow ? ', cut face 0.5 mm' : '') : ' · loading full detail…') : '';
      for (const k in cache) if (cache[k].hi && !keep.has(k)) { cache[k].dispose(); delete cache[k]; }
      const near = f < 0.5 ? S[a] : S[b], on = f < 0.02 || f > 0.98, t = timeAt(pos);
      // radiation: a course glows while it runs and fades over the 40 days after it
      let rad = 0, radT = 0, rtxt = '';
      for (const c of M.courses || []) { const s0 = Date.parse(c.start + 'T00:00:00Z'), e0 = Date.parse(c.end + 'T23:59:59Z');
        const k = t < s0 ? 0 : t <= e0 ? 1 : Math.max(0, 1 - (t - e0) / (40 * DAY)); if (k <= 0) continue;
        if (c.whole) rad = Math.max(rad, k); else radT = Math.max(radT, k);
        rtxt = '☢ ' + (c.whole ? 'whole-brain radiation' : 'radiosurgery' + (c.lesions.length ? ' to ' + c.lesions.join(', ') : '')) + ' ' + fd(s0, {year: undefined}) + ' – ' + fd(e0); }
      U.rad.value = rad; U.radT.value = radT;
      $('.date').textContent = on ? fd(T[S.indexOf(near)]) : fd(t, {day: undefined});
      const me = $('.meta'); me.textContent = on ? 'T1 after contrast' + (near.field ? ' · ' + near.field : '') + ' · as scanned' + detail : 'between scans: a computed blend, not a scan';
      if (rtxt) { me.append(' · '); const b = document.createElement('b'); b.textContent = rtxt; me.append(b); }
      $('.scn').textContent = 'scan ' + (S.indexOf(near) + 1) + ' of ' + S.length;
      chart(); dirty = false;
    }
    // ---- lesion volume chart: one line per lesion in its own colour, white total, radiation courses as amber bands, playhead ----
    const cc = $('.bars canvas'), cx = cc.getContext('2d');
    const ids = []; S.forEach(s => (s.les || []).forEach(l => { if (!ids.find(i => i.id === l.id)) ids.push({id: l.id, rgb: l.rgb}); }));
    const tot = S.map(s => s.les && s.les.length ? s.les.reduce((x, l) => x + l.mm3, 0) : null);
    const vmax = Math.max(...tot.filter(v => v), 100), LO = 8;
    function chart() {
      const w = cc.clientWidth, h = cc.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w) return;
      if (cc.width !== Math.round(w * dpr) || cc.height !== Math.round(h * dpr)) { cc.width = Math.round(w * dpr); cc.height = Math.round(h * dpr); }
      cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
      const X = t => 26 + (t - T[0]) / (T[T.length - 1] - T[0]) * (w - 34), Y = v => 6 + (1 - Math.log(Math.max(LO, v) / LO) / Math.log(vmax * 1.3 / LO)) * (h - 22);
      cx.font = '10px -apple-system,system-ui,sans-serif'; cx.fillStyle = '#6f7d96'; cx.strokeStyle = '#1b2231'; cx.lineWidth = 1;
      for (const v of [10, 100, 1000, 10000]) { if (v > vmax * 1.3) continue; const y = Y(v); cx.beginPath(); cx.moveTo(26, y); cx.lineTo(w - 8, y); cx.stroke(); cx.fillText(v >= 1000 ? v / 1000 + 'k' : v, 2, y + 3); }
      for (let y = new Date(T[0]).getUTCFullYear() + 1; y <= new Date(T[T.length - 1]).getUTCFullYear(); y++) { const x = X(Date.UTC(y, 0, 1)); cx.fillText(y, x - 11, h - 2); cx.beginPath(); cx.moveTo(x, 6); cx.lineTo(x, h - 14); cx.stroke(); }
      for (const c of M.courses || []) { const x0 = X(Date.parse(c.start)), x1 = Math.max(x0 + 2, X(Date.parse(c.end))); cx.fillStyle = 'rgba(255,170,50,.45)'; cx.fillRect(x0, 6, x1 - x0, h - 20); }
      const line = (pts, color, lw) => { cx.strokeStyle = color; cx.lineWidth = lw; cx.beginPath(); let pen = false; for (const p of pts) { if (p[1] == null) { pen = false; continue; } pen ? cx.lineTo(X(p[0]), Y(p[1])) : cx.moveTo(X(p[0]), Y(p[1])); pen = true; } cx.stroke(); };
      for (const i of ids) line(S.map((s, k) => [T[k], s.les && s.les.length ? ((s.les.find(l => l.id === i.id) || {}).mm3 || LO) : null]), 'rgb(' + i.rgb.join(',') + ')', 1.1);
      line(S.map((s, k) => [T[k], tot[k]]), '#fff', 2);
      S.forEach((s, k) => { if (tot[k] == null) { cx.strokeStyle = '#8fa0bd'; cx.lineWidth = 1; cx.beginPath(); cx.arc(X(T[k]), h - 18, 2.5, 0, 7); cx.stroke(); } });   // scans with no outlines
      const xp = X(timeAt(pos)); cx.strokeStyle = '#4d8dff'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(xp, 2); cx.lineTo(xp, h - 12); cx.stroke();
      const k = Math.round(pos); $('.sck2').textContent = tot[k] != null ? 'total ' + (tot[k] / 1000).toFixed(2) + ' cm³' : 'no outlines on this scan';
      cc._X = X;
    }
    const slider = $('.sct'); slider.max = S.length - 1; slider.value = pos;
    let playing = !!mem.playing, last = 0;
    const playB = $('.scplay'), btn = () => playB.textContent = playing ? '❚❚ Pause' : '▶ Play';
    const seek = e => { if (!cc._X) return; const r = cc.getBoundingClientRect(), x = e.clientX - r.left; let best = 0, bd = 1e9; T.forEach((t, k) => { const d = Math.abs(cc._X(t) - x); if (d < bd) { bd = d; best = k; } }); pos = best; slider.value = pos; playing = false; btn(); dirty = true; };
    let cdown = false; cc.addEventListener('pointerdown', e => { e.stopPropagation(); cdown = true; cc.setPointerCapture(e.pointerId); seek(e); }); cc.addEventListener('pointermove', e => { if (cdown) seek(e); });
    ['pointerup', 'pointercancel'].forEach(n => cc.addEventListener(n, () => cdown = false));
    // ---- turning, sliders, play ----
    let yaw = mem.yaw != null ? mem.yaw : 3.3, pitch = mem.pitch != null ? mem.pitch : 0.25, distv = mem.dist || 620, idle = 0; const PT = new Map(); let pd = 0;
    const el = R.domElement;
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); PT.set(e.pointerId, [e.clientX, e.clientY]); idle = performance.now() + 4000; });
    el.addEventListener('pointermove', e => { const p = PT.get(e.pointerId); if (!p) return; const q = [e.clientX, e.clientY]; PT.set(e.pointerId, q);
      if (PT.size === 1) { yaw -= (q[0] - p[0]) * 0.008; pitch = Math.max(-1.45, Math.min(1.45, pitch + (q[1] - p[1]) * 0.008)); }
      else if (PT.size === 2) { const v = [...PT.values()], d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); if (pd) distv = Math.max(260, Math.min(1200, distv * pd / d)); pd = d; }
      idle = performance.now() + 4000; });
    ['pointerup', 'pointercancel'].forEach(n => el.addEventListener(n, e => { PT.delete(e.pointerId); pd = 0; }));
    el.addEventListener('wheel', e => { if (inPanel && !e.ctrlKey) return;   // in the panel a plain scroll keeps scrolling the page; a pinch (ctrl + scroll) zooms
      e.preventDefault(); distv = Math.max(260, Math.min(1200, distv * Math.exp(e.deltaY * 0.0015))); }, {passive: false});
    slider.oninput = () => { pos = +slider.value; playing = false; btn(); dirty = true; };
    const cutI = $('.sccut'), seeI = $('.scsee'), glassI = $('.scglass'); cutI.value = cut; seeI.value = U.see.value; glassI.value = U.glassK.value;
    cutI.oninput = () => { cut = +cutI.value; };
    glassI.oninput = () => { U.glassK.value = +glassI.value; save(); };
    seeI.oninput = () => { U.see.value = +seeI.value; save(); };
    playB.onclick = () => { playing = !playing; if (playing && pos >= S.length - 1) pos = 0; btn(); };
    btn();
    root.querySelectorAll('.scchips, .scsl, .scbar').forEach(n => n.addEventListener('pointerdown', e => e.stopPropagation()));
    function size() { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; }
    const ro = new ResizeObserver(size); ro.observe(box); size();
    const inv = new THREE.Matrix4(), v3 = new THREE.Vector3(), nrm = new THREE.Matrix3(), o3 = new THREE.Vector3(), o0 = new THREE.Vector3();
    // ---- the lasso: one outline on the screen around every lesion (its size + 10 mm) and most of the brain, following them between scans ----
    const lv = new THREE.Vector3(), buf = new THREE.Vector2(), rad = l => Math.cbrt(3 * l.mm3 / (4 * Math.PI));
    function lesionsNow() {
      const a = Math.min(S.length - 2, Math.floor(pos)), b = a + 1, f = ease(pos - a);
      const A = (S[a].les || []).filter(l => l.p), B = (S[b].les || []).filter(l => l.p);
      if (f < 0.02 || !B.length && f < 0.5) return A.map(l => ({p: l.p, r: rad(l)})); if (f > 0.98 || !A.length) return B.map(l => ({p: l.p, r: rad(l)}));
      const mean = L => L.length ? L.reduce((s, l) => [s[0] + l.p[0] / L.length, s[1] + l.p[1] / L.length, s[2] + l.p[2] / L.length], [0, 0, 0]) : null;
      const ca = mean(A), cb = mean(B) || ca, mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k], out = [];
      for (const l of A) { const m = B.find(x => x.id === l.id); out.push(m ? {p: mix(l.p, m.p, f), r: rad(l) + (rad(m) - rad(l)) * f} : {p: mix(l.p, cb, f), r: rad(l) * (1 - f)}); }   // one that goes: drawn in toward the others
      for (const l of B) if (!A.find(x => x.id === l.id)) out.push({p: mix(ca, l.p, f), r: rad(l) * f});                                                                        // one that appears: comes out from among the others
      return out;
    }
    function lasso() {
      const E = U.lasso.value, Ls = U.lesMode.value > 0.5 && U.skin.value === 1 ? lesionsNow() : [];
      if (U.skin.value !== 1 || (!Ls.length && !M.brainHull)) { U.lassoOn.value = 0; return; }   // the opening over the brain stays even on a scan with no lesions
      R.getDrawingBufferSize(buf); const k = buf.y / 2 / Math.tan(cam.fov * Math.PI / 360), pts = [];
      for (const l of Ls) { lv.set(l.p[0], l.p[1], l.p[2]); const d = lv.distanceTo(cam.position), r = (l.r + 10) * k / d; lv.project(cam);
        const x = (lv.x * 0.5 + 0.5) * buf.x, y = (lv.y * 0.5 + 0.5) * buf.y; for (let i = 0; i < 12; i++) pts.push([x + r * Math.cos(i * Math.PI / 6), y + r * Math.sin(i * Math.PI / 6)]); }
      // widened to take in nearly the whole brain: the brain's own outline, drawn in a little (8%)
      if (M.brainHull) { const h = M.brainHull, c = h.c; for (let i = 0; i < h.p.length; i += 3) { lv.set(c[0] + (h.p[i] - c[0]) * 0.92, c[1] + (h.p[i + 1] - c[1]) * 0.92, c[2] + (h.p[i + 2] - c[2]) * 0.92).project(cam); pts.push([(lv.x * 0.5 + 0.5) * buf.x, (lv.y * 0.5 + 0.5) * buf.y]); } }
      pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]), lo = [], up = [];
      for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
      let H = lo.slice(0, -1).concat(up.slice(0, -1)); if (H.length > 32) H = Array.from({length: 32}, (_, i) => H[Math.floor(i * H.length / 32)]);
      if (H.length < 3) { U.lassoOn.value = 0; return; }
      for (let i = 0; i < 32; i++) { const j = i < H.length ? i : 0, p = H[j], q = H[(j + 1) % H.length], ex = q[0] - p[0], ey = q[1] - p[1], n = Math.hypot(ex, ey) || 1; E[i].set(p[0], p[1], ey / n, -ex / n); }
      U.lassoOn.value = 1; U.lassoSoft.value = 5 * buf.y / Math.max(1, box.clientHeight);
    }
    function draw(t) {
      const dt = Math.min(0.1, (t - last) / 1000 || 0); last = t;
      if (playing) { pos = Math.min(S.length - 1, pos + dt * 0.5); slider.value = pos; dirty = true; if (pos >= S.length - 1) { playing = false; btn(); } }
      if (show.spin && !PT.size && t > idle) yaw += dt * 0.2;
      if (dirty || (U.skin.value === 1 && U.hasK.value === 0 && maxTex >= 4096) || U.hasF.value === 0 || U.hasH.value === 0 || (show.full && U.full.value === 0)) setDate();
      const cp = Math.cos(pitch); cam.position.set(Math.sin(yaw) * cp * distv, Math.sin(pitch) * distv, Math.cos(yaw) * cp * distv); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
      dl.position.copy(cam.position); scene.updateMatrixWorld();
      // the cut: a plane facing the camera through the middle of the brain, moved by "Cut depth" mm toward (+) or away from the camera
      inv.copy(cube.matrixWorld).invert(); U.camO.value.copy(cam.position).applyMatrix4(inv);
      const dir = v3.copy(cam.position).normalize(); o3.copy(dir).multiplyScalar(cut).applyMatrix4(inv);
      nrm.setFromMatrix4(cube.matrixWorld).transpose(); U.planeN.value.copy(dir).applyMatrix3(nrm); U.planeD.value = U.planeN.value.dot(o3);
      { const c = cam.matrixWorld.elements, l = U.lightC.value.set(dir.x * 0.5 - c[0] * 0.65 + c[4] * 0.6, dir.y * 0.5 - c[1] * 0.65 + c[5] * 0.6, dir.z * 0.5 - c[2] * 0.65 + c[6] * 0.6);
        l.multiplyScalar(100).applyMatrix4(inv).sub(o0.set(0, 0, 0).applyMatrix4(inv)); }   // the lamp's direction, in the scan block's own axes
      { const e = cube.matrixWorld.elements; U.sideN.value.set(e[0], e[4], e[8]); U.sideD.value = -e[12]; U.zN.value.set(e[2], e[6], e[10]); U.zD.value = -e[14]; }   // mm toward her right of the head's middle
      for (const g of eyeG.children) g.visible = U.skin.value === 1 && U.glassK.value > 0.05 && g.userData.c.dot(dir) - cut > 4;   // only where the cut has removed the face in front of the camera
      lasso();
      R.render(scene, cam);
    }
    // in the panel: draw only while the box is on screen, and stop for good once the panel is closed or redrawn
    let vis = true, io = null, raf = 0, checked = false;
    if (inPanel) { io = new IntersectionObserver(es => { if (!root.isConnected) { stopAll(); return; } const was = vis; vis = es[es.length - 1].isIntersecting; if (vis && !was && !raf && !stopped) raf = requestAnimationFrame(frame); }); io.observe(root); }
    function frame(t) { raf = 0; if (stopped) return;
      if (inPanel && !root.isConnected) { stopAll(); return; }
      if (!vis) return;
      if (inPanel && document.getElementById('phHome')) { last = t; raf = requestAnimationFrame(frame); return; }   // the phone start screen covers the page: draw only that one
      draw(t);
      if (!checked) { checked = true;   // a graphics chip that cannot build this picture: hand over to the glass model
        const bad = R.getContext().isContextLost() || (R.info.programs || []).some(p => p.diagnostics && !p.diagnostics.runnable);
        if (bad) { stopAll(); if (onFail) onFail(); return; } }
      raf = requestAnimationFrame(frame); }
    function stopAll() { if (stopped) return; stopped = true;
      MEM[key] = {pos, yaw, pitch, dist: distv, cut, playing, full: show.full};
      cancelAnimationFrame(raf); raf = 0; if (io) io.disconnect(); ro.disconnect();
      for (const k in cache) cache[k].dispose(); blank.dispose();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); R.dispose(); try { R.forceContextLoss(); } catch (e) {} }
    // for checks from the console: the picture on the start screen, else the panel's
    window.__scan = {set: o => { if (o.yaw != null) yaw = o.yaw; if (o.pitch != null) pitch = o.pitch; if (o.pos != null) { pos = o.pos; slider.value = pos; } if (o.cut != null) { cut = o.cut; cutI.value = cut; } if (o.see != null) U.see.value = o.see; if (o.spin != null) show.spin = o.spin;
        if (o.les != null) pick.les = o.les; if (o.ves != null) pick.ves = o.ves; if (o.skin != null) pick.skin = o.skin; if (o.glass != null) U.glassK.value = o.glass; if (o.brain != null) show.brain = o.brain; if (o.full != null) show.full = o.full; if (o.dist != null) distv = o.dist; if (o.play != null) { playing = o.play; btn(); } chipText(); dirty = true; },
      shot: w => { draw(performance.now()); const c = document.createElement('canvas'); c.width = w || 240; c.height = Math.round(c.width * el.height / el.width); const g = c.getContext('2d'); g.fillStyle = '#05070b'; g.fillRect(0, 0, c.width, c.height); g.drawImage(el, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.6); },   // a small copy of the picture as it is drawn now
      state: () => ({pos, playing, full: U.full.value, xa: U.hasXA.value, maxTex, hasH: U.hasH.value, hasF: U.hasF.value, hasK: U.hasK.value, lasso: U.lassoOn.value, tex: Object.keys(cache).length, stopped,
        bad: (R.info.programs || []).some(p => p.diagnostics && !p.diagnostics.runnable)})};
    raf = requestAnimationFrame(frame);
    return stopAll;
  }
  window.BrainScan = {ui, load, run};
})();
