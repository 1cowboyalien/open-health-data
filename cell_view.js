/* Cell sim (its own section at the top of the Library) of the lab viewer (labs.html). Loaded after procedures_view.js by
   make_lab_view.py, only when local/cellsim/cellsim.json exists (made outside this repo). Everything about the patient (gene
   copy numbers, findings, drug dates, wording, sources) comes from CELL_DATA, never from this code.
   Panel:
     cell:sim = "Cell sim": one tumor cell drawn in 3D as an energy map (2D canvas, no library; brighter = more energy spent).
                It follows one receptor gene from its copies in the nucleus to the membrane (reading, export, ribosomes, Golgi)
                and the signal back in (relay chains, cell response). The panel opens with a short row of settings (play,
                copy-number presets) and an "Expand settings" button; expanded, it adds direction, build-up, copies slider,
                where the copies sit, drug overlays (three of her drugs, and four that block a step of the protein factory: HDAC,
                gene reading, HSP90, proteasome), show toggles, rough model cards, the seven steps and the gene-group layers,
                each with what the data shows. "☢ Radiation" (short row) and "Add radiation" (expanded) play one session of a
                radiation course onto the cell, in the four stages radiobiology uses: photons, the electrons they knock loose,
                the water those electrons split, the hydroxyl radicals that walk a few nanometres before being scavenged, and
                the DNA breaks and their repair, with counts scaled to that course's dose per session. Most of the damage comes
                through the water, not from electrons striking DNA. The choice is kept in the `cell.view` setting.
   Data: CELL_DATA = {unit, count, short, copies: {start, max, presets: [{n, label, tag}]}, where_note,
           overview: {h, items: [text], s}, stages: [{e: [text], s}] (7, in step order), drugs: {ab, adc, tki, hdac, read, fold, clear: text},
           labels: {key: text}, marks: {trunk: [name], branch: [{n, where}]},
           layers: {partners|repair|division|stress|marks|other: {t, e: [text], s}},
           rad: {start, courses: [{k, label, name, per (Gy per session), fx, e: [text], s}], caveat: [text]} (optional), note}
   Real = the numbers and wording in CELL_DATA. General biology = the route and the chains (this file). Simulated = where each
   dot sits, how many dots there are, the receptor count and every energy value. */
(() => {
  if (typeof CELL_DATA === 'undefined' || !CELL_DATA.stages) return;
  const ID = 'cell:sim', C = CELL_DATA, TITLE = 'Cell sim', LB = C.labels || {}, LY = C.layers || {};
  const st = Object.assign({open: false, mode: 'both', where: 'circle', drug: 'none', rad: 'none', nb: true, oth: true, lb: true, closeup: true, cuOn1: false, o2: 'norm', cmp: true, radOn1: false, prot: true, surf1: false, sflb: true, path: false, pwlb: true, copies: C.copies.start, layers: {}}, store.get('cell.view', {}));
  const save = () => store.set('cell.view', st);
  /* The close-up went from an extra to part of the picture, so switch it on once even for a browser
     that saved a view before it existed. After that the button decides, and this never runs again. */
  if (!st.cuOn1) { st.closeup = true; st.cuOn1 = true; save(); }
  const BODIES = new Map();
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  if (!document.getElementById('cellCss')) { const s = document.createElement('style'); s.id = 'cellCss'; s.textContent = `
.cellsim .stage{position:relative;border-radius:8px;overflow:hidden;background:#04060a;color:#e6edf3}
.cellsim canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:pan-y}
.cellsim .hint{position:absolute;left:12px;top:8px;font-size:11px;color:#9aa7b4;pointer-events:none;text-shadow:0 0 3px #000}
.cellsim .zoom{position:absolute;left:10px;bottom:10px;display:flex;gap:6px}
.cellsim .stage button{background:rgba(27,36,48,.9);color:#e6edf3;border:1px solid #33415a;border-radius:7px;cursor:pointer;font:inherit}
.cellsim .zoom button{width:36px;height:36px;font-size:20px;line-height:1;padding:0}
.cellsim .zoom button.txt{font-size:11px;width:50px}
.cellsim .bar{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:12px;margin:8px 0 0}
.cellsim .bar .lab{color:var(--muted);min-width:104px}
.cellsim .bar input[type=range]{flex:1;min-width:140px}
.cellsim .bar label{display:flex;gap:4px;align-items:center;cursor:pointer}
.cellsim .bar button{font-size:12px;padding:2px 9px;line-height:19px}
.cellsim .bar .sp{flex:1}
.cellsim .full{display:none}.cellsim.open .full{display:block}
.cellsim .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:10px 0 0}
.cellsim .cards div{background:var(--bg);border-radius:8px;padding:8px 11px;font-size:12px;color:var(--muted)}
.cellsim .cards b{display:block;font-size:17px;font-weight:600;color:var(--ink)}
.cellsim .cols{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:14px;margin-top:12px}
@media (max-width:760px){.cellsim .cols{grid-template-columns:minmax(0,1fr)}}
.cellsim .lst{display:flex;flex-direction:column;gap:4px}
.cellsim .lst button{text-align:left;font-size:12px;padding:4px 9px}
.cellsim h4{font-size:12px;font-weight:600;margin:10px 0 4px;color:var(--muted)}
.cellsim .det h3{font-size:15px;font-weight:600;margin:0 0 4px}
.cellsim .det p,.cellsim .det li{font-size:13px;margin:0 0 5px}
.cellsim .det ul{margin:0;padding-left:18px}
.cellsim .src,.cellsim .cnote{font-size:11px;color:var(--muted);word-break:break-word}
.cellsim .cnote{margin:8px 0 0}
.cellsim .radonly{display:none}.cellsim.rad .radonly{display:block}.cellsim.rad .cards.radonly{display:grid}
.cellsim button.radbtn{display:none}.cellsim.rad button.radbtn{display:inline-block}
.cellsim.surf .hint{display:none}
.cellsim.tl .zoom{bottom:46px}
.cellsim .otbox{margin-top:10px}
.cellsim .otbox canvas{display:block;width:100%;height:230px}
@media (max-width:760px){.cellsim .otbox canvas{height:190px}}
.cellsim .brows{display:flex;flex-direction:column;gap:3px;margin-top:8px}
.cellsim .brow{display:grid;grid-template-columns:minmax(150px,1.5fr) minmax(60px,3fr) minmax(120px,auto);gap:10px;align-items:center;padding:6px 8px;border-radius:7px;cursor:pointer}
.cellsim .brow:hover{background:rgba(125,150,195,0.10)}
.cellsim .bnm{font-size:12px;color:var(--ink)}
.cellsim .btag{font-size:10px;margin-left:7px;opacity:0.85}
.cellsim .bbar{position:relative;height:13px;background:rgba(125,150,195,0.14);border-radius:3px;overflow:hidden}
.cellsim .bghost{position:absolute;inset:0 auto 0 0;opacity:0.22;border-radius:3px}
.cellsim .bfill{position:absolute;inset:0 auto 0 0;transition:width .25s}
.cellsim .bwhen{font-size:12px;color:var(--muted);margin:6px 0 0}
.cellsim .bwhen.on{color:rgb(120,185,255)}
.cellsim .bfill{height:100%;border-radius:3px}
.cellsim .bval{font-size:12px;color:var(--muted);text-align:right;font-variant-numeric:tabular-nums}
.cellsim .bmore{display:none;grid-column:1/-1;font-size:11px;color:var(--muted);line-height:1.5;padding:4px 0 2px}
.cellsim .brow.open .bmore{display:block}
.cellsim .bsrc{opacity:0.75;margin-top:3px}
.cellsim p.warn{border-left:3px solid rgba(255,150,80,0.8);padding-left:9px}
@media (max-width:760px){.cellsim .brow{grid-template-columns:minmax(0,1fr) minmax(50px,1.4fr) auto;gap:7px}}`; document.head.appendChild(s); }

  /* ---- the cell's parts: made once, the same for every mount (fixed random seed) ---- */
  let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const onS = r => { const u = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - u * u); return [r * q * Math.cos(a), r * u, r * q * Math.sin(a)]; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const sc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const MAXC = Math.max(60, C.copies.max || 60), NREC = 1000, NRIBO = 560;
  const NC = [-0.22, 0, 0], RN = 0.4, G = [0.45, 0.02, 0.08], LYS = [0.18, -0.4, 0.12];
  const memb = [], nuc = [], rings = [], ribo = [], golgi = [], mito = [], rec = [], genes = [], mrna = [], ves = [], sig = [], endo = [], grb = [], med = [], adc = [], rodA = [], rodB = [];
  for (let i = 0; i < 1100; i++) memb.push(onS(1));
  for (let i = 0; i < 240; i++) nuc.push(add(NC, onS(RN)));
  const a0 = add(NC, [-0.2, -0.22, 0.05]), a1 = add(NC, [0.16, 0.24, 0.02]), b0 = add(NC, [-0.05, -0.25, -0.2]), b1 = add(NC, [-0.2, 0.2, -0.12]);
  for (let i = 0; i < 16; i++) { rodA.push(mix(a0, a1, i / 15)); rodB.push(mix(b0, b1, i / 15)); }
  const c0 = add(NC, [0.1, -0.2, -0.18]), c1 = add(NC, [0.26, 0.08, -0.1]), d0 = add(NC, [-0.28, 0.02, 0.2]), d1 = add(NC, [-0.08, 0.2, 0.24]);
  const brRods = [[], []]; for (let i = 0; i < 9; i++) { brRods[0].push(mix(c0, c1, i / 8)); brRods[1].push(mix(d0, d1, i / 8)); }
  const brPts = [mix(c0, c1, 0.8), mix(d0, d1, 0.7)];
  const hsr = mix(a0, a1, 0.62), adir = nrm([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]]);
  for (let i = 0; i < MAXC; i++) {
    let cp, ch;
    if (i === 0) cp = ch = hsr;
    else if (i === 1) cp = ch = mix(b0, b1, 0.62);
    else { cp = add(NC, onS(RN * 0.8 * Math.cbrt(rnd()))); ch = add(hsr, add(sc(adir, (rnd() - 0.5) * 0.26), onS(0.045 * rnd()))); }
    rings.push({cp, ch, u: onS(1), v: onS(1), ph: rnd() * 6.28});
  }
  for (let i = 0; i < NRIBO; i++) ribo.push({p: add(NC, onS(RN + 0.05 + rnd() * 0.2)), q: rnd()});
  for (let l = 0; l < 5; l++) for (let j = 0; j < 18; j++) { const a = (j / 17 - 0.5); golgi.push([G[0] + l * 0.035 - 0.12 * a * a, G[1] + a * 0.36, G[2] + (rnd() - 0.5) * 0.18]); }
  while (mito.length < 120) { const c = onS(0.6 + rnd() * 0.28); if (Math.hypot(c[0] - NC[0], c[1] - NC[1], c[2] - NC[2]) < 0.62) continue; const dir = onS(0.03); for (let k = -2; k <= 2; k++) mito.push(add(c, sc(dir, k))); }
  for (let i = 0; i < NREC; i++) rec.push(onS(1));
  for (let i = 0; i < 34; i++) genes.push(add(NC, onS(RN * 0.8 * Math.cbrt(rnd()))));
  for (let i = 0; i < 360; i++) { const d = onS(1); mrna.push({r: i, b: add(NC, sc(d, RN)), c: add(NC, sc(d, RN + 0.08 + rnd() * 0.15)), ph: rnd(), sp: 0.10 + rnd() * 0.06}); }
  for (let i = 0; i < 180; i++) ves.push({a: ribo[(i * 7) % NRIBO].p, b: golgi[(i * 3) % 90], c: rec[(i * 7) % NREC], ph: rnd(), sp: 0.07 + rnd() * 0.05});
  for (let i = 0; i < 360; i++) { const a = sc(rec[(i * 5) % NREC], 0.97), c = i % 2 === 0 ? genes[i % 34] : ribo[(i * 11) % NRIBO].p; sig.push({a, b: mix(a, c, 0.55), c, ph: rnd(), sp: 0.12 + rnd() * 0.08}); }
  for (let i = 0; i < 16; i++) endo.push(mix(G, rec[i * 31], 0.35 + rnd() * 0.4));
  for (let i = 0; i < 80; i++) grb.push(sc(rec[(i * 5) % NREC], 0.93));
  for (let i = 0; i < 18; i++) med.push(add(NC, onS(RN * 0.5 * Math.cbrt(rnd()))));
  for (let i = 0; i < 70; i++) adc.push({a: rec[(i * 13) % NREC], b: add(LYS, onS(0.05)), c: genes[i % 34], ph: rnd(), sp: 0.06 + rnd() * 0.04});
  const her3 = [], egfr = [], gab = [], spin = [], stress = [], repair = [], tmarks = [], tnf = [], ctcf = [];
  for (let i = 0; i < NREC; i += 6) her3.push({i, p: sc(nrm(add(rec[i], onS(0.035))), 1.035)});
  for (let i = 3; i < NREC; i += 40) egfr.push({i, p: sc(nrm(add(rec[i], onS(0.035))), 1.035)});
  for (let i = 0; i < 70; i++) gab.push(sc(rec[(i * 9) % NREC], 0.895));
  const P1 = add(NC, [0.04, 0.6, 0]), P2 = add(NC, [0.04, -0.6, 0]);
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, q = add(NC, [0.27 * Math.cos(a) * (0.4 + 0.6 * rnd()), 0, 0.27 * Math.sin(a) * (0.4 + 0.6 * rnd())]); for (let j = 1; j <= 7; j++) { spin.push(mix(P1, q, j / 7)); spin.push(mix(P2, q, j / 7)); } }
  for (let i = 0; i < 44; i++) { const a = mito[(i % 24) * 5 + 2], c = add(NC, sc(nrm([a[0] - NC[0], a[1] - NC[1], a[2] - NC[2]]), RN * 0.7)); stress.push({a, b: mix(a, c, 0.5), c, ph: rnd(), sp: 0.09 + rnd() * 0.06}); }
  const RP = [['atm', add(NC, [0.2, 0.1, 0.22])], ['chek2', add(NC, [0.02, -0.24, 0.2])], ['brca1', add(NC, [-0.26, -0.08, 0.16])], ['top1', add(NC, [0.0, 0.27, 0.12])]];
  for (const r of RP) for (let k = 0; k < 7; k++) repair.push(add(r[1], onS(0.035 * rnd())));
  const TR = (C.marks && C.marks.trunk) || [], BR = (C.marks && C.marks.branch) || [];
  for (const n of TR) { const c = add(NC, onS(RN * 0.62)), d = onS(0.09), rod = []; for (let k = -3; k <= 3; k++) rod.push(add(c, sc(d, k / 3))); tmarks.push({n, p: add(c, sc(d, 0.33)), rod}); }
  const TNF = [-0.62, -0.42, 0.32], CTC = add(NC, [0.24, -0.1, -0.2]);
  for (let k = 0; k < 9; k++) { tnf.push(add(TNF, onS(0.05 * rnd()))); ctcf.push(add(CTC, onS(0.04 * rnd()))); }
  /* radiation pools, made once. The beam travels along BD; BU and BV span the plane across it. */
  const BD = nrm([0.78, -0.56, 0.28]), BU = nrm([BD[1], -BD[0], 0]), BV = [BD[1] * BU[2] - BD[2] * BU[1], BD[2] * BU[0] - BD[0] * BU[2], BD[0] * BU[1] - BD[1] * BU[0]];
  const walk = (p, d, n, stp) => { const t = [p]; for (let i = 0; i < n; i++) { d = nrm(add(d, onS(0.55))); p = add(p, sc(d, stp)); t.push(p); } return t; };
  const inS = r => sc(onS(1), r * Math.cbrt(rnd()));
  const disc = r => { const a = rnd() * 6.283, q = r * Math.sqrt(rnd()); return add(sc(BU, q * Math.cos(a)), sc(BV, q * Math.sin(a))); };
  const rPh = [], rHit = [], rTrk = [], rDsb = [], rSsb = [], rRad = [];
  for (let i = 0; i < 64; i++) rPh.push({o: disc(1.25), ph: rnd()});
  for (let i = 0; i < 190; i++) { const p = inS(0.95); rHit.push({p, tf: rnd(), out: nrm(add(BD, onS(0.9))), trk: walk(p, nrm(add(BD, onS(0.6))), 16, 0.06)}); }
  for (let i = 0; i < 130; i++) rTrk.push({tf: rnd(), trk: walk(add(disc(0.95), sc(BD, -1.15)), nrm(add(BD, onS(0.35))), 38, 0.065)});
  for (let i = 0; i < 400; i++) rDsb.push({p: add(NC, inS(RN * 0.92)), tf: rnd(), fix: rnd(), keep: i % 25 === 7});
  for (let i = 0; i < 300; i++) rSsb.push({p: add(NC, inS(RN * 0.95)), ph: rnd()});
  /* Radicals: born where the electron ionised a water molecule, so they sit on the electron trails.
     Each walks a short way (as the square root of time, the way diffusion goes) and is then scavenged.
     Only the few born within a few nanometres of the DNA ever reach it: those carry reach = true. */
  for (let i = 0, guard = 0; rRad.length < 1500 && guard < 30000; i++, guard++) {
    const src = (i % 3) ? rTrk[i % rTrk.length] : rHit[i % rHit.length], s = src.trk;
    const j = 3 + (i * 7) % (s.length - 4), p = s[j];
    if (Math.hypot(p[0], p[1], p[2]) > 0.98) continue;                 // keep the ones in this cell
    const dn = Math.hypot(p[0] - NC[0], p[1] - NC[1], p[2] - NC[2]);   // how far from the nucleus
    rRad.push({p, dir: onS(1), tf: src.tf + (j / s.length) * 0.06,     // born just as its electron passes
      reach: dn < RN * 0.9 && rRad.length % 9 === 0});                 // the few close enough to reach DNA
  }
  const pile = [], shred = [];   // waste protein piling up, and the shredders (proteasomes), for the "clear" overlay
  while (pile.length < 170) { const q = inS(0.92); if (Math.hypot(q[0] - NC[0], q[1] - NC[1], q[2] - NC[2]) > RN + 0.06) pile.push({p: q, q: rnd()}); }
  for (let i = 0; i < 16; i++) shred.push(pile[i * 9].p);
  const stops = [[30, 14, 80], [125, 24, 115], [222, 62, 52], [250, 160, 32], [255, 246, 205]];
  const ramp = h => { h = Math.max(0, Math.min(1, h)) * 4; const i = Math.min(3, Math.floor(h)), t = h - i, a = stops[i], b = stops[i + 1]; return [a[0] + (b[0] - a[0]) * t | 0, a[1] + (b[1] - a[1]) * t | 0, a[2] + (b[2] - a[2]) * t | 0]; };
  const TEAL = [60, 215, 200], GREEN = [120, 235, 130], BLUE = [130, 190, 255];

  /* ---- general biology (no patient data): the seven steps, the drug mechanisms, the gene-group layers ---- */
  const STAGES = [
    ['Gene copies', 'A typical cell has 2 copies of ERBB2, the gene that holds the instructions for the HER2 receptor, one on each chromosome 17. A tumor can end up with many copies, either stacked inside a chromosome or on small loose DNA circles (ecDNA). Every copy is a template that can be read.'],
    ['Reading and export', 'Each gene copy is read letter by letter into messenger RNA, which leaves the nucleus through pores. Building RNA costs fuel for every letter, and more templates can mean more messages.'],
    ['Ribosomes build the protein', 'Ribosomes on the rough ER around the nucleus build HER2, 1,255 building blocks long, at roughly 4 units of fuel per block. Making protein is the largest single energy bill in most cells.'],
    ['Golgi and transport', 'The new receptor is folded, has sugars attached in the Golgi, and rides in small bubbles to the cell surface. Old receptors are pulled back in and recycled or broken down, so the supply line never stops.'],
    ['Receptors at the membrane', 'HER2 sits in the membrane with one end outside and an enzyme end inside. When receptors are this crowded they pair up and switch on without any outside signal.'],
    ['Signal relay', 'A switched-on pair passes the message inward along two main chains: PI3K-AKT-mTOR (toward the protein factories) and RAS-MAPK (toward the nucleus). Every hand-off spends a unit of fuel.'],
    ['Cell response', 'The signals reach the nucleus and the factories: growth genes switch on, the cell makes more of everything and takes in more sugar. This, not the receptor itself, is the large energy cost, and the mitochondria and sugar-burning pathways work harder to pay for it.']];
  const DRUG = {
    none: {fire: 1, name: 'None', g: ''},
    ab: {fire: 0.25, name: 'Trastuzumab + pertuzumab', g: 'Trastuzumab + pertuzumab (teal dots outside the cell): antibodies that sit on the outer part of HER2 and keep receptors from pairing; they also flag the cell for the immune system (not drawn). The gene copies and the factory keep running; the signal dims. How the drugs work is general knowledge; the size of the dimming here is simulated.'},
    adc: {fire: 0.3, name: 'Enhertu', g: 'Enhertu (trastuzumab deruxtecan): the antibody docks on HER2, the cell pulls it inside, and the attached chemotherapy is cut loose and travels to the DNA in the nucleus (teal dots moving inward). More receptors means more drug carried in. Mechanism is general knowledge; amounts here are simulated.'},
    tki: {fire: 0.08, name: 'Neratinib', g: 'Neratinib (teal dots just inside the membrane): a pill that enters the cell and blocks the inner, enzyme part of HER2, so the signal is not passed on. Mechanism is general knowledge; the dimming here is simulated.'},
    hdac: {fire: 0.55, name: 'HDAC blocker', g: 'HDAC blockers (teal dots on the DNA): DNA is wound on protein spools, and enzymes called HDACs keep it wound tight. Blocking them loosens the winding across the whole genome, so the cell reads genes it should not, among them ones that stop division or start cell death. There is no single route by which this kills a tumor cell. Mechanism is general knowledge; the dimming here is simulated.'},
    read: {fire: 0.5, rd: 0.15, rc: 0.5, name: 'Gene-reading blocker', g: 'Gene-reading blockers (teal dots on the gene copies): these stop the machine that copies genes into messages. Some block the switches that start it (CDK7, CDK9); others jam it on the DNA. Messages and proteins that are used up fast run out first, so a cell that needs a constant heavy supply of a few proteins may be hit harder. Mechanism is general knowledge; the drop in messages and receptors here is simulated.'},
    fold: {fire: 0.3, rc: 0.35, name: 'HSP90 blocker', g: 'HSP90 blockers (teal dots at the protein factories): HSP90 is a helper that holds certain proteins in their working shape. HER2 is among the proteins that depend on it most; without it HER2 is tagged and broken down, so fewer receptors reach or stay at the surface. Mechanism is general knowledge; the receptor drop here is simulated.'},
    clear: {fire: 0.7, name: 'Proteasome blocker', g: 'Proteasome blockers (teal dots on the shredders): the proteasome is the cell shredder for worn-out and misfolded protein. Block it and waste protein piles up (violet dots), which sets off the stress alarm. A cell that makes protein at a high rate makes more waste. Mechanism is general knowledge; the pile-up here is simulated.'}};
  const LAYG = {
    partners: 'HER2 has no known signal molecule of its own; it works by pairing. Its strongest partner is HER3 (gene ERBB3), the main on-ramp to the PI3K chain. Pertuzumab sits on the spot HER2 uses to pair with HER3. EGFR is another family member HER2 can pair with. GAB1 is a docking protein just under the membrane that collects the signal and passes it to both chains. On the map: lavender dots are HER3, blue dots are EGFR, and the warm dots just under the membrane are GAB1.',
    repair: 'DNA breaks all the time, and more so under chemotherapy. ATM is the alarm that senses a break, CHEK2 passes the alarm on, TP53 decides whether the cell pauses to repair or dies, and BRCA1 does one kind of accurate repair. TOP1 is the enzyme that unwinds DNA so it can be read and copied; the chemotherapy part of Enhertu traps TOP1 on the DNA, which causes breaks. Turn on Enhertu to see the drug arrive where this crew works.',
    division: 'To divide, a cell copies all its DNA and then builds a spindle: two poles with fibres that pull the copies apart. AURKA (Aurora A) organizes the poles. Division is among the costliest things a cell does. It is drawn here over the resting cell; in a real division the wall of the nucleus dissolves first.',
    stress: 'Cells have alarm chains as well as growth chains. MAP3K5 (also called ASK1) senses stress, such as the by-products of burning fuel in the mitochondria, and passes the alarm through MAP2K4 toward the nucleus. The outcome can be repair, a slowdown, or cell death. On the map: dots travelling from the mitochondria to the nucleus.',
    marks: 'Tumor cells pick up small spelling changes as they divide. Most do nothing to the cell; they work like a family name, showing which cells descend from which. Nothing on hand shows that these changes alter how the cell works, so the map marks where they sit in the DNA and leaves the energy picture unchanged. Blue marks are in about every tumor cell (the trunk); green marks are in part of the tumor (a branch).',
    other: 'TNFAIP3 (also called A20) is a brake on the NF-kB chain, which handles inflammation signals. CTCFL (also called BORIS) helps organize DNA and is normally active only in the testis; some tumors switch it on.'};
  /* radiation: rough textbook averages per gray (Gy) for X-rays of a few million volts and one cell about 15 micrometres across */
  /* The session, then the mending. RT_BEAM is the beam, RT_REP the hours after it, and the clock then holds
     at the settled state for RT_HOLD seconds -- some breaks are never mended, and that is what the whole
     treatment rests on -- before looping back to the start. */
  const RT_BEAM = 12, RT_GAP = 0.5, RT_REP = 16, RT_END = RT_BEAM + RT_GAP + RT_REP, RT_HOURS = 24, RT_HOLD = 7;
  const RADN = {ph: 250000, hit: 15, ion: 350000, oh: 90000, dsb: 30, pj: 1.8, degc: 0.00024};
  const RADG = [
    'The beam is made of X-ray photons: packets of light with no charge, each carrying up to a few million electron-volts, about a million times the energy of a photon of visible light.',
    'Nearly all of them pass straight through. A cell is mostly water and about 15 thousandths of a millimetre across, while a photon of this energy travels about 15 to 20 cm in water between hits. Of a few hundred thousand photons crossing the cell per gray, about 15 hit anything inside it.',
    'A hit means the photon strikes one electron in a molecule, usually water, and knocks it out at close to the speed of light. The photon carries on in a new direction with less energy. This is called Compton scattering.',
    'The freed electron does the damage. It travels a few millimetres, through hundreds of cells, tearing other electrons off molecules as it goes: tens of thousands of times before it stops, most densely at the end of its trail. So most of the damage in any one cell comes from electrons set loose in its neighbors.',
    'Is anything charged? For an instant, yes. A molecule that loses an electron is an ion, and within a trillionth of a second it falls apart into radicals: fragments with an unpaired electron that react with whatever is next to them. The cell does not hold a charge or store the energy. What stays is chemical damage.',
    'A cell is about 80% water, so most of what the electron hits is water, not DNA. Of roughly 100,000 ionisations per gray in the nucleus, only about 2,000 are in the DNA itself. Each ionised water molecule splits, and the piece that matters is the hydroxyl radical (written •OH): one oxygen, one hydrogen, one unpaired electron. Per gray a cell nucleus makes on the order of 90,000 of them.',
    'The radical does not travel through the cell. It takes a random walk of about 6 millionths of a millimetre (6 nanometres) over about 4 billionths of a second, and then glutathione, other sulfur-carrying molecules or a protein consumes it. Distance grows as the square root of time, which is how the dots here move. So only a radical born within a few nanometres of the DNA ever reaches it; the rest are scavenged, and on this map they simply fade out.',
    'When one does reach it, it pulls a hydrogen atom off the sugar backbone to pair its spare electron, leaving the DNA itself as a radical. Then oxygen decides: with oxygen present it adds on and the damage is chemically locked in, while without it glutathione can hand the hydrogen back and the lesion is undone. That is why cells starved of oxygen are about three times harder to kill, and why hypoxia in a tumor matters.',
    'Most of the damage arrives this way rather than from the electron striking DNA directly. "About two thirds indirect" is the usual teaching figure, but it is a round number, not a constant: measurements in cells run from about half to about 85%, lower when double-strand breaks are counted and higher when cell killing is, and the split shifts with the kind of radiation.',
    'Per gray, a cell gets roughly 1,000 breaks in one strand of the DNA ladder, a few thousand damaged letters, and 20 to 40 breaks through both strands. One-strand damage is mended within minutes using the other strand as the pattern. A double-strand break has no pattern next to it. Most are rejoined within hours; a few are joined wrongly or left open.',
    'A cell with wrongly joined or open breaks usually keeps working until it next tries to divide, and fails then. That is one reason a treated lesion changes over weeks, not hours. It is not the only ending: some cells die earlier by a built-in death programme, some make a mess of one division and leave unusable fragments, and some settle into a long rest and stop dividing. A rested cell is not always finished with: cells that looked settled after a large dose have been seen to start dividing again weeks later. Healthy cells get the same kinds of damage; shaping the dose to the target and splitting it into sessions is how the difference is made.',
    'The four stages run at very different speeds: energy deposited in a millionth of a billionth of a second, water split within a trillionth, radicals done reacting within billionths, repair over hours. They look simultaneous here because photons keep arriving all through a session, so while one electron is still ionising, an earlier one\'s radicals are already reacting and earlier breaks are already being repaired.',
    'On the energy map: a whole session leaves less energy in the cell than the cell burns by itself in a few seconds, and warms it by thousandths of a degree. Radiation works by where the energy lands, not by how much there is. What it does switch on is the repair crew (turn on the DNA repair group to see it light up).'];
  const RADKEY = 'Radiation key. Pale streaks: photons passing through, 1 drawn for about 2,500 real ones. White flash: a photon hitting an electron inside this cell, drawn one for one. Blue trails: electrons knocked loose, each dot a place where one tore another electron off a molecule; trails that start outside the cell are drawn 1 for about 100. A real electron of this energy runs on for millimetres, through hundreds of cells, so a trail here is only the short piece that crosses this one. White pops on the trails: a water molecule splitting, within a trillionth of a second. Pale green dots: hydroxyl radicals (•OH) from that water, 1 drawn for about 1,900; each drifts as the square root of time, the way diffusion goes, and nearly all fade without reaching anything, which is what scavenging looks like. The few that hold their brightness are the ones born within a few nanometres of the DNA. Their real walk is about 6 nanometres, roughly a thousandth of the width of this cell, so it is drawn far larger than life. Orange flickers in the nucleus: one-strand breaks, 1 for about 30. Pink: a break through both DNA strands, drawn one for one; most fade as the cell rejoins them, a few stay. How many of each: textbook averages per gray for a typical cell, scaled to the dose of one session. Where each lands, and the timing: simulated. The clock: the beam, then the mending over about a day, sped up, and then it holds at the ending for a few seconds, because the ending is the point, before the session plays again from the start. One-strand breaks go out in the first minutes, mended off the other strand; breaks through both strands take hours, and a few are never mended at all. That last number is what the whole treatment rests on: if every break were mended, radiation would do nothing. The share left unmended here is a drawn proportion in the range the literature gives, not a measurement of her cells, and whether a break was wrongly rejoined or simply left open is not told apart in this picture.';
  const CUKEY = 'Close-up key. The box is 24 nanometres of this cell beside one stretch of DNA, with every distance drawn to scale, which the big picture cannot do: there a radical\'s whole walk would be under one pixel. Measured, and to scale here: DNA is 2 nm across, a hydroxyl radical covers about 6 nm before something consumes it (the dashed line), and its distance grows as the square root of time. White pop: a water molecule splitting. Green dot: the radical from it. Radicals born above the dashed line fade out without arriving, which is the usual ending. Those born below it reach the strand, and the white flash is the moment one pulls a hydrogen off the sugar backbone. Then oxygen decides: pink means the damage is locked in, teal means a sulfur-carrying molecule handed the hydrogen back and the lesion is undone. '
    + 'What is NOT to scale, and matters. How crowded it is: a gray makes about 175 hydroxyl radicals in a cubic micrometre of water, so a box this small would see one only once in the number of boxes given at the top, for a whole session. The dots here are drawn thousands of times denser, or there would be nothing to watch. At molecular scale the damage radiation does is extremely sparse, and that is a real and surprising thing about it. Time: the walk takes billionths of a second and mending takes hours, and both run on the same few-second loop here. Arrival: every radical born inside 6 nm is drawn reaching the DNA, while a real one takes a three-dimensional random walk and many born that close still miss or are consumed first; 6 nm is an average, not a wall. Spacing: real ionisations come in small clusters along one electron\'s path rather than spread evenly, and clustered damage is the kind hardest to mend. And the DNA is drawn bare, where in a cell it is wound on proteins that soak up many radicals before they arrive. The share that sticks (about three quarters with normal oxygen, about a quarter with low) stands for the measured oxygen effect of roughly threefold; it is a drawn proportion, not a measurement of these molecules.';
  const CUNOTE = 'The close-up (\U0001f52c Close-up, with radiation on) is the same chain at the scale it happens on. A cell is about 15 micrometres across and a radical travels about 6 nanometres, so the whole of what the close-up shows would be about a thousandth of the width of the cell in the main picture. The "Oxygen: normal / low" button switches the ending: with oxygen most of the damage is locked in, without it most is handed back. That is why a tumor starved of oxygen is roughly three times harder to kill with radiation, and why oxygen in a tumor is something radiation doctors care about. Whether any part of her tumor is short of oxygen is not something the records on hand measure. One thing to hold on to while watching it: the distances are true but the crowd is not. A box this small would really see a radical only once in many hundreds of such boxes over a whole session, so what is drawn as a steady shower is in life a rare, scattered event. The key under the picture gives the number and lists what else is simplified.';
  const CMPKEY = 'Compare repair key. Two cells side by side, each the same close-up at the same scale, with exactly the same damage arriving: the radicals start in the same places at the same moments on both sides, because a tumor cell and a healthy cell take much the same damage per gray. The only difference drawn is what happens afterwards. On the left a locked-in break (pink) is mended and goes out quickly. On the right it stays far longer, and the running count under each strand is how many are open at that moment. The repair speeds here are an illustration, not a measurement: nothing on hand measures how fast a break is mended in either cell. What the records do show about the repair crew is in its own gene group.';
  const CMPNOTE = 'Why a healthy cell is not drawn with less damage. The same photons, the same water and the same radicals reach both, so a healthy cell in the beam gets much the same number of breaks per gray as a tumor cell. Drawing fewer of them in the healthy cell would teach something untrue. The real difference radiation treatment leans on is partly that the dose is shaped onto the target and split into sessions, and partly that cells differ in how well they mend what they get. That is why the comparison here holds the damage the same and changes only the clearing. Which repair genes are short in this tumor, if any, is in the DNA repair crew group, which reads from her records; how fast her tumor cells actually mend a break has not been measured, so the speeds here stand for the idea, not for her. It is an area of interest, and a fair question for the care team.';
  const SFKEY = 'Surface key. Nearly everything with a shape here was measured, and the measurements come from three experiments in the Protein Data Bank. The receptor: 6OGE, its whole outside part, and 3PP0 for the kinase inside the cell. Both antibodies: the gripping end of trastuzumab (red) and of pertuzumab (blue) were solved while bound to that very receptor in 6OGE, so where each one grips is measured, not a guess by us. Trastuzumab holds low down, near the membrane; pertuzumab covers the orange arm. The partner (green) and the growth signal held between them (yellow) come from 7MN5, a HER2 paired with HER3, laid onto this receptor by fitting the two experiments\' HER2 together, which agreed to about one angstrom, so the pair\'s shape is measured too. Distances are true: the 10 nm bar is the real scale. What is drawn, not measured. The stem of each antibody, because the experiment holds only the gripping end. The drug Enhertu carries, drawn as about eight beads on the stem, which is the usual number tied to one antibody, though the chemistry is not drawn. The helix through the membrane, and where the kinase sits under it, for the same reason as always: no experiment has them together with the rest. The membrane itself, as two sheets of heads 3 nm apart. How many receptors stand on the patch and where, since nothing measures that, only that a cell with many copies of the gene carries far more of them. And every movement on screen: a structure is one still picture, so the pairing, the gripping, the pulling inside and the breaking of DNA are all drawn, at a speed chosen so you can watch. Whether any of this is happening in her tumor right now is not something the records measure; what they do show about the gene and the drugs is in the gene groups and the treatment panel.';
  const SFNOTE = 'The surface close-up (🧬 Surface) swaps the whole-cell picture for a patch of the cell\'s own surface, at the scale the drugs work on. It is worth knowing what it shows. HER2 holds its pairing arm out all the time, where its cousins keep theirs folded away until a growth signal arrives; that is why extra copies of the gene matter so much, because more receptors on the surface means more pairs forming with nothing telling them to. The two antibodies attack that in different places, and the picture is not our arrangement: both were solved gripping this same receptor, so trastuzumab really does hold low down by the membrane and pertuzumab really does cover the arm. Enhertu is the same antibody as trastuzumab with about eight drug molecules tied on, and it works by being let in: the receptor carries it into the cell, the tie is cut, and the drug breaks DNA — the same kind of damage radiation makes, which is why the two are often talked about together. The key under the picture lists what is measured and what is drawn.';
  const RC = (C.rad && C.rad.courses) || [];
  /* Radiation and the repair comparison became the point of the panel, so switch both on once, even for a browser
     that saved a view before. After that the ☢ and ⇄ buttons decide, and this never runs again. */
  /* The surface labels used to ride on the cell's own Labels tick, so a browser that had turned the
     gene names off never saw them. They have their own tick now; switch it on once, whatever the
     other one says, and the two are independent from then on. */
  if (st.sflb === undefined) { st.sflb = true; save(); }
  if (!st.radOn1) {
    st.radOn1 = true; st.cmp = true;
    const k = (C.rad && C.rad.start) || (RC[0] && RC[0].k);
    if (k && RC.some(c => c.k === k)) { st.rad = k; st.radLast = k; }
    save();
    /* The panel also grew taller. A browser that saved a shorter height kept the old small picture,
       so drop that saved height once and let the new default stand; − / + set it again from there. */
    const hh = store.get('heights', {});
    if (hh[ID] && hh[ID] < 640) { delete hh[ID]; store.set('heights', hh); try { delete heights[ID]; } catch (e) {} }
  }
  /* ---------- the surface close-up: receptors in the membrane, and what the drugs do ----------
     Measured, all of it from the Protein Data Bank (build_her2_structure.py): the receptor itself,
     both antibodies gripping it where they really grip, and the partner it pairs with, laid on by
     fitting the two experiments' HER2 together to about one angstrom. What is drawn rather than
     measured is listed in SFKEY: the stem of each antibody, the drug it carries, the helix through
     the membrane, where the kinase sits under it, how the receptors are spread on the surface,
     and every movement, since a structure is one still picture. */
  const PR = (typeof HER2_STRUCT !== 'undefined' && HER2_STRUCT) || null;
  const SFC = {I: [90, 170, 255], II: [255, 150, 60], III: [120, 220, 150], IV: [230, 110, 190],
               tm: [235, 225, 120], kin: [200, 120, 255], sug: [150, 235, 225],
               her3: [110, 205, 175], nrg: [255, 235, 130], tras: [255, 95, 110], pert: [120, 225, 255],
               pay: [255, 175, 70], dna: [215, 185, 255], mem: [70, 95, 140]};
  /* One drawn bead per residue, every STEP-th: position, colour, and whether a sugar sits on it. */
  const sfPick = (pts, col, step, gl) => {
    const out = [];
    for (let i = 0; i < pts.length; i += step) {
      const q = pts[i];
      out.push({p: [q[1], q[2], q[3]], c: col, g: gl ? gl.indexOf(q[0]) >= 0 : false});
    }
    return out;
  };
  const sfDom = n => { for (const d of (PR ? PR.domains : [])) if (n >= d[0] && n <= d[1]) return SFC[d[2]]; return SFC.IV; };
  const SF = (() => {
    if (!PR || !PR.fabs) return null;
    const S = 2, o = {};
    o.her2 = [];
    for (let i = 0; i < PR.ecd.length; i += S) { const q = PR.ecd[i]; o.her2.push({p: [q[1], q[2], q[3]], c: sfDom(q[0]), g: PR.glyco.indexOf(q[0]) >= 0}); }
    o.her2 = o.her2.concat(sfPick(PR.tm, SFC.tm, 1), sfPick(PR.kin, SFC.kin, S));
    o.her3 = PR.partner ? sfPick(PR.partner.ecd, SFC.her3, S).concat(sfPick(PR.tm, SFC.tm, 1), sfPick(PR.kin, SFC.kin, S * 2)) : null;
    o.nrg = PR.partner ? sfPick(PR.partner.signal, SFC.nrg, 1) : null;
    o.tras = [].concat(...(PR.fabs.trastuzumab || []).map(c => sfPick(c, SFC.tras, S)));
    o.pert = [].concat(...(PR.fabs.pertuzumab || []).map(c => sfPick(c, SFC.pert, S)));
    /* the stem of the antibody: drawn, because 6OGE holds only the gripping end */
    const stem = (from, dir) => { const out = []; for (let i = 0; i < 26; i++) { const t = i / 25; out.push({p: [from[0] + dir[0] * 58 * t, from[1] + dir[1] * 58 * t, from[2] + dir[2] * 58 * t], c: SFC.tras, d: true}); } return out; };
    const fabTop = pts => { let b = pts[0]; for (const q of pts) if (q.p[1] > b.p[1]) b = q; return b.p; };
    o.trasStem = o.tras.length ? stem(fabTop(o.tras), [0.35, 0.9, 0.25]) : [];
    o.pertStem = o.pert.length ? stem(fabTop(o.pert), [-0.4, 0.88, -0.25]).map(x => ({p: x.p, c: SFC.pert, d: true})) : [];
    /* the drug Enhertu carries: about 8 per antibody, drawn as beads on the stem */
    o.pay = o.trasStem.length ? [2, 6, 10, 14, 17, 20, 23, 25].map(i => ({p: o.trasStem[Math.min(i, o.trasStem.length - 1)].p.slice(), c: SFC.pay, d: true})) : [];
    /* One anchor per named part, so the labels point at the thing itself rather than at a guess.
       Each is worked out from the measured coordinates: the top of the outside part, the middle of
       the pairing arm, the middle of the kinase, and so on. */
    const mid = (bs, f) => { const q = f ? bs.filter(f) : bs; if (!q.length) return null;
      return [0, 1, 2].map(i => q.reduce((t, b) => t + b.p[i], 0) / q.length); };
    const same = c => b => b.c === c;
    o.aTop = o.her2.reduce((t, b) => (!t || b.p[1] > t[1]) ? b.p.slice() : t, null);
    o.aArm = mid(o.her2, same(SFC.II));
    o.aKin = mid(o.her2, same(SFC.kin));
    o.aHer3 = o.her3 ? mid(o.her3, same(SFC.her3)) : null;
    o.aNrg = o.nrg ? mid(o.nrg) : null;
    o.aTras = mid(o.tras);
    o.aPert = mid(o.pert);
    o.aPay = o.pay.length ? o.pay[Math.floor(o.pay.length / 2)].p.slice() : null;
    return o;
  })();
  const SFHAVE = !!SF && SF.her2.length > 50 && !!SF.her3;
  /* The receptor's own parts, for the inside-the-cell view: the measured kinase, centred on itself
     so it can be put anywhere, and a cheap outline of the outside part for the crowd above. */
  const pwCentred = (pts, step) => {
    if (!pts || !pts.length) return [];
    const c = [0, 1, 2].map(i => pts.reduce((t, q) => t + q[i + 1], 0) / pts.length), out = [];
    for (let i = 0; i < pts.length; i += step) out.push([pts[i][1] - c[0], pts[i][2] - c[1], pts[i][3] - c[2]]);
    return out;
  };
  const PWKIN = PR ? pwCentred(PR.kin, 2) : [];
  const PWREC = PR ? pwCentred(PR.ecd, 10) : [];
  /* Where receptors stand on the patch of membrane, in angstroms. Drawn: nothing measures how
     they are spread, only that an amplified cell carries far more of them than a typical one. */
  const SFSPOT = [[0, 0], [62, 18], [-85, 40], [120, -70], [-130, -55], [40, -120], [-40, 110], [150, 80]];
  /* The story starts with HER2 doing its ordinary job, before any of this went wrong. Every number
     in these first scenes is general knowledge about the protein, not from anyone's records. */
  const SFSCENE = [
    [8, 'A healthy cell, quietly', 'This is where HER2 belongs. Every cell of the heart, the gut lining and the skin carries some, '
      + 'arm held out, waiting. A normal cell has roughly twenty to fifty thousand of them \u2014 enough to answer a signal, few enough that '
      + 'they rarely meet by chance. Nothing is happening here, and that is the point.', 'quiet'],
    [9, 'A real signal arrives, and is answered', 'A neighbouring cell releases a growth factor (yellow). A partner receptor catches it, '
      + 'HER2 grabs the partner with its arm, and the two kinases below the membrane switch each other on. This is the message that tells a cell to '
      + 'grow or repair, and it is exactly what the receptor is for.', 'signal'],
    [8, 'And then it is cleared away', 'Once the message is sent the pair is pulled into the cell, taken apart and either sent back up or broken '
      + 'down. That clearing is the brake: a healthy cell answers a signal and then puts the receiver away, so the next message starts from quiet.', 'cleared'],
    [7, 'A crowded surface', 'Now the same patch with the gene amplified. Every stalk is one HER2, and there are perhaps a hundred times as many as on the healthy cell two scenes back. Nothing has told them to do anything: with this many, arms out, pairs form by sheer crowding, and the clearing cannot keep up.', 'crowded'],
    [9, 'Two receptors pair, and the signal goes in', 'A partner (green) brings a growth signal (yellow) and HER2 grabs it with the orange arm. Below the membrane the two purple kinases meet and switch each other on. That is the message to grow.', 'pair'],
    [8, 'Trastuzumab grips low on the receptor', 'The red clamp is the business end of trastuzumab, on domain IV, right down by the membrane, exactly where the experiment found it. It also flags the cell for the immune system, which is not drawn.', 'tras'],
    [8, 'Pertuzumab covers the arm', 'The blue clamp sits on the orange arm itself, the part HER2 needs in order to pair. With it covered, the pair cannot form and the message is never sent.', 'pert'],
    [12, 'Enhertu: the same grip, carrying a drug', 'Enhertu is trastuzumab with about eight drug molecules tied to it (orange beads). It grips, the receptor and antibody are pulled inside, the tie is cut, and the drug goes to work on the DNA \u2014 the same kind of break radiation makes.', 'adc']];

  /* ---- Inside the cell: what the signal does once it is through the membrane ----
     The molecules are measured: PATHWAY_STRUCT holds one backbone point every few residues for
     each of them, in angstroms, from the Protein Data Bank. Four of the pairs were solved
     together, so those grips are measured too. Everything about where they sit, how far apart
     they are and how they move is drawn: a cell is thousands of times bigger than these, and at
     true spacing they would be specks. PWKEY says so on the canvas. */
  const PW = (typeof PATHWAY_STRUCT !== 'undefined' && PATHWAY_STRUCT) || null;
  const PWHAVE = !!PW && !!PW.mols && !!PW.mols.ras && !!PR;
  const PWC = {kin: SFC.kin, tail: [170, 190, 225], p: [255, 220, 90], grb2: [120, 225, 255],
               sos1: [255, 150, 60], ras: [120, 220, 150], braf: [255, 125, 160], mek1: [255, 175, 70],
               erk2: [160, 255, 200], pi3k: [120, 180, 255], p85: [150, 165, 215], akt1: [255, 200, 110],
               mtor: [210, 140, 255], mlst8: [170, 150, 210], pten: [110, 235, 255],
               grb7: [255, 160, 210], htail: [205, 220, 250],
               shc1: [150, 215, 255], s6k: [255, 165, 140], irs1: [200, 200, 235], raf1: [255, 150, 185],
               erbb3: [185, 170, 255],
               lip: [255, 120, 185], mem: SFC.mem, dna: SFC.dna, gene: [235, 242, 255]};
  /* Anything of hers a scene wants to say. Keyed by the scene's own key, so a scene named in
     CELL_DATA.pw gets that sentence appended to its caption and a scene not named there simply
     does not. Never a number in this file: the scenes are general biology, and every figure
     about the patient lives in CELL_DATA.pw.<scene>.line in the private data file. */
  const PWX = (C.pw || {});
  /* How well attested each arrow is, from OmniPath via build_pathway_evidence.py. Public, nothing
     about the patient. PWEV('MAPK1','SOS1') gives that step's paper and database counts. */
  const PWE = (typeof PATHWAY_EV !== 'undefined' && PATHWAY_EV) || null;
  const PWEV = (a, b) => (PWE && PWE.edges || []).find(e => e.from === a && e.to === b) || null;
  const pwCite = (a, b) => { const e = PWEV(a, b); return e && e.in_omnipath
    ? e.papers + ' paper' + (e.papers === 1 ? '' : 's') + ', ' + e.databases + ' databases' : ''; };
  /* one drawn bead per stored point of a measured chain; PWA turns its angstroms into layout units */
  const PWA = 1.15;
  const pwMol = k => (PW && PW.mols[k]) || null;
  /* Where each molecule stands in each scene. Layout units, not angstroms: drawn, not measured. */
  const PWSCENE = [
    [10, 'Two kinases, and the message is a shape', 'Below the membrane each receptor carries a kinase (purple) and a '
      + 'long floppy tail. When two receptors pair, each kinase switches the other on, and they stick phosphate groups (yellow) along '
      + 'both tails. Nothing has been made and nothing has moved yet: the cell has simply changed the shape of something it already had.', 'tails', 'seconds'],
    [10, 'A docking site appears, and something sticks to it', 'Each phosphate on the tail is a handle. GRB2 (blue) is already '
      + 'drifting about in the cell doing nothing; its grabbing end fits a phosphate exactly, so it sticks. That is the whole mechanism of this '
      + 'pathway \u2014 not messengers being sent, but handles appearing and proteins falling onto them.', 'dock', 'seconds'],
    [11, 'A second adaptor, and the gene next door', 'GRB7 (pink) docks on the same kind of handle, and this one is '
      + 'measured against the receptor itself: the pale piece in its grip is ten residues of the HER2 tail around phosphotyrosine 1139, '
      + 'solved while GRB7 was holding it. GRB7\u2019s gene sits right beside the receptor\u2019s on chromosome 17, so the stretch of DNA '
      + 'that gets copied over and over usually carries both.', 'grb7', 'seconds'],
    [11, 'RAS is a switch, and SOS1 flips it', 'GRB2 is holding SOS1 (orange), and SOS1 grips RAS (green) and makes it drop the '
      + 'worn-out GDP it holds so a fresh GTP can take its place. RAS with GTP is ON. This grip is measured: one experiment caught SOS1 and RAS '
      + 'together, and that is the pair you are looking at.', 'ras', 'seconds'],
    [12, 'The relay to the nucleus', 'Switched-on RAS pulls BRAF (pink) to the membrane and wakes it. BRAF switches on MEK1 (amber), MEK1 '
      + 'switches on ERK2 (pale green), and ERK2 travels into the nucleus and turns genes on. BRAF and MEK1 were solved gripping each other, so that '
      + 'handover is measured. Three steps, because each one is a place the cell can turn the message up or down.', 'relay', 'minutes'],
    [12, 'The other branch: stay alive, keep growing', 'The same tail also calls PI3K (blue) down to the membrane, where it turns a '
      + 'lipid of the membrane itself into a message (pink). AKT (amber) has an end that only sticks to that lipid, so it gathers where the message is, '
      + 'and drives growth and survival through mTOR (purple). PTEN (cyan) is the brake: it wipes the lipid message off again.', 'akt', 'minutes'],
    [11, 'Why more receptors change everything', 'None of this machinery is faulty, and none of it is a target of her antibodies: '
      + 'the drugs work above the membrane. What amplification changes is how often the message starts. With a crowded surface, pairs keep forming '
      + 'with nothing asking them to, both branches run continuously, and the nucleus keeps being told to grow \u2014 and part of what it makes is more receptor.', 'loop', 'without stopping'],
    [12, 'It is a controller, not a pipeline', 'Everything so far pointed one way, which makes this look like a chain of '
      + 'commands. It is not. Switched-on ERK2 reaches back and turns SOS1 down, so the pathway throttles its own input. mTOR does the '
      + 'same to the branch that woke it. PTEN wipes the lipid message off the membrane. The blunt ends are brakes, not arrows: a '
      + 'healthy cell holds this thing steady with them, and the message dies down on its own once the growth signal stops.', 'brakes', 'minutes to hours'],
    [12, 'Where her drugs can and cannot reach', 'The membrane is the dividing line. Antibodies are large proteins that stay outside '
      + 'it: they grip the receptor\u2019s outer part, block pairing, or carry a payload inside, but nothing below the membrane in this '
      + 'picture is touched by them directly. A kinase blocker is a small molecule that gets into the cell and jams the kinase itself '
      + '\u2014 the purple part, just under the membrane \u2014 which is why that kind of drug can act where an antibody cannot, and why '
      + 'small molecules are the ones usually asked about for disease in the brain.', 'reach', null],
    [13, 'How many of these are running at once', 'Every scene so far has drawn one of each, because that is the only way to '
      + 'see a shape. A cell is not like that. Receptors sit in the membrane in their hundreds of thousands, and the adaptors, the switch '
      + 'and the kinases inside are there in comparable numbers, so the handful of steps you just watched is not happening once. It runs in '
      + 'parallel, continuously, all over the cell. That is what amplification buys: not a faster pathway, but far more copies of the same '
      + 'one running at the same moment. The pair in the middle is the one you have been watching.', 'many', null]];
  const PWKEY = 'Inside the cell, key. Arrow weight: how many papers stand behind that step, from OmniPath '
    + '(a hair-thin line is a step with one or two papers; a thick one has hundreds). A blunt end is a brake, '
    + 'not a push. The time beside each title is roughly how long that step takes in a living cell: textbook '
    + 'ranges, general biology, not measured in anyone. What is measured: the shape and the size of every molecule here. Each is drawn from a '
    + 'public experiment in the Protein Data Bank, one bead every few building blocks, and they are all drawn to one scale, so a molecule twice '
    + 'the width of another really is about twice as wide. Five of them were solved while holding their partner, so those grips are measured as '
    + 'well, not arranged by us: SOS1 holding RAS, BRAF holding MEK1, PI3K with its p85 brake, mTOR with mLST8, and GRB7 holding a piece of the '
    + 'HER2 tail itself \u2014 the one contact here that is the receptor\u2019s own. The receptor kinase is the '
    + 'same measured one as in the surface close-up. What is drawn, not measured: where any of them sits, how far apart they are, which way up '
    + 'they face, and all the movement. A real cell is thousands of times bigger than these molecules and packed solid with others, so nothing '
    + 'here could be drawn at true spacing and still be visible. Also drawn: the receptor tails, the phosphate groups, the lipid message, the '
    + 'membrane, the nucleus and the arrows. Whether any of this is running in her tumor right now is not something the records measure.';
  const PWNOTE = 'The inside-the-cell view (\u2699 Inside the cell) follows the signal on from where the surface close-up leaves it. '
    + 'It is worth saying plainly what a signalling pathway is, because the word suggests something travelling, and nothing does. Each step is '
    + 'a shape change that makes a handle, and a protein already floating nearby falls onto that handle. Two branches come off the same tail: '
    + 'one through RAS, BRAF, MEK and ERK into the nucleus, which is mostly about dividing; one through PI3K and AKT to mTOR, which is mostly '
    + 'about staying alive and growing. Both have brakes built in \u2014 the pair gets cleared away, and PTEN wipes the lipid message \u2014 and '
    + 'both run off the same thing: how often two receptors meet. That is why the number of receptors on the surface matters so much, and it is '
    + 'also why the antibodies work where they do, above the membrane, rather than anywhere in this picture. The key under the picture lists what '
    + 'is measured and what is drawn.';

  /* The viewer's time window and locked cursor. Read here, outside mount(), because inside it W is
     the canvas width: the page declares both with let, so neither is a property of window. */
  const tlWin = () => (typeof W !== 'undefined' && W && isFinite(W.a) && isFinite(W.b)) ? W : null;
  const tlLock = () => (typeof LOCK !== 'undefined' && LOCK && isFinite(LOCK.t)) ? LOCK.t : null;
  const tlSpan = ms => { const d = ms / 86400000;
    return d >= 730 ? (d / 365.25).toFixed(1) + ' years' : d >= 60 ? Math.round(d / 30.44) + ' months' : Math.round(d) + ' days'; };
  const tlFmt = t => { const d = new Date(t); return MON3[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const LKEYS = Object.keys(LAYG).filter(k => LY[k]);

  function mount(body, h) {
    if (body._cellStop) body._cellStop();
    body.innerHTML = '';
    const root = el('div', 'cellsim' + (st.open ? ' open' : '') + (RC.some(c => c.k === st.rad) ? ' rad' : '')), stage = el('div', 'stage'); stage.style.height = h + 'px';
    const cv = el('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'A tumor cell in 3D; brighter areas use more energy. Simulated.');
    const zoomBox = el('div', 'zoom'), zin = el('button', '', '+'), zout = el('button', '', '−'), zre = el('button', 'txt', 'Reset');
    zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out');
    zoomBox.append(zin, zout, zre);
    stage.append(cv, el('div', 'hint', 'Drag to turn · + − to zoom · brighter = more energy (simulated)'), zoomBox);
    root.appendChild(stage);
    const ctx = cv.getContext('2d');
    let W = 600, H = h, dpr = 1, yaw = 0.6, pit = 0.22, zoom = 1, drag = false, lx = 0, ly = 0, wv = st.where === 'chrom' ? 1 : 0, tl = 0, playing = true, focus = -1, last = performance.now(), vis0 = true, dead = false, rt = 0, hold = 0, sfT = 0, pwT = 0, dimF = 1, R = RC.find(c => c.k === st.rad) || null, cuFit = null;
    const SFROOM = () => SFHAVE && !PHONEW() && W >= 420 && H >= 260;   // the surface view needs this much canvas
    const PWROOM = () => PWHAVE && !PHONEW() && W >= 520 && H >= 300;   // the pathway needs more: it is a whole cascade
    const PHONEW = () => window.matchMedia('(max-width:760px)').matches;   // phones draw the page finer than their own points, so a width test alone no longer means "not a phone"
    const CUROOM = () => !PHONEW() && W >= 480 && H >= 215;   // the close-up needs this much canvas to be worth drawing
    const size = () => { dpr = window.devicePixelRatio || 1; W = cv.clientWidth || 600; H = cv.clientHeight || h;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      root.classList.toggle('tl', TLROOM());   // the zoom buttons move up when the strip is there
      if (cuFit) cuFit(); };
    const L = k => !!st.layers[k] && !!LY[k];

    /* short row: always shown */
    const bar0 = el('div', 'bar'), play = el('button', '', 'Pause');
    bar0.appendChild(play);
    const cpBtns = (C.copies.presets || []).map(p => { const b = el('button', '', p.label); b.onclick = () => setCopies(p.n); bar0.appendChild(b); return [p, b]; });
    const radTog = el('button', '', '☢ Radiation'); if (RC.length) bar0.appendChild(radTog);
    const prTog = el('button', '', ''); if (SFHAVE) bar0.appendChild(prTog);
    const pwTog = el('button', '', '⚙ Inside the cell'); if (PWHAVE) bar0.appendChild(pwTog);
    const cuTog = el('button', 'radbtn', '🔬 Close-up'), o2Tog = el('button', 'radbtn', ''), cmpTog = el('button', 'radbtn', '⇄ Compare repair');
    if (RC.length) { bar0.append(cuTog, o2Tog, cmpTog); }
    bar0.appendChild(el('span', 'sp'));
    const exp = el('button', '', ''); bar0.appendChild(exp);
    root.appendChild(bar0);
    if (RC.length) root.appendChild(el('p', 'cnote radonly', RADKEY));
    const cuKey = el('p', 'cnote radonly', CUKEY); if (RC.length) root.appendChild(cuKey);
    const cmpKey = el('p', 'cnote radonly', CMPKEY); if (RC.length) root.appendChild(cmpKey);
    const prKey = el('p', 'cnote', SFKEY); if (SFHAVE) root.appendChild(prKey);
    const pwKey = el('p', 'cnote', PWKEY); if (PWHAVE) root.appendChild(pwKey);
    /* One picture at a time: the surface and inside views each replace the whole cell rather than
       sitting on top of it, and they replace each other, so only ever one is on. */
    const sfOn = () => st.prot && !st.path && SFROOM();
    const pwOn = () => st.path && PWROOM();
    /* Both close-up buttons stay on the row whenever there is room for their view, whichever
       view is showing. They used to hide each other, and because the surface close-up is on by
       default that left a new visitor with no "Inside the cell" button at all: the only way in
       was to go back to the whole cell first, which nobody would guess. The one that is showing
       reads "Whole cell" and leaves; the other names the view it opens and switches straight to it. */
    const markPr = () => { const room = SFROOM(), on = sfOn(), proom = PWROOM(), pon = pwOn();
      prTog.textContent = on ? '← Whole cell' : '🧬 Surface close-up';
      prTog.classList.toggle('on', on); prTog.style.display = room ? '' : 'none'; prKey.style.display = on ? '' : 'none';
      pwTog.textContent = pon ? '← Whole cell' : '⚙ Inside the cell';
      pwTog.classList.toggle('on', pon); pwTog.style.display = proom ? '' : 'none'; pwKey.style.display = pon ? '' : 'none';
      root.classList.toggle('surf', on || pon); };
    prTog.onclick = () => { st.prot = !st.prot; st.path = false; save(); markPr(); markCu(); showDetail(); };
    pwTog.onclick = () => { st.path = !st.path; if (st.path) st.prot = false; save(); markPr(); markCu(); showDetail(); };
    const setOpen = o => { st.open = o; save(); root.classList.toggle('open', o); exp.textContent = o ? 'Fewer settings ▴' : 'Expand settings ▾'; exp.setAttribute('aria-expanded', o); };
    exp.onclick = () => setOpen(!st.open);

    /* everything else: shown when expanded */
    const full = el('div', 'full'); root.appendChild(full);
    const group = (label, opts, get, set) => { const b = el('div', 'bar'); b.appendChild(el('span', 'lab', label)); const bs = opts.map(([v, t]) => { const x = el('button', '', t); x.onclick = () => { set(v); mark(); }; b.appendChild(x); return [v, x]; }); const mark = () => bs.forEach(([v, x]) => x.classList.toggle('on', v === get())); mark(); full.appendChild(b); return b; };
    group('Direction', [['both', 'Both'], ['out', 'Making HER2 (inside out)'], ['in', 'HER2 signal (outside in)']], () => st.mode, v => { st.mode = v; save(); });
    const bt = el('div', 'bar'), tls = el('input'); tls.type = 'range'; tls.min = 0; tls.max = 100; tls.step = 1; tls.value = 0; tls.setAttribute('aria-label', 'Build-up');
    bt.append(el('span', 'lab', 'Build-up'), tls); full.appendChild(bt);
    const bc = el('div', 'bar'), cpl = el('span', 'lab', ''), cps = el('input'); cps.type = 'range'; cps.min = 2; cps.max = C.copies.max || 60; cps.step = 1; cps.setAttribute('aria-label', 'Gene copies');
    bc.append(cpl, cps); full.appendChild(bc);
    const bw = group('Where the copies sit', [['circle', 'Loose DNA circles'], ['chrom', 'Inside chromosome 17']], () => st.where, v => { st.where = v; save(); });
    if (C.where_note) bw.appendChild(el('span', 'src', C.where_note));
    const drugcap = el('p', 'cnote');
    const showDrug = () => { const d = DRUG[st.drug]; drugcap.textContent = st.drug === 'none' ? '' : d.g + (C.drugs && C.drugs[st.drug] ? ' ' + C.drugs[st.drug] : ''); };
    group('Add a drug', Object.keys(DRUG).map(k => [k, DRUG[k].name]), () => st.drug, v => { st.drug = v; save(); showDrug(); });
    const br = el('div', 'bar'); br.appendChild(el('span', 'lab', 'Add radiation'));
    const radBtns = [['none', 'None']].concat(RC.map(c => [c.k, c.label])).map(([k, t]) => { const x = el('button', '', t); x.onclick = () => setRad(k); br.appendChild(x); return [k, x]; });
    if (RC.length) full.appendChild(br);
    const bs = el('div', 'bar'); bs.appendChild(el('span', 'lab', 'Show'));
    for (const [k, t] of [['nb', 'Neighbor genes copied along'], ['oth', 'Other gene findings'], ['lb', 'Labels on the cell'], ['sflb', 'Labels in the surface close-up'], ['pwlb', 'Labels inside the cell']]) { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = !!st[k]; c.onchange = () => { st[k] = c.checked; save(); }; l.append(c, t); bs.appendChild(l); }
    full.appendChild(bs);
    const cards = el('div', 'cards'), k1 = el('b'), k2 = el('b'), k3 = el('b');
    for (const [t, b] of [['Gene copies per tumor cell', k1], ['Receptors on surface (rough, model)', k2], ['Share of protein making (rough, model)', k3]]) { const d = el('div'); d.append(b, t); cards.appendChild(d); }
    const rcards = el('div', 'cards radonly'), r1 = el('b'), r2 = el('b'), r3 = el('b'), r4 = el('b'), r5 = el('b'), r6 = el('b');
    for (const [t, b] of [['Photons crossing this cell, one session', r1], ['Photons that hit something inside it', r2], ['Molecules that lose an electron', r3], ['Hydroxyl radicals made from water', r6], ['Breaks through both DNA strands (20 to 40 per gray)', r4], ['Energy left in the cell, one session', r5]]) { const d = el('div'); d.append(b, t + ' · rough'); rcards.appendChild(d); }
    full.append(cards, rcards, drugcap);
    const cols = el('div', 'cols'), left = el('div'), det = el('div', 'det'); cols.append(left, det); full.appendChild(cols);
    left.appendChild(el('h4', '', 'Steps'));
    const sl = el('div', 'lst'); left.appendChild(sl);
    const sb = STAGES.map((s, i) => { const b = el('button', '', (i + 1) + '. ' + s[0]); b.onclick = () => setFocus(i); sl.appendChild(b); return b; });
    let lb = [];
    if (LKEYS.length) {
      left.appendChild(el('h4', '', 'More gene groups (each adds a layer)'));
      const ll = el('div', 'lst'); left.appendChild(ll);
      lb = LKEYS.map(k => { const b = el('button', L(k) ? 'on' : '', LY[k].t); b.onclick = () => { const o = !L(k); st.layers[k] = o; save(); b.classList.toggle('on', o); if (o) { focus = -1; sb.forEach(x => x.classList.remove('on')); showLayer(k); endBuild(); } else showDetail(); }; ll.appendChild(b); return b; });
    }
    if (C.note) full.appendChild(el('p', 'cnote', C.note));
    const fill = (title, g, gh, e, eh, s) => {
      det.replaceChildren(el('h3', '', title));
      if (g) { det.appendChild(el('h4', '', gh)); (Array.isArray(g) ? g : [g]).forEach(x => det.appendChild(el('p', '', x))); }
      if (e && e.length) { det.appendChild(el('h4', '', eh)); const ul = el('ul'); e.forEach(x => ul.appendChild(el('li', '', x))); det.appendChild(ul); }
      if (s) det.appendChild(el('p', 'src', 'Source: ' + s));
    };
    /* The paragraph that explains whichever picture is on screen, added after the usual ones. */
    const viewNotes = () => (st.prot && SFHAVE ? [SFNOTE] : []).concat(st.path && PWHAVE ? [PWNOTE] : []);
    const showDetail = () => {
      if (focus >= 0) { const s = STAGES[focus], d = C.stages[focus] || {}; fill((focus + 1) + '. ' + s[0], s[1], 'What happens (general biology)', d.e, 'In the data', d.s); return; }
      if (R) { const g = st.closeup ? RADG.concat(st.cmp ? [CUNOTE, CMPNOTE] : [CUNOTE]) : RADG; fill(R.name, g.concat(viewNotes()), 'What a photon does to a cell (general physics, not from her records)', (R.e || []).concat(C.rad.caveat || []), 'In the data', R.s); return; }
      const o = C.overview || {}, extra = (o.items || []).concat(viewNotes());
      fill(o.h || 'In the data', '', '', extra, 'Pick a step or a gene group to see what the records show for it', o.s);
    };
    const showLayer = k => fill(LY[k].t, LAYG[k], 'What these do (general biology)', LY[k].e, 'In the data', LY[k].s);
    const endBuild = () => { if (tl < 1) { tl = 1; tls.value = 100; setPlay(false); } };
    const setFocus = i => { focus = focus === i ? -1 : i; sb.forEach((b, j) => b.classList.toggle('on', j === focus)); if (focus >= 0) endBuild(); showDetail(); };
    const big = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : n >= 1e4 ? Math.round(n / 1000) + ' thousand' : String(Math.round(n));
    const markRad = () => {
      radBtns.forEach(([k, x]) => x.classList.toggle('on', k === (R ? R.k : 'none'))); radTog.classList.toggle('on', !!R); root.classList.toggle('rad', !!R);
      if (!R) return;
      r1.textContent = 'about ' + big(R.per * RADN.ph); r2.textContent = 'about ' + big(R.per * RADN.hit); r3.textContent = 'about ' + big(R.per * RADN.ion);
      r4.textContent = 'about ' + big(R.per * RADN.dsb); r5.textContent = (R.per * RADN.pj).toFixed(1) + ' pJ, warms it ' + (R.per * RADN.degc).toFixed(4) + ' °C';
      r6.textContent = 'about ' + big(R.per * RADN.oh);
    };
    const setRad = k => {
      R = RC.find(c => c.k === k) || null; st.rad = R ? R.k : 'none'; if (R) st.radLast = R.k; save(); rt = 0; hold = 0; markRad();
      if (R) { focus = -1; sb.forEach(x => x.classList.remove('on')); endBuild(); }
      showDetail();
    };
    radTog.onclick = () => setRad(R ? 'none' : (st.radLast || (C.rad && C.rad.start) || RC[0].k));
    const markCu = () => {
      const room = CUROOM() && !sfOn() && !pwOn(), on = st.closeup && room;
      cuTog.classList.toggle('on', on); cuTog.style.display = room ? '' : 'none';   // no room on a phone or a short panel
      o2Tog.textContent = st.o2 === 'low' ? 'Oxygen: low' : 'Oxygen: normal'; o2Tog.classList.toggle('on', st.o2 === 'low');
      o2Tog.style.display = on ? '' : 'none'; cuKey.style.display = on ? '' : 'none';
      const other = sfOn() || pwOn();
      radTog.style.display = other ? 'none' : '';   // radiation belongs to the whole-cell view
      radBtns.forEach(([, x]) => { x.style.display = other ? 'none' : ''; });
      cmpTog.style.display = on ? '' : 'none'; cmpTog.classList.toggle('on', !!st.cmp); cmpKey.style.display = (on && st.cmp) ? '' : 'none';
    };
    cuFit = () => { markCu(); markPr(); };
    cuTog.onclick = () => { st.closeup = !st.closeup; save(); markCu(); showDetail(); };
    o2Tog.onclick = () => { st.o2 = st.o2 === 'low' ? 'norm' : 'low'; save(); markCu(); };
    cmpTog.onclick = () => { st.cmp = !st.cmp; save(); markCu(); showDetail(); };
    markCu(); markPr();
    const setPlay = p => { playing = p; play.textContent = p ? 'Pause' : 'Play'; };
    play.onclick = () => { if (playing) setPlay(false); else { if (tl >= 1) tl = 0; setPlay(true); } };
    tls.oninput = () => { tl = tls.value / 100; setPlay(false); };
    const kpi = () => {
      const n = 20000 * Math.pow(st.copies / 2, 1.6), share = n * 1255 / 1.2e12 * 100, pre = (C.copies.presets || []).find(p => p.n === st.copies);
      cpl.textContent = 'Gene copies: ' + st.copies; cps.value = st.copies;
      k1.textContent = st.copies + (pre && pre.tag ? ' (' + pre.tag + ')' : '');
      k2.textContent = n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : Math.round(n / 1000) + ' thousand';
      k3.textContent = share < 0.01 ? 'under 0.01%' : share.toFixed(2) + '%';
      cpBtns.forEach(([p, b]) => b.classList.toggle('on', p.n === st.copies));
    };
    const setCopies = n => { st.copies = Math.max(2, Math.min(MAXC, +n)); save(); kpi(); };
    cps.oninput = () => setCopies(cps.value);
    const setZoom = z => { zoom = Math.max(0.5, Math.min(4, z)); };
    zin.onclick = () => setZoom(zoom * 1.25); zout.onclick = () => setZoom(zoom / 1.25); zre.onclick = () => { zoom = 1; yaw = 0.6; pit = 0.22; };
    const tlPress = e => {
      if (!TLROOM()) return false;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (y < H - TLH - 6) return false;
      for (const h of tlHit) if (x >= h.x - 3 && x <= h.x + h.w + 3) { setRad(h.k); return true; }
      const w = tlWin();
      if (w && typeof setLock === 'function') {
        const t = w.a + (w.b - w.a) * Math.max(0, Math.min(1, (x - 12) / Math.max(1, W - 24)));
        setLock(t);   // the same cursor every other panel follows
      }
      return true;
    };
    const sfPress = e => {
      if (!sfOn() || !sfDots.length) return false;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      for (const d of sfDots) if (x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h) {
        let acc = 0; for (let i = 0; i < d.i; i++) acc += SFSCENE[i][0];
        sfT = acc + 0.01;            // the start of that scene, on the same loop
        return true;
      }
      return false;
    };
    const pwPress = e => {
      if (!pwOn() || !pwDots.length) return false;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      for (const d of pwDots) if (x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h) {
        let acc = 0; for (let i = 0; i < d.i; i++) acc += PWSCENE[i][0];
        pwT = acc + 0.01;            // the start of that scene, on the same loop
        return true;
      }
      return false;
    };
    cv.addEventListener('pointerdown', e => { if (tlPress(e) || sfPress(e) || pwPress(e)) return; drag = true; lx = e.clientX; ly = e.clientY; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* no capture */ } cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', e => { if (!drag) return; yaw += (e.clientX - lx) * 0.008; pit = Math.max(-1.3, Math.min(1.3, pit + (e.clientY - ly) * 0.008)); lx = e.clientX; ly = e.clientY; });
    const up = () => { drag = false; cv.style.cursor = 'grab'; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.08 : 0.926)); }, {passive: false});

    const proj = p => { const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit); const x = p[0] * cy + p[2] * sy, z0 = -p[0] * sy + p[2] * cy, y = p[1] * cp - z0 * sp, z = p[1] * sp + z0 * cp, f = 3.2 / (3.2 - z), s = Math.min(H * 0.455, W * 0.40) * zoom; return [W * 0.46 + x * f * s, H * 0.5 - y * f * s, f * zoom * Math.min(1, H / 560 + 0.25)]; };
    const dot = (p, r, col, a) => { const q = proj(p); ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a + ')'; ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(0.4, r * q[2]), 0, 6.283); ctx.fill(); };
    /* The close-up: a box of CNM nanometres of this cell beside the DNA, drawn at true relative scale
       (the main picture cannot be: a radical's whole walk there is under a pixel). Flat, not projected.
       Measured: the DNA is 2 nm across, a radical gets about 6 nm, and distance grows as the square root
       of time. Drawing: where each one starts, and which of them arrive. */
    const CNM = 24, CLIFE = 2.6, CREACH = 6, CWALK = 0.22, CDEEP = 14, COHUM3 = 175;
    /* COHUM3: about 175 hydroxyl radicals per cubic micrometre of water per gray, from the measured
       yield of 2.8 per 100 eV. A box this small therefore sees one only rarely: that is worked out
       on screen, because the dots are drawn far denser than that so there is something to watch. */
    const cRare = (per, nm) => { const n = COHUM3 * per * (nm * CDEEP * CDEEP) / 1e9; return n > 0 ? Math.round(1 / n) : 0; };
    const cRad = []; for (let i = 0; i < 26; i++) cRad.push({x: rnd(), y: rnd() * 11, tf: rnd(), ang: (rnd() - 0.5) * 1.5, sd: rnd()});
    const cWat = []; for (let i = 0; i < 70; i++) cWat.push({x: rnd(), y: rnd() * 12});
    const ctext = (t, x, y, col, sz) => { ctx.font = (sz || 10) + 'px -apple-system,system-ui,sans-serif'; ctx.fillStyle = col; ctx.fillText(t, x, y); };
    /* ---------- the timeline strip under the picture ----------
       The panel is not a time chart, but what it plays did happen on a date, so a strip along the
       bottom puts it on the viewer's own time window: one mark per radiation course at its real
       dates, the span of the window, and a line where the viewer's cursor sits (or today). Clicking
       a mark picks that course; clicking anywhere else on the strip moves the shared cursor there.
       The dates come from the data file, never from this code. */
    const TLH = 34;                                   // how much of the picture the strip takes
    const TLPAD = () => (TLROOM() ? TLH : 0);
    const TLROOM = () => RC.some(c => c.from) && !PHONEW() && W >= 380 && H >= 260;
    const tlAt = (t, x0, wpx) => { const w = tlWin(); return x0 + wpx * (t - w.a) / (w.b - w.a); };
    let tlHit = [];                                   // where each course mark was drawn, for clicks
    let sfDots = [];                                  // where the scene dots were drawn, for clicks
    let pwDots = [];                                  // the same, for the inside-the-cell scenes
    function drawTimeline() {
      const w = tlWin(); if (!w) return;
      const y = H - TLH, x0 = 12, wpx = W - 24;
      tlHit = [];
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(2,4,8,0.82)'; ctx.fillRect(0, y - 6, W, TLH + 6);
      ctx.fillStyle = 'rgba(125,150,195,0.30)'; ctx.fillRect(x0, y + 9, wpx, 3);
      /* one mark per course, at the dates it ran */
      for (const c of RC) {
        if (!c.from) continue;
        const a = Date.parse(c.from + 'T00:00:00Z'), b = Date.parse((c.to || c.from) + 'T00:00:00Z');
        if (!isFinite(a) || b < w.a || a > w.b) continue;
        const xa = Math.max(x0, tlAt(a, x0, wpx)), xb = Math.min(x0 + wpx, tlAt(b, x0, wpx));
        const on = R && c.k === R.k, bw = Math.max(3, xb - xa);
        ctx.fillStyle = on ? 'rgba(255,170,90,0.98)' : 'rgba(170,195,235,0.72)';
        ctx.fillRect(xa, y + 4, bw, 13);
        tlHit.push({k: c.k, x: xa, w: bw, y: y + 2, h: 17});
        if (on) { ctx.font = '10px -apple-system,system-ui,sans-serif';
          const t = c.label, tw = ctx.measureText(t).width;
          ctx.fillStyle = 'rgba(255,205,150,0.98)';
          ctx.fillText(t, Math.max(x0, Math.min(W - tw - 12, xa + bw / 2 - tw / 2)), y + 1); }
      }
      /* where the viewer's cursor sits, or today */
      const lk = tlLock() != null ? tlLock() : Date.now();
      if (lk >= w.a && lk <= w.b) {
        const x = tlAt(lk, x0, wpx);
        ctx.strokeStyle = 'rgba(120,185,255,0.95)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(x, y + 20); ctx.stroke();
        ctx.fillStyle = 'rgba(120,185,255,0.95)';
        ctx.beginPath(); ctx.arc(x, y + 1, 3, 0, 6.283); ctx.fill();
      }
      ctx.font = '10px -apple-system,system-ui,sans-serif';
      ctx.fillStyle = 'rgba(165,185,215,0.9)';
      ctx.fillText(tlFmt(w.a), x0, y + 29);
      const sp = tlSpan(w.b - w.a) + ' in view';
      ctx.textAlign = 'center'; ctx.fillText(sp, W / 2, y + 29);
      ctx.textAlign = 'right'; ctx.fillText(tlFmt(w.b), x0 + wpx, y + 29);
      ctx.restore();
    }

    /* The surface close-up takes the whole picture rather than sitting in a corner of it: the
       receptors need the room, and stacking boxes over the cell made it unreadable. Drag turns it
       and + - zoom, the same as the cell. One scene at a time, on a loop. */
    const sfProj = p => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
      const x = p[0] * cy + p[2] * sy, z0 = -p[0] * sy + p[2] * cy;
      const y = p[1] * cp - z0 * sp, z = p[1] * sp + z0 * cp;
      /* pixels per angstrom: about 2.7 on a full-size panel, so the receptor stands ~340 px tall */
      const s = Math.min(H * 0.0019, W * 0.0015) * zoom;
      const f = 1400 / Math.max(350, 1400 - z * s * 0.6);   // never let a far point fold through the camera
      return [W * 0.5 + x * s * f, H * 0.58 - y * s * f, f];
    };
    const sfAt = (bead, dx, dz, lift) => [bead.p[0] + dx, bead.p[1] + (lift || 0), bead.p[2] + dz];
    function drawSurface() {
      const t = sfT, marks = [];
      let acc = 0, si = 0, within = 0, total = 0;
      for (const sc of SFSCENE) total += sc[0];
      const tt = t % total;
      for (let i = 0; i < SFSCENE.length; i++) { if (tt < acc + SFSCENE[i][0]) { si = i; within = (tt - acc) / SFSCENE[i][0]; break; } acc += SFSCENE[i][0]; }
      const ease = u => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
      const K = SFSCENE[si][3];   // what this scene is, by name
      const arrive = ease((within - 0.08) / 0.3);          // the drug coming in
      /* the same movement serves twice: a healthy cell clearing a used pair away, and Enhertu being let in */
      const pull = (K === 'adc') ? ease((within - 0.5) / 0.28) : (K === 'cleared') ? ease((within - 0.3) / 0.45) : 0;
      const cut = K === 'adc' ? ease((within - 0.78) / 0.14) : 0;   // the tie cut, the drug let go
      /* Labels: an anchor on the part, then a short line out to the text. Kept apart afterwards so
         two never land on each other, and only drawn when the Labels tick is on. */
      const lab = [];
      const tag = (txt, pt, dx, dz, lift, col) => {
        if (!pt) return;
        const q = sfProj([pt[0] + dx, pt[1] + (lift || 0), pt[2] + dz]);
        if (q[0] < -40 || q[0] > W + 40 || q[1] < 60 || q[1] > H - 80) return;
        lab.push({t: txt, ax: q[0], ay: q[1], c: col || [215, 228, 245]});
      };
      const push = (b, dx, dz, lift, col, r) => { const q = sfProj(sfAt(b, dx, dz, lift)); marks.push({x: q[0], y: q[1], z: q[2], c: col || b.c, r: (r || 2.3) * q[2], d: b.d, g: b.g}); };
      /* the membrane: two sheets of heads with the oily middle between them */
      for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
        const x = i * 46 + ((j % 2) ? 23 : 0), z = j * 46;
        if (Math.hypot(x, z) > 250) continue;
        for (const y of [0, -30]) { const q = sfProj([x, y, z]); marks.push({x: q[0], y: q[1], z: q[2], c: SFC.mem, r: 3.2 * q[2], m: true}); }
      }
      /* the receptors. One pair in front, the rest standing by. */
      /* a healthy cell is not crowded: the first scenes show a few receptors, the tumour ones many */
      const nStand = K === 'crowded' ? SFSPOT.length : (K === 'quiet' || K === 'signal' || K === 'cleared') ? 3 : 5;
      for (let k = 1; k < nStand; k++) {
        const sp = SFSPOT[k], dip = (si === 4 && k === 1) ? 0 : 0;
        for (const b of SF.her2) push(b, sp[0], sp[1], dip, null, 2.1);
      }
      /* the pair itself, at the middle: HER2 and, from scene 1 on, its partner and the signal */
      const sink = -pull * 150, gone = pull > 0.98 ? 1 : 0;
      const sinking = (K === 'adc' || K === 'cleared');
      for (const b of SF.her2) push(b, 0, 0, sinking ? sink : 0);
      const zz = sinking ? sink : 0;
      tag('HER2', SF.aTop, 0, 0, zz, SFC.I);
      tag('its pairing arm', SF.aArm, 0, 0, zz, SFC.II);
      tag('kinase, inside the cell', SF.aKin, 0, 0, zz, SFC.kin);
      if (K === 'pair' || K === 'signal' || K === 'cleared') {
        const come = K === 'cleared' ? 1 : ease((within - 0.1) / 0.35), gap = (1 - come) * 90;
        for (const b of SF.her3) push(b, gap, gap * 0.4, sinking ? sink : 0);
        for (const b of SF.nrg) push(b, gap, gap * 0.4, sinking ? sink : 0, null, 2.8);
        tag('the partner it pairs with', SF.aHer3, gap, gap * 0.4, sinking ? sink : 0, SFC.her3);
        tag(K === 'signal' ? 'the growth signal, from a neighbour' : 'growth signal', SF.aNrg, gap, gap * 0.4, sinking ? sink : 0, SFC.nrg);
      }
      if (K === 'tras' || K === 'adc') {
        const off = (1 - arrive) * 230;
        for (const b of SF.tras) push(b, off * 0.6, off, si === 4 ? sink : 0, null, 2.1);
        for (const b of SF.trasStem) push(b, off * 0.6, off, si === 4 ? sink : 0, null, 2.1);
        if (K === 'adc') for (const b of SF.pay) push(b, off * 0.6 + cut * (b.p[0] * 0.2 + 40), off, sink + cut * -170, null, 3.1);
        tag(K === 'adc' ? 'Enhertu: the same antibody' : 'trastuzumab', SF.aTras, off * 0.6, off, K === 'adc' ? sink : 0, SFC.tras);
        if (K === 'adc') tag('the drug it carries', SF.aPay, off * 0.6, off, sink, SFC.pay);
      }
      if (K === 'pert') {
        const off = (1 - arrive) * 230;
        for (const b of SF.pert) push(b, -off * 0.6, off, 0, null, 2.1);
        for (const b of SF.pertStem) push(b, -off * 0.6, off, 0, null, 2.1);
        tag('pertuzumab, on the arm', SF.aPert, -off * 0.6, off, 0, SFC.pert);
      }
      /* scene 5 ends inside the cell: a stretch of DNA taking breaks from the drug */
      if (K === 'adc' && cut > 0) {
        for (let i = 0; i < 90; i++) {
          const u = i / 89, x = -200 + u * 400, y = -230 + Math.sin(u * 7) * 14, z = 60;
          const q = sfProj([x, y, z]); marks.push({x: q[0], y: q[1], z: q[2], c: SFC.dna, r: 2.4 * q[2]});
          if (i === 10) tag('DNA, inside the cell', [x, y, z], 0, 0, 0, SFC.dna);
          if (cut > 0.4 && (i === 22 || i === 48 || i === 71)) { const w = sfProj([x, y, z]); marks.push({x: w[0], y: w[1], z: w[2], c: [255, 70, 125], r: 6 * w[2] * cut}); }
        }
      }
      tag('the cell membrane', [-190, -15, 150], 0, 0, 0, [150, 180, 225]);
      marks.sort((a, b) => a.z - b.z);
      for (const m of marks) {
        const a = m.m ? 0.55 : m.d ? 0.55 : 0.45 + 0.5 * Math.min(1.1, m.r / 2.3);
        ctx.fillStyle = 'rgba(' + m.c[0] + ',' + m.c[1] + ',' + m.c[2] + ',' + a.toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(0.5, m.r), 0, 6.283); ctx.fill();
        if (m.g) { ctx.fillStyle = 'rgba(150,235,225,0.75)'; ctx.beginPath(); ctx.arc(m.x + 3.4, m.y - 2.6, Math.max(0.5, m.r * 0.8), 0, 6.283); ctx.fill(); }
      }
      if (st.sflb) drawLabels(lab);
      /* wording */
      const S = SFSCENE[si];
      ctx.globalCompositeOperation = 'source-over';
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(2,4,8,0.72)'; ctx.fillRect(0, 0, W, 64);
      ctx.font = '13px -apple-system,system-ui,sans-serif'; ctx.fillStyle = 'rgba(235,242,255,0.98)';
      ctx.fillText('The cell surface, close up \u00b7 ' + S[1], 13, 21, W - 26);
      ctx.font = '11px -apple-system,system-ui,sans-serif'; ctx.fillStyle = 'rgba(190,205,230,0.92)';
      wrapText(S[2], 13, 38, W - 26, 15, 2);
      /* scale bar: 10 nm = 100 A, true here */
      const a0 = sfProj([0, 0, 0]), a1 = sfProj([100, 0, 0]);
      const sbw = Math.abs(a1[0] - a0[0]);
      ctx.strokeStyle = 'rgba(205,218,240,0.85)'; ctx.lineWidth = 1; ctx.beginPath();
      const fy = H - TLPAD();
      ctx.moveTo(W - sbw - 14, fy - 16); ctx.lineTo(W - 14, fy - 16); ctx.stroke();
      ctx.fillStyle = 'rgba(205,218,240,0.9)'; ctx.textAlign = 'right';
      ctx.fillText('10 nm', W - 14, fy - 21);
      ctx.fillStyle = 'rgba(150,170,205,0.8)'; ctx.fillText('drag to turn · + − to zoom · click a dash to jump to a scene', W - 14, fy - 38);
      /* which scene, and a key to the colours */
      ctx.textAlign = 'left'; ctx.font = '10px -apple-system,system-ui,sans-serif';
      const keys = [['HER2', SFC.I], ['its arm', SFC.II], ['kinase', SFC.kin], ['partner', SFC.her3],
                    ['growth signal', SFC.nrg], ['trastuzumab', SFC.tras], ['pertuzumab', SFC.pert], ['the drug', SFC.pay]];
      drawKeyRow(keys, fy - 62, W - sbw - 24);
      sfDots = drawDots(SFSCENE, si, fy - 78);
    }
    /* The labels, once the picture is down. Each goes out to the nearer side, and any two that
       would land on each other are pushed apart, so none is ever hidden by another. Shared by
       both close-up views, so a label behaves the same wherever it appears. */
    function drawLabels(lab) {
      if (!lab || !lab.length) return;
      {
        ctx.globalCompositeOperation = 'source-over';
        ctx.font = '11px -apple-system,system-ui,sans-serif'; ctx.textBaseline = 'middle';
        for (const L of lab) { L.right = L.ax >= W * 0.5; L.w = ctx.measureText(L.t).width; L.ty = L.ay; }
        lab.sort((a, b) => a.ty - b.ty);
        for (const side of [false, true]) {
          const col = lab.filter(L => L.right === side);
          for (let i = 1; i < col.length; i++) if (col[i].ty - col[i - 1].ty < 18) col[i].ty = col[i - 1].ty + 18;
          const over = col.length ? col[col.length - 1].ty - (H - 92 - TLPAD()) : 0;
          if (over > 0) for (const L of col) L.ty -= over;
        }
        /* Two columns down the sides, clear of the picture, so no label sits on what it names. */
        const colL = Math.max(84, Math.round(W * 0.17)), colR = Math.min(W - 84, Math.round(W * 0.83));
        for (const L of lab) {
          const tx = L.right ? colR : colL;
          const ex = L.right ? tx - 5 : tx + 5;              // where the line meets the text
          ctx.strokeStyle = 'rgba(' + L.c + ',0.55)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(L.ax, L.ay); ctx.lineTo(ex, L.ty); ctx.stroke();
          ctx.fillStyle = 'rgba(' + L.c + ',0.9)';
          ctx.beginPath(); ctx.arc(L.ax, L.ay, 2.4, 0, 6.283); ctx.fill();
          ctx.textAlign = L.right ? 'left' : 'right';
          const bx = L.right ? tx - 4 : tx - L.w - 4;
          if (L.right ? tx + L.w > W - 6 : tx - L.w < 6) continue;   // no room on this side
          ctx.fillStyle = 'rgba(4,6,10,0.72)'; ctx.fillRect(bx, L.ty - 8, L.w + 8, 16);
          ctx.fillStyle = 'rgba(' + L.c + ',0.98)'; ctx.fillText(L.t, tx, L.ty);
        }
        ctx.textAlign = 'left';
      }
    }
    /* The colour key along the bottom, stopping before it runs into whatever is on its right. */
    /* Returns the number of entries it drew, so a caller with more keys than fit can put the
       remainder on a second line instead of silently losing them off the right-hand end. */
    function drawKeyRow(keys, y, stopAt) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.font = '10px -apple-system,system-ui,sans-serif';
      let kx = 13, drawn = 0;
      for (const [nm, col] of keys) {
        const w = ctx.measureText(nm).width; if (kx + w + 22 > stopAt) break;
        ctx.fillStyle = 'rgb(' + col + ')'; ctx.fillRect(kx, y, 8, 8); drawn++;
        ctx.fillStyle = 'rgba(205,218,240,0.9)'; ctx.fillText(nm, kx + 12, y + 7); kx += w + 24;
      }
      return drawn;
    }
    /* One dash per scene, the one playing drawn brighter. Returns where each was drawn, for clicks. */
    function drawDots(scenes, si, y) {
      const out = [];
      for (let i = 0; i < scenes.length; i++) {
        const dx = 13 + i * 18;
        ctx.fillStyle = i === si ? 'rgba(235,242,255,0.95)' : 'rgba(120,140,175,0.6)';
        ctx.fillRect(dx, y, 13, i === si ? 4 : 3);
        out.push({i: i, x: dx - 3, w: 19, y: y - 7, h: 18});   // a comfortable target for a click
      }
      return out;
    }
    function wrapText(txt, x, y, max, lh, maxLines) {
      const words = txt.split(' '); let line = '', n = 0;
      for (let i = 0; i < words.length; i++) {
        const trial = line ? line + ' ' + words[i] : words[i];
        if (ctx.measureText(trial).width > max && line) {
          ctx.fillText(line, x, y + n * lh); n++; line = words[i];
          if (n >= maxLines) { ctx.fillText(line.slice(0, 60) + '\u2026', x, y + n * lh); return; }
        } else line = trial;
      }
      ctx.fillText(line, x, y + n * lh);
    }

    /* ---- the inside-the-cell view ----
       Layout units, not angstroms: a molecule's own points are measured and are all drawn at one
       scale (PWA units per angstrom), so their sizes can be compared with each other; where each
       one stands is chosen to make the cascade readable. The two are deliberately different
       things, and PWKEY says which is which. */
    const PWMEM = 215, PWNUC = -150, PWDX = 60;   // membrane across the top, nucleus below, and
    /* PWDX: the cascade grows to the right as it goes, so the whole layout is nudged over to sit
       in the middle of the canvas rather than hard against the left edge. */
    const pwProj = p => {
      /* The scene is laid out in a plane, so a free turn would send it edge-on and lose it.
         The drag and the slow auto-turn swing it instead, which gives depth without that. */
      const a = Math.sin(yaw) * 0.5, cy = Math.cos(a), sy = Math.sin(a);
      const cp = Math.cos(pit * 0.5), sp = Math.sin(pit * 0.5);
      const x = p[0] * cy + p[2] * sy, z0 = -p[0] * sy + p[2] * cy;
      const y = p[1] * cp - z0 * sp, z = p[1] * sp + z0 * cp;
      const s = Math.min(W / 940, H / 700) * zoom;
      const f = 1500 / Math.max(500, 1500 - z * s * 0.5);
      return [W * 0.5 + (x + PWDX) * s * f, H * 0.52 - y * s * f, f];
    };
    function drawPathway() {
      const total = PWSCENE.reduce((t, s) => t + s[0], 0), tt = pwT % total;
      let acc = 0, si = 0, within = 0;
      for (let i = 0; i < PWSCENE.length; i++) { if (tt < acc + PWSCENE[i][0]) { si = i; within = (tt - acc) / PWSCENE[i][0]; break; } acc += PWSCENE[i][0]; }
      const K = PWSCENE[si][3], ease = u => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
      const marks = [], lab = [], arrows = [];
      const tag = (txt, at, col) => { const q = pwProj(at); if (q[0] < -40 || q[0] > W + 40 || q[1] < 70 || q[1] > H - 80) return;
        lab.push({t: txt, ax: q[0], ay: q[1], c: col || [215, 228, 245]}); };
      const bead = (p, col, r, a) => { const q = pwProj(p); marks.push({x: q[0], y: q[1], z: q[2], c: col, r: Math.max(0.5, (r || 2) * q[2]), a: a}); };
      /* one molecule, measured: every stored point of that chain, at one scale for all of them */
      const mol = (key, at, col, a, r) => {
        const m = pwMol(key); if (!m) return;
        for (const q of m.pts) bead([at[0] + q[0] * PWA, at[1] + q[1] * PWA, at[2] + q[2] * PWA], col, r || 2.1, a);
      };
      /* the receptor kinase, from the same measured structure the surface close-up uses */
      const kin = (at, a) => { for (const b of PWKIN) bead([at[0] + b[0], at[1] + b[1], at[2] + b[2]], PWC.kin, 2.1, a); };
      /* the same two, shrunk: for the last scene, which draws the crowd rather than the one */
      const molS = (key, at, col, a, sc) => { const m = pwMol(key); if (!m) return;
        for (const q of m.pts) bead([at[0] + q[0] * PWA * sc, at[1] + q[1] * PWA * sc, at[2] + q[2] * PWA * sc], col, 1.35, a); };
      const kinS = (at, a, sc) => { for (const b of PWKIN) bead([at[0] + b[0] * sc, at[1] + b[1] * sc, at[2] + b[2] * sc], PWC.kin, 1.35, a); };
      /* brake = true draws the biologist's blunt end instead of an arrowhead, because a line that
         turns something DOWN should not look like a line that turns something on. */
      /* ev, when given, is the [from, to] gene pair in pathway_evidence.json: the arrow is then
         drawn with a weight that follows how many papers stand behind that step, so a claim with
         two papers does not look like a claim with two hundred. No evidence entry = ordinary weight. */
      const arrow = (from, to, col, a, brake, ev) => {
        const e = ev ? PWEV(ev[0], ev[1]) : null;
        const n = e && e.in_omnipath ? e.papers : null;
        const w = n === null ? 1.4 : Math.max(0.8, Math.min(3.4, 0.8 + Math.log10(1 + n) * 1.15));
        arrows.push({f: pwProj(from), t: pwProj(to), c: col, a: a, b: !!brake, w: w, n: n});
      };
      /* the membrane across the top, and the nucleus below */
      /* two sheets of heads, drawn wide enough to read as a membrane and no wider */
      for (let i = -19; i <= 19; i++) for (const d of [0, -14]) {
        for (const zz of [-60, 0, 60]) bead([i * 18, PWMEM + d, zz], PWC.mem, 2.2, 0.45);
      }
      tag('the cell membrane', [-320, PWMEM - 7, 0], [150, 180, 225]);
      for (let i = -13; i <= 13; i++) { const x = i * 26;
        for (const d of [0, -22]) bead([x, PWNUC + d - Math.abs(x) * 0.07, 0], [125, 115, 175], 2.2, 0.45); }
      for (let i = 0; i < 80; i++) { const u = i / 79, x = -170 + u * 340;
        bead([x, PWNUC - 44 + Math.sin(u * 9) * 9, 20], PWC.dna, 2.1, 0.6); }
      tag('the nucleus, where the genes are', [-250, PWNUC - 14, 0], [160, 150, 210]);
      /* two receptors, paired, with their kinases under the membrane and tails hanging down */
      const kA = [-160, 120, 0], kB = [-66, 120, 0];
      if (PWREC.length) for (const at of [[-160, 0], [-66, 0]]) for (const b of PWREC)
        bead([at[0] + b[0] * 0.7, PWMEM + 20 + b[1] * 0.7, at[1] + b[2] * 0.7], [125, 148, 200], 2.0, 0.5);
      kin(kA, 0.85); kin(kB, 0.85);
      tag('the receptor kinases, switched on', [-113, 150, 0], PWC.kin);
      /* the tails: drawn, because no experiment holds one. Phosphates appear along them. */
      const tail = (from, swing) => { const out = [];
        for (let i = 0; i <= 22; i++) { const u = i / 22;
          out.push([from[0] - u * 88 * swing, from[1] - 30 - u * 108, Math.sin(u * 4 + swing) * 16]); }
        return out; };
      const tA = tail(kA, 1), tB = tail(kB, -0.35);
      for (const t of [tA, tB]) for (const p of t) bead(p, PWC.tail, 1.7, 0.5);
      const nP = K === 'tails' ? Math.round(ease(within / 0.7) * 5) : 5;
      const sites = [5, 9, 13, 17, 21];
      for (let i = 0; i < nP; i++) for (const t of [tA, tB]) bead(t[sites[i]], PWC.p, 3.1, 0.95);
      if (nP) tag('phosphates: the handles', tA[sites[0]], PWC.p);
      tag('the receptor tail', tB[14], PWC.tail);
      /* scene by scene. Each molecule fades in, so you can see what joined and when. */
      const seen = K === 'tails' ? 0 : 1;
      const grb2At = [-262, -22, 10];
      if (seen) {
        const a = K === 'dock' ? ease((within - 0.15) / 0.3) : 1;
        const fly = (1 - a) * 150;
        /* SHC1 first: on the evidence it is the usual route from the tail to GRB2 (SHC1 to GRB2 is
           the most heavily cited step in this whole picture), though GRB2 can also dock straight
           on a phosphate, which is what the earlier version of this scene drew on its own. */
        const shAt = [-168, 62, 6];
        mol('shc1', [shAt[0] - fly * 0.6, shAt[1] - fly * 0.3, shAt[2]], PWC.shc1, 0.3 + 0.6 * a);
        mol('grb2', [grb2At[0] - fly, grb2At[1] - fly * 0.4, grb2At[2]], PWC.grb2, 0.3 + 0.6 * a);
        if (K === 'dock') tag('SHC1, called first', shAt, PWC.shc1);
        tag('GRB2, stuck on a phosphate', grb2At, PWC.grb2);
        if (a > 0.4) arrow(tA[sites[1]], [shAt[0] + 30, shAt[1] + 20, 0], PWC.shc1, (a - 0.4) * 2.2);
        if (a > 0.5) arrow(shAt, [grb2At[0] + 30, grb2At[1] + 26, 0], PWC.grb2, (a - 0.5) * 2, false, ['SHC1','GRB2']);
      }
      if (K === 'brakes') {
        /* The same cast as the loop scene, with the returns drawn. Which molecule brakes which is
           general biology; where they sit is this file's layout, as everywhere else here. */
        const a = ease((within - 0.15) / 0.35);
        const pk = [-258, 118, 0], ak = [72, 142, 0], mt = [218, -8, 0], pt = [168, 150, 0];
        const bm = [152, -14, 0], ek = [206, -126, 0], so = [-178, -118, 0];
        mol('sos1', so, PWC.sos1, 0.5); mol('sosras', so, PWC.ras, 0.5);
        mol('ras', [14, 74, 0], PWC.ras, 0.55, 2.3);
        mol('braf', bm, PWC.braf, 0.5); mol('mek1', bm, PWC.mek1, 0.5);
        mol('erk2', ek, PWC.erk2, 0.3 + 0.6 * a);
        mol('pi3k', pk, PWC.pi3k, 0.45); mol('p85', pk, PWC.p85, 0.4);
        mol('akt1', ak, PWC.akt1, 0.45); mol('mtor', mt, PWC.mtor, 0.3 + 0.55 * a);
        mol('pten', pt, PWC.pten, 0.3 + 0.55 * a);
        for (let i = 0; i < 10; i++) bead([-110 + i * 26, PWMEM - 24, 0], PWC.lip, 3.2, 0.55);
        tag('ERK2', ek, PWC.erk2); tag('SOS1', [so[0] - 24, so[1] + 26, 0], PWC.sos1);
        tag('mTOR', [mt[0] + 20, mt[1] - 50, 0], PWC.mtor);
        tag('PTEN', pt, PWC.pten);
        /* S6K and IRS1 are here because the throttle runs through them. The first version of this
           scene drew mTOR braking PI3K directly; OmniPath has no such step, and has instead
           S6K -| IRS1, mTOR -| IRS1 and S6K -| mTOR, each with dozens of papers. The arrow was
           pointed at the wrong protein, and pathway_evidence.json is what caught it. */
        const sk = [292, 92, 0], ir = [-150, PWMEM - 128, 0];
        mol('s6k', sk, PWC.s6k, 0.3 + 0.55 * a);
        mol('irs1', ir, PWC.irs1, 0.3 + 0.55 * a);
        tag('S6K', [sk[0], sk[1] - 44, 0], PWC.s6k);
        tag('IRS1, the docking protein', ir, PWC.irs1);
        if (a > 0.2) {
          arrow(mt, [sk[0] - 36, sk[1] + 10, 0], PWC.s6k, a, false, ['MTOR','RPS6KB1']);                 // mTOR switches S6K on
          arrow(sk, [ir[0] + 54, ir[1] - 10, 0], PWC.s6k, a, true, ['RPS6KB1','IRS1']);           // S6K shuts IRS1 down
          arrow(mt, [ir[0] + 60, ir[1] + 18, 0], PWC.mtor, a, true, ['MTOR','IRS1']);          // and so does mTOR
          arrow(sk, [mt[0] + 40, mt[1] - 20, 0], PWC.s6k, a, true, ['RPS6KB1','MTOR']);           // S6K turns mTOR itself down
          arrow(ek, [so[0] + 40, so[1] - 24, 0], PWC.erk2, a, true, ['MAPK1','SOS1']);          // ERK2 turns SOS1 down
          arrow([ak[0], ak[1] - 30, 0], [bm[0] - 20, bm[1] + 34, 0], PWC.akt1, a, true, ['AKT1','BRAF']);  // AKT brakes the other branch
          arrow(pt, [40, PWMEM - 34, 0], PWC.pten, a, true);                  // PTEN wipes the lipid message
          tag('AKT brakes the other branch too', [90, 60, 0], PWC.akt1);
          tag('the brakes: blunt ends, not arrows', [-40, -210, 0], PWC.pten);
        }
      }
      if (K === 'reach') {
        /* The membrane as a boundary: antibodies above it, a kinase blocker below. The beads for
           the drugs are drawn, not measured - her_structure.json holds the antibodies for the
           surface view, but this picture is about which side of the line a drug works on. */
        const a = ease((within - 0.12) / 0.32);
        /* kA and kB are the pair the whole view already draws; this scene marks them rather than
           adding a second pair. The antibodies hug the membrane from above, which is the only
           room there is: outside the cell is the top edge of this picture. */
        for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
          const ang = Math.PI * (0.1 + i / 10);
          bead([side * 104 + Math.cos(ang) * 26, PWMEM + 20 + Math.sin(ang) * 18, 0], PWC.grb2, 2.6, 0.3 + 0.6 * a);
        }
        /* the label sits a little below the arcs: tag() drops anything within 70 px of the top edge,
           and outside the cell is the top edge here. */
        if (a > 0.35) tag('trastuzumab, pertuzumab, Enhertu: they all stop here', [150, PWMEM - 4, 0], PWC.grb2);
        if (a > 0.55) {
          for (const k of [kA, kB]) for (let i = 0; i < 7; i++)
            bead([k[0] + (i % 3 - 1) * 9, k[1] + 4 + Math.floor(i / 3) * 9, 14], PWC.p, 2.9, (a - 0.55) * 2.2);
          tag('a kinase blocker works here, inside', [kB[0] + 34, kB[1] - 30, 0], PWC.p);
        }
      }
      if (K === 'many') {
        /* The crowd, drawn small and faint: the same measured receptor kinase repeated along the membrane,
           with an adaptor on some of them. Counts and spacing here are illustration — a real membrane
           holds far more than fits on a screen, which is the point the caption makes. */
        const a = ease((within - 0.12) / 0.33);
        for (let i = -6; i <= 6; i++) {
          if (i === 0) continue;                       // the middle pair is the full-size one above
          const gx = i * 116, gz = ((i % 3) - 1) * 26, al = (0.12 + 0.30 * a);
          kinS([gx - 21, PWMEM - 78, gz], al, 0.5);
          kinS([gx + 21, PWMEM - 78, gz], al, 0.5);
          for (let k = 0; k < 3; k++) bead([gx - 10 + k * 10, PWMEM - 116 - k * 9, gz], PWC.p, 1.6, al * 1.1);
          if (i % 2 === 0) molS('grb2', [gx + 6, PWMEM - 168, gz], PWC.grb2, al * 0.95, 0.5);
          if (i % 3 === 0) molS('ras', [gx - 30, PWMEM - 214, gz], PWC.ras, al * 0.9, 0.5);
        }
        if (a > 0.45) tag('and so on, across the whole cell', [-3 * 116, PWMEM - 252, 0], PWC.tail);
      }
      if (K === 'grb7') {
        /* GRB7 and the piece of receptor tail it was solved holding: one experiment, so the grip
           is measured. Both are drawn at the same spot, which is what keeps that grip intact. */
        const a = ease((within - 0.15) / 0.3);
        const at = [-120, 36, 0], fly = (1 - a) * 130;
        mol('grb7', [at[0] + fly, at[1] - fly * 0.5, at[2]], PWC.grb7, 0.3 + 0.6 * a);
        mol('her2tail', [at[0] + fly, at[1] - fly * 0.5, at[2]], PWC.htail, 0.3 + 0.65 * a);
        tag('GRB7', [at[0] - 34, at[1] + 30, 0], PWC.grb7);
        if (a > 0.6) tag('the HER2 tail in its grip \u2014 measured together', [at[0] + 40, at[1] - 20, 0], PWC.htail);
        if (a > 0.4) arrow(tA[sites[3]], [at[0], at[1] + 26, 0], PWC.grb7, (a - 0.4) * 1.6);
      }
      if (K === 'ras' || K === 'relay' || K === 'loop') {
        const a = K === 'ras' ? ease((within - 0.2) / 0.35) : 1;
        const at = [-178, -118, 0];
        mol('sos1', at, PWC.sos1, 0.25 + 0.6 * a);
        mol('sosras', at, PWC.ras, 0.25 + 0.7 * a);
        if (K === 'ras') { tag('SOS1, brought in by GRB2', [at[0] - 30, at[1] + 30, 0], PWC.sos1);
          tag('RAS, in its grip \u2014 measured together', [at[0] + 36, at[1] - 16, 0], PWC.ras); }
        if (a > 0.3) arrow(grb2At, [at[0] - 20, at[1] + 34, 0], PWC.sos1, (a - 0.3) * 1.4, false, ['GRB2','SOS1']);
      }
      const rasAt = [14, 74, 0];
      if (K === 'ras' || K === 'relay' || K === 'loop') {
        const a = K === 'ras' ? ease((within - 0.55) / 0.3) : 1;
        mol('ras', rasAt, PWC.ras, 0.25 + 0.7 * a, 2.3);
        if (a > 0.2) { bead([rasAt[0] + 14, rasAt[1] + 10, 14], PWC.p, 4.2, 0.9 * a);
          if (K === 'ras') tag('GTP: RAS is now ON', [rasAt[0] + 14, rasAt[1] + 10, 14], PWC.p); }
        if (K !== 'ras') tag('RAS, switched on', rasAt, PWC.ras);
      }
      if (K === 'relay' || K === 'loop') {
        const a = K === 'relay' ? ease((within - 0.15) / 0.3) : 1, b = K === 'relay' ? ease((within - 0.45) / 0.3) : 1;
        const bm = [152, -14, 0], ek = [206, -126, 0];
        mol('braf', bm, PWC.braf, 0.25 + 0.65 * a);
        mol('mek1', bm, PWC.mek1, 0.25 + 0.65 * a);
        /* how a RAF reaches RAS, with both partners from one experiment */
        const rr = [84, -56, 0];
        mol('rasraf', rr, PWC.ras, 0.25 + 0.5 * a, 2.0);
        mol('raf1', rr, PWC.raf1, 0.25 + 0.6 * a, 2.0);
        if (K === 'relay' && a > 0.4) tag('a RAF reaching RAS \u2014 measured together', [rr[0] + 20, rr[1] - 30, 0], PWC.raf1);
        if (K === 'relay') { tag('BRAF', [bm[0] - 34, bm[1] + 26, 0], PWC.braf);
          tag('MEK1, in BRAF\u2019s grip \u2014 measured together', [bm[0] + 34, bm[1] - 20, 0], PWC.mek1); }
        arrow(rasAt, [bm[0] - 26, bm[1] + 30, 0], PWC.braf, a, false, ['HRAS','BRAF']);
        const drop = K === 'relay' ? ease((within - 0.72) / 0.22) : 0;
        mol('erk2', [ek[0], ek[1] - drop * 70, ek[2]], PWC.erk2, 0.25 + 0.65 * b);
        tag(drop > 0.5 ? 'ERK2, going into the nucleus' : 'ERK2', [ek[0], ek[1] - drop * 70, 0], PWC.erk2);
        if (b > 0.2) arrow(bm, ek, PWC.erk2, b, false, ['MAP2K1','MAPK1']);
        if (drop > 0.3) arrow([ek[0], ek[1] - 70, 0], [ek[0] - 40, PWNUC - 30, 0], PWC.gene, drop);
      }
      if (K === 'akt' || K === 'loop') {
        const a = K === 'akt' ? ease((within - 0.1) / 0.28) : 1;
        const pk = [-258, 118, 0], lipN = 10;
        /* HER3 is here because the evidence put it here. The direct step from the receptor to PI3K
           is the thinnest arrow in this picture; HER3 to PI3K's brake is not. HER3's own kinase is
           the dead one of the family, so it does not relay - it carries the docking sites. */
        const h3 = [-96, PWMEM - 96, -18];
        mol('erbb3', h3, PWC.erbb3, 0.25 + 0.6 * a);
        /* below the molecule, not above it: tag() drops anything within 70 px of the top edge */
        if (K === 'akt') tag('HER3, the partner that carries this branch', [h3[0] - 20, h3[1] - 86, 0], PWC.erbb3);
        mol('pi3k', pk, PWC.pi3k, 0.25 + 0.6 * a);
        mol('p85', pk, PWC.p85, 0.2 + 0.5 * a);
        if (K === 'akt') { tag('PI3K', [pk[0], pk[1] - 40, 0], PWC.pi3k);
          tag('p85, its brake \u2014 measured together', [pk[0] - 10, pk[1] + 40, 0], PWC.p85); }
        arrow(h3, [pk[0] + 46, pk[1] - 26, 0], PWC.erbb3, a, false, ['ERBB3', 'PIK3R1']);
        arrow(tA[sites[3]], [pk[0] + 40, pk[1] - 20, 0], PWC.pi3k, a, false, ['ERBB2', 'PIK3CA']);
        const spread = K === 'akt' ? ease((within - 0.35) / 0.3) : 1;
        for (let i = 0; i < lipN; i++) if (i / lipN < spread)
          bead([-110 + i * 26, PWMEM - 24, 0], PWC.lip, 3.2, 0.9);
        if (spread > 0.3) tag('the lipid message, on the membrane', [-110, PWMEM - 24, 0], PWC.lip);
        const ak = [72, 142, 0], ao = K === 'akt' ? ease((within - 0.5) / 0.26) : 1;
        mol('akt1', [ak[0], ak[1] - (1 - ao) * 120, ak[2]], PWC.akt1, 0.25 + 0.65 * ao);
        tag('AKT, gathering on the message', ak, PWC.akt1);
        const mt = [218, -8, 0], mo = K === 'akt' ? ease((within - 0.68) / 0.24) : 1;
        mol('mtor', mt, PWC.mtor, 0.25 + 0.6 * mo);
        mol('mlst8', mt, PWC.mlst8, 0.2 + 0.5 * mo);
        tag('mTOR: grow', [mt[0] + 20, mt[1] - 50, 0], PWC.mtor);
        if (mo > 0.2) arrow(ak, [mt[0] - 40, mt[1] + 40, 0], PWC.mtor, mo);
        const pt = [168, 150, 0], po = K === 'akt' ? ease((within - 0.82) / 0.16) : 1;
        if (po > 0.02) { mol('pten', pt, PWC.pten, 0.25 + 0.6 * po);
          tag('PTEN, wiping the message off', pt, PWC.pten); }
      }
      if (K === 'loop') {
        /* the crowd above: many receptors, which is the only thing that changed */
        const n = Math.min(9, 3 + Math.round(ease(within / 0.5) * 6));
        for (let i = 0; i < n; i++) { const x = -300 + i * 72;
          if (Math.abs(x + 113) < 64) continue;
          for (const b of PWREC) bead([x + b[0] * 0.45, PWMEM + 14 + b[1] * 0.45, 55 + b[2] * 0.45], [125, 148, 200], 1.8, 0.5);
        }
        tag('more receptors, so more pairs', [-300, PWMEM + 34, 55], [150, 175, 215]);
        const up = ease((within - 0.55) / 0.35);
        if (up > 0.02) { arrow([-150, PWNUC - 20, 0], [-300, PWMEM + 10, 55], PWC.gene, up);
          tag('and part of what it makes is more receptor', [-300, 30, 0], PWC.gene); }
      }
      /* beads first, back to front, then the arrows, then the labels, then the wording */
      marks.sort((a, b) => a.z - b.z);
      for (const m of marks) {
        ctx.fillStyle = 'rgba(' + m.c[0] + ',' + m.c[1] + ',' + m.c[2] + ',' + (m.a == null ? 0.7 : m.a).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.283); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const a of arrows) {
        if (a.a <= 0.02) continue;
        const dx = a.t[0] - a.f[0], dy = a.t[1] - a.f[1], len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len, x1 = a.f[0] + ux * 16, y1 = a.f[1] + uy * 16;
        const x2 = a.f[0] + ux * (len - 16) * Math.min(1, a.a * 1.3), y2 = a.f[1] + uy * (len - 16) * Math.min(1, a.a * 1.3);
        ctx.strokeStyle = 'rgba(' + a.c + ',' + ((a.n === null ? 0.5 : 0.34 + Math.min(0.46, Math.log10(1 + a.n) * 0.2)) * a.a).toFixed(2) + ')';
        ctx.lineWidth = a.w || 1.4;
        ctx.setLineDash(a.b ? [2, 3] : [5, 4]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
        if (a.b) {                                   // a brake: a bar across the end, no head
          ctx.strokeStyle = 'rgba(' + a.c + ',' + (0.85 * a.a).toFixed(2) + ')'; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(x2 - uy * 7, y2 + ux * 7); ctx.lineTo(x2 + uy * 7, y2 - ux * 7); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(' + a.c + ',' + (0.7 * a.a).toFixed(2) + ')';
          ctx.beginPath(); ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - ux * 8 - uy * 4, y2 - uy * 8 + ux * 4);
          ctx.lineTo(x2 - ux * 8 + uy * 4, y2 - uy * 8 - ux * 4); ctx.closePath(); ctx.fill();
        }
      }
      if (st.pwlb) drawLabels(lab);
      const S = PWSCENE[si];
      ctx.globalCompositeOperation = 'source-over';
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(2,4,8,0.74)'; ctx.fillRect(0, 0, W, 64);
      ctx.font = '13px -apple-system,system-ui,sans-serif'; ctx.fillStyle = 'rgba(235,242,255,0.98)';
      ctx.fillText('Inside the cell \u00b7 ' + S[1], 13, 21, W - 26);
      if (S[4]) {                                   // how long this step takes in a real cell
        const tw = ctx.measureText('Inside the cell \u00b7 ' + S[1]).width;
        ctx.save(); ctx.font = '11px -apple-system,system-ui,sans-serif';
        ctx.fillStyle = 'rgba(150,170,205,0.95)';
        ctx.fillText('\u00b7 ' + S[4], Math.min(13 + tw + 10, W - 150), 21);
        ctx.restore();
      }
      ctx.font = '11px -apple-system,system-ui,sans-serif'; ctx.fillStyle = 'rgba(190,205,230,0.92)';
wrapText(S[2] + ((PWX[S[3]] && PWX[S[3]].line) ? ' ' + PWX[S[3]].line : ''), 13, 38, W - 26, 15, 2);
      if (PWX[S[3]] && PWX[S[3]].big) {
        ctx.textAlign = 'left'; ctx.font = '600 13px -apple-system,system-ui,sans-serif';
        ctx.fillStyle = 'rgba(255,205,120,0.95)'; ctx.fillText(PWX[S[3]].big, 13, 86, W - 26);
      }
      /* the one thing that is to scale here is the molecules against each other */
      const fy = H - TLPAD();
      ctx.textAlign = 'right'; ctx.font = '11px -apple-system,system-ui,sans-serif';
      ctx.fillStyle = 'rgba(205,218,240,0.9)';
      ctx.fillText('shapes and sizes measured \u00b7 positions and movement drawn', W - 14, fy - 21);
      ctx.fillStyle = 'rgba(150,170,205,0.8)';
      ctx.fillText('drag to turn · + − to zoom · click a dash to jump to a scene', W - 14, fy - 38);
      const keys = [['receptor kinase', PWC.kin], ['phosphate', PWC.p], ['SHC1', PWC.shc1], ['GRB2', PWC.grb2],
                    ['GRB7', PWC.grb7], ['SOS1', PWC.sos1], ['RAS', PWC.ras], ['RAF1', PWC.raf1], ['BRAF', PWC.braf],
                    ['MEK1', PWC.mek1], ['ERK2', PWC.erk2], ['HER3', PWC.erbb3], ['PI3K', PWC.pi3k], ['AKT', PWC.akt1],
                    ['mTOR', PWC.mtor], ['S6K', PWC.s6k], ['IRS1', PWC.irs1], ['PTEN', PWC.pten]];
      /* Thirteen molecules do not fit on one line beside the hint text, and losing PTEN or mTOR
         off the end makes the picture harder to read, so the remainder goes on a second line and
         the dashes move up to leave room for it. */
      /* The key gets the whole width. The two hint lines sit below it, not beside it, so the old
         330 px reservation bought nothing and cost the end of the list: with thirteen molecules it
         was dropping mTOR and PTEN off the right-hand end, which are exactly the two a reader is
         most likely to be hunting for. Anything that still does not fit is dropped as before. */
      drawKeyRow(keys, fy - 62, W - 20);
      pwDots = drawDots(PWSCENE, si, fy - 78);
    }

    function drawCloseup() {
      if (!CUROOM()) return;
      const cmp = !!st.cmp;
      const BW = Math.min(cmp ? 352 : 306, W * (cmp ? 0.5 : 0.44)), BH = Math.min(cmp ? 196 : 164, H * (cmp ? 0.58 : 0.54));
      const x0 = W - BW - 140, y0 = H - BH - 12;
      const nm = cmp ? CNM / 2 : CNM, s = (cmp ? (BW - 7) / 2 : BW) / nm;   // px per nm, the same in both halves
      const yD = y0 + BH - (cmp ? 44 : 34), half = s;                        // DNA is 2 nm across
      ctx.save();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(2,4,8,0.88)'; ctx.fillRect(x0, y0, BW, BH);
      ctx.strokeStyle = 'rgba(150,245,70,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, BW - 1, BH - 1);
      ctx.beginPath(); ctx.rect(x0, y0, BW, BH); ctx.clip();
      /* Two lines that must fit the box: the longer wording is used only when it measures short enough. */
      const pick = (long, short, sz, room) => { ctx.font = sz + 'px -apple-system,system-ui,sans-serif'; return ctx.measureText(long).width <= (room || BW - 14) ? long : short; };
      ctext(pick(cmp ? 'Close-up · two cells, ' + nm + ' nm each · distances to scale, same damage arriving'
                     : 'Close-up · ' + nm + ' nm of the cell · every distance to scale',
                 'Close-up · ' + nm + ' nm · distances to scale', 10), x0 + 7, y0 + 13, 'rgba(190,210,235,0.85)');
      const rare = cRare(R ? R.per : 0, nm);
      const barRoom = BW - 14 - (5 * s + 22);                          // keep clear of the scale bar on the right
      if (rare > 1) ctext(pick('really about 1 radical per ' + rare + ' boxes this size in a session · drawn far denser',
                               '~1 per ' + rare + ' such boxes a session · drawn denser', 9, barRoom),
        x0 + 7, y0 + 25, 'rgba(165,185,215,0.7)', 9);
      /* One stretch of DNA and the radicals reaching it. rep = how much of a cycle a locked-in break
         takes to be mended; the two sides differ only in that. */
      const strand = (px, pw, rep, title, tcol) => {
        for (const w of cWat) { ctx.fillStyle = 'rgba(120,150,190,0.5)'; ctx.beginPath(); ctx.arc(px + w.x * pw, yD - w.y * s, 0.9, 0, 6.283); ctx.fill(); }
        const shellY = yD - half - CREACH * s;
        ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(150,245,70,0.45)';
        ctx.beginPath(); ctx.moveTo(px, shellY); ctx.lineTo(px + pw, shellY); ctx.stroke(); ctx.setLineDash([]);
        if (shellY - 4 > y0 + 36)                                  // only when it clears the two header lines
          ctext(cmp ? CREACH + ' nm' : CREACH + ' nm · as far as a radical gets', px + 5, shellY - 4, 'rgba(150,245,70,0.8)', 9);
        ctx.fillStyle = 'rgba(150,170,205,0.95)';
        ctx.fillRect(px, yD - half, pw, 2); ctx.fillRect(px, yD + half - 2, pw, 2);
        ctx.strokeStyle = 'rgba(120,140,180,0.7)';
        for (let k = 0; k * 10 < pw; k++) { const x = px + k * 10 + 4; ctx.beginPath(); ctx.moveTo(x, yD - half); ctx.lineTo(x, yD + half); ctx.stroke(); }
        ctext(title, px + 5, yD - half - 4, tcol, 9);
        let openN = 0;
        for (const m of cRad) {
          /* Timing: the walk is over inside the first third of a cycle, so the rest of it is the
             part that differs between the two cells, which is the mending. */
          const ph = ((rt / CLIFE) + m.tf) % 1, gets = m.y <= CREACH;
          const pa = gets ? 0.08 + CWALK * (m.y / CREACH) * (m.y / CREACH) : 9;
          const bx = px + m.x * pw, by = yD - half - m.y * s;
          if (ph < 0.08) { const u = ph / 0.08; ctx.fillStyle = 'rgba(235,250,255,' + (0.9 * (1 - u)) + ')'; ctx.beginPath(); ctx.arc(bx, by, 1 + 3 * (1 - u), 0, 6.283); ctx.fill(); continue; }
          if (gets && ph < pa) {                                        // on its way in, as the square root of time
            const u = (ph - 0.08) / Math.max(0.001, pa - 0.08), q = m.y * Math.sqrt(u);
            ctx.fillStyle = 'rgba(150,245,70,0.95)'; ctx.beginPath(); ctx.arc(bx + Math.sin(m.ang) * q * s * 0.3, by + q * s, 1.9, 0, 6.283); ctx.fill(); continue;
          }
          if (!gets) {                                                  // born too far out: scavenged on the way
            const u = (ph - 0.08) / 0.4; if (u > 1) continue;
            const d = CREACH * Math.sqrt(u), f = (1 - u) * (1 - u);
            ctx.fillStyle = 'rgba(150,245,70,' + (0.85 * f) + ')'; ctx.beginPath(); ctx.arc(bx + Math.sin(m.ang) * d * s, by - Math.cos(m.ang) * d * s * 0.35, 1.7, 0, 6.283); ctx.fill(); continue;
          }
          const fixed = m.sd < (st.o2 === 'low' ? 0.25 : 0.75), since = ph - pa;   // oxygen decides whether it sticks
          if (since < 0.05) { ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * (1 - since / 0.05)) + ')'; ctx.beginPath(); ctx.arc(bx, yD - half, 2 + 4 * (1 - since / 0.05), 0, 6.283); ctx.fill(); }
          let a;
          if (!fixed) a = Math.max(0, 1 - (since - 0.05) / 0.09);       // handed back, nothing left to mend
          else if (rep == null) a = 1;                                  // one-cell view: mending is not drawn
          else a = since < rep ? 1 : Math.max(0, 1 - (since - rep) / 0.06);
          if (a <= 0) continue;
          if (fixed && a > 0.5) openN++;
          ctx.fillStyle = fixed ? 'rgba(255,70,125,' + (0.95 * a) + ')' : 'rgba(70,215,200,' + (0.9 * a) + ')';
          ctx.beginPath(); ctx.arc(bx, yD, 2.2, 0, 6.283); ctx.fill();
        }
        if (cmp) ctext((pw >= 150 ? 'breaks still open: ' : 'open: ') + openN, px + 5, yD + half + 13, 'rgba(255,120,160,0.9)', 9);
      };
      if (cmp) {
        const pw = (BW - 7) / 2;
        const wide = pw >= 150;
        strand(x0, pw, 0.18, wide ? 'Typical cell' : 'Typical', 'rgba(165,215,235,0.95)');
        strand(x0 + pw + 7, pw, 0.62, wide ? 'Tumor cell · slower to mend' : 'Tumor cell', 'rgba(255,190,120,0.95)');
        ctx.strokeStyle = 'rgba(120,140,180,0.35)'; ctx.beginPath();
        ctx.moveTo(x0 + pw + 3.5, y0 + 18); ctx.lineTo(x0 + pw + 3.5, y0 + BH - 16); ctx.stroke();
      } else {
        strand(x0, BW, null, 'DNA · 2 nm across', 'rgba(165,185,215,0.85)');
      }
      const sbw = 5 * s;                                                 // scale bar
      ctx.strokeStyle = 'rgba(190,210,235,0.75)'; ctx.beginPath();
      ctx.moveTo(x0 + BW - sbw - 10, y0 + 22); ctx.lineTo(x0 + BW - 10, y0 + 22); ctx.stroke();
      ctext('5 nm', x0 + BW - sbw - 10, y0 + 34, 'rgba(190,210,235,0.75)', 9);
      ctext((st.o2 === 'low' ? 'Low oxygen · most damage is handed back' : 'Normal oxygen · most damage is locked in')
        + (cmp ? ' · repair speed is an illustration' : ''),
        x0 + 7, y0 + BH - 5, st.o2 === 'low' ? 'rgba(70,215,200,0.9)' : 'rgba(255,120,160,0.9)', 9);
      ctx.restore();
    }
    const hot = (p, hh, r, a) => { a *= dimF; if (a <= 0.01) return; const c = ramp(hh); dot(p, r * 2.7, c, a * 0.16); dot(p, r, c, a * 0.85); };
    const line = (a, b, col, al) => { const p = proj(a), q = proj(b); ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + al + ')'; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); };
    const vis = s => { let v = Math.max(0, Math.min(1, tl * 8.2 - s)); if (st.mode === 'out' && s > 4) v = 0; if (st.mode === 'in' && s < 4) v = 0; if (focus >= 0 && focus !== s) v *= 0.12; return v; };
    const path = (a, b, c, sp, ph, T) => { const u = (T * sp + ph) % 1; return u < 0.5 ? mix(a, b, u * 2) : mix(b, c, u * 2 - 1); };
    const ringC = i => mix(rings[i].cp, rings[i].ch, wv);
    const labels = [
      ['nucleus', add(NC, [0, RN + 0.03, 0]), () => true],
      ['ERBB2 copies', () => wv > 0.5 ? add(hsr, [0.03, 0.03, 0]) : NC, () => vis(0) > 0.3],
      ['chromosome 17', a0, () => true],
      ['ribosomes on rough ER', add(NC, [-0.1, -RN - 0.2, 0.2]), () => vis(2) > 0.3],
      ['Golgi', add(G, [0.05, 0.24, 0]), () => vis(3) > 0.3],
      ['HER2 receptors', [0.25, 0.99, 0.2], () => vis(4) > 0.3],
      ['PI3K → AKT → mTOR', [0.5, -0.55, 0.3], () => vis(5) > 0.3],
      ['RAS → MAPK', [-0.75, 0.5, 0.2], () => vis(5) > 0.3],
      ['mitochondria (fuel)', [0.3, -0.2, -0.85], () => true],
      [LB.nb_nuc, add(NC, [0.05, -0.12, 0.1]), () => st.nb && vis(1) > 0.3],
      [LB.nb_golgi, add(G, [0.1, -0.24, 0]), () => st.nb && vis(3) > 0.3],
      [LB.nb_endo, [0.7, 0.35, 0.3], () => st.nb && vis(3) > 0.3],
      [LB.nb_relay, [0.1, -0.9, 0.25], () => st.nb && vis(5) > 0.3],
      [LB.ecad, [-0.55, -0.83, 0.1], () => st.oth && vis(4) > 0.3],
      [LB.nf1, [-0.6, 0.36, 0.12], () => st.oth && vis(5) > 0.3],
      [LB.pten, [0.42, -0.38, 0.25], () => st.oth && vis(5) > 0.3],
      [LB.tp53, add(NC, [-0.18, 0.14, -0.05]), () => st.oth && vis(6) > 0.3],
      [LB.growth, add(NC, [0.12, 0.16, 0.1]), () => st.oth && vis(6) > 0.3],
      [LB.her3, [0.62, 0.83, 0.1], () => L('partners')], [LB.egfr, [-0.3, 0.99, 0.1], () => L('partners')], [LB.gab1, [0.75, -0.5, 0.1], () => L('partners')],
      ...RP.map(r => [LB[r[0]], r[1], () => L('repair')]),
      [LB.aurka, P1, () => L('division')],
      [LB.map3k5, [0.5, 0.42, -0.55], () => L('stress')], [LB.map2k4, add(NC, [0.3, 0.3, -0.25]), () => L('stress')],
      ...tmarks.map(t => [t.n + ' · trunk', t.p, () => L('marks')]),
      ...BR.slice(0, 2).map((b, i) => [b.n + ' · branch' + (b.where ? ' (' + b.where + ')' : ''), brPts[i], () => L('marks')]),
      [LB.tnfaip3, TNF, () => L('other')], [LB.ctcfl, CTC, () => L('other')],
      ['lysosome: drug cut loose', LYS, () => st.drug === 'adc'],
      ['waste protein piling up', [0.55, 0.3, -0.5], () => st.drug === 'clear']
    ].filter(l => l[0]);

    function frame(now) {
      if (dead) return;
      if (!body.isConnected || !root.isConnected) { dead = true; return; }
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now; const T = now / 1000;
      if (!vis0 || document.hidden) return;
      if (cv.clientWidth !== W || cv.clientHeight !== H) size();
      if (!drag) yaw += dt * 0.1;
      wv += ((st.where === 'chrom' ? 1 : 0) - wv) * Math.min(1, dt * 3);
      if (playing) { tl += dt / 18; if (tl >= 1) { tl = 1; setPlay(false); } tls.value = Math.round(tl * 100); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#04060a'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      sfT += dt; pwT += dt;
      if (pwOn()) { drawPathway(); if (TLROOM()) drawTimeline(); return; }      // one picture at a time
      if (sfOn()) { drawSurface(); if (TLROOM()) drawTimeline(); return; }      // the surface view takes the whole picture
      /* Runs to the settled state, holds it for RT_HOLD seconds so the ending can be read, then plays again. */
      dimF = R ? 0.5 : 1;
      if (R) { if (rt < RT_END) rt = Math.min(rt + dt, RT_END); else { hold += dt; if (hold >= RT_HOLD) { rt = 0; hold = 0; } } }
      const copies = st.copies, drug = st.drug, f = Math.min(1, Math.pow(copies / MAXC, 0.6)), DG = DRUG[drug] || DRUG.none, fire = DG.fire, rd = DG.rd == null ? 1 : DG.rd, rc = DG.rc == null ? 1 : DG.rc, resp = 0.35 + 0.65 * fire;
      for (const p of memb) dot(p, 1.2, [80, 100, 135], 0.42);
      for (const p of nuc) dot(p, 1.1, [90, 80, 130], 0.28);
      for (const p of rodA) dot(p, 2.2, [95, 85, 150], 0.5);
      for (const p of rodB) dot(p, 2.2, [95, 85, 150], 0.5);
      let v = vis(0); const rr = 0.034 - 0.016 * wv;
      for (let i = 0; i < copies; i++) { const r = rings[i], c = ringC(i); for (let k = 0; k < 8; k++) { const a = k * 0.785 + T * 0.4 + r.ph; hot(add(c, add(sc(r.u, rr * Math.cos(a)), sc(r.v, rr * Math.sin(a)))), 0.3 + 0.2 * f, 1.5, v); } }
      v = vis(1);
      for (let i = 0; i < copies; i++) { const r = rings[i], c = ringC(i), a = T * 3 + r.ph; hot(add(c, add(sc(r.u, rr * Math.cos(a)), sc(r.v, rr * Math.sin(a)))), 0.55 + 0.4 * f, 2.2, v); }
      const nm = Math.min(360, Math.round(copies * (st.nb ? 6 : 4) * rd));
      for (let i = 0; i < nm; i++) { const m = mrna[i]; hot(path(ringC(m.r % copies), m.b, m.c, m.sp, m.ph, T), 0.38, 1.5, v); }
      if (st.nb) for (const p of med) hot(p, 0.35 + 0.3 * f, 1.8, v);
      v = vis(2);
      for (const r of ribo) { if (r.q < 0.08 + f * 0.62 * (0.6 + 0.4 * resp) * (0.3 + 0.7 * rd)) hot(r.p, 0.6 + 0.38 * f + 0.06 * Math.sin(T * 5 + r.q * 40), 1.8, v); else dot(r.p, 1.1, [60, 50, 95], 0.4); }
      v = vis(3);
      for (const p of golgi) hot(p, 0.3 + 0.42 * f + (st.nb ? 0.08 : 0), 1.7, v);
      for (let i = 0; i < Math.min(180, Math.round(copies * 3 * rd * rc)); i++) { const m = ves[i]; hot(path(m.a, m.b, m.c, m.sp, m.ph, T), 0.5, 2.1, v); }
      if (st.nb) for (const p of endo) hot(p, 0.25 + 0.4 * f, 2.6, v);
      v = vis(4); const nrec = Math.min(NREC, Math.round((40 + copies * 16) * rc)), thr = 1 - (0.015 + 0.45 * f) * fire;
      for (let i = 0; i < nrec; i++) { const fr = Math.sin(T * 2.2 + i * 1.7) > thr; dot(rec[i], 1.0, [110, 100, 150], 0.5 * v); hot(sc(rec[i], 1.035), fr ? 1 : 0.34, fr ? 2.4 : 1.4, v); }
      if (drug === 'ab' || drug === 'adc') for (let i = 0; i < nrec; i++) if (i % 10 < 7) dot(sc(rec[i], 1.085), 1.5, TEAL, 0.75);
      if (drug === 'hdac') { for (let i = 0; i < rodA.length; i += 2) { dot(rodA[i], 2.4, TEAL, 0.8); dot(rodB[i], 2.4, TEAL, 0.8); } for (let i = 0; i < copies; i++) dot(ringC(i), 2, TEAL, 0.55 + 0.25 * Math.sin(T * 2 + i)); }
      if (drug === 'read') for (let i = 0; i < copies; i++) dot(ringC(i), 2.6, TEAL, 0.85);
      if (drug === 'fold') for (let i = 0; i < NRIBO; i += 5) dot(ribo[i].p, 1.8, TEAL, 0.8);
      if (drug === 'clear') { const up = 0.5 + 0.5 * Math.sin(T * 0.5 - 1.57); for (const m of pile) if (m.q < 0.25 + 0.75 * up) dot(m.p, 1.9, [200, 125, 255], 0.75); for (const q of shred) dot(q, 2.8, TEAL, 0.9); for (const m of stress) hot(path(m.a, m.b, m.c, m.sp, m.ph, T), 0.58, 1.8, 1); }
      if (drug === 'tki') for (let i = 0; i < nrec; i++) if (i % 10 < 8) dot(sc(rec[i], 0.955), 1.4, TEAL, 0.75);
      if (drug === 'adc') { for (let i = 0; i < Math.min(70, 10 + copies * 2); i++) { const m = adc[i]; dot(path(m.a, m.b, m.c, m.sp, m.ph, T), 2.2, TEAL, 0.85); } for (let i = 0; i < 34; i += 2) dot(genes[i], 2.4, TEAL, 0.4 + 0.3 * Math.sin(T * 2 + i)); for (const k of [-1, 0, 1]) dot(add(LYS, [k * 0.03, 0, 0]), 4, [40, 120, 115], 0.6); }
      v = vis(5);
      for (let i = 0; i < Math.min(360, Math.round(copies * 6 * fire)); i++) { const m = sig[i]; hot(path(m.a, m.b, m.c, m.sp, m.ph, T), 0.72, 1.8, v); }
      if (st.nb) for (let i = 0; i < Math.min(80, copies * 2); i++) hot(grb[i], 0.3 + 0.4 * f * fire, 1.6, v);
      v = vis(6);
      for (const p of genes) hot(p, (0.3 + 0.62 * f) * resp + 0.05 * Math.sin(T * 3 + p[0] * 30), 2.3, v);
      if (L('partners')) { for (const x of her3) if (x.i < nrec) dot(x.p, 1.7, [175, 150, 255], 0.85); for (const x of egfr) if (x.i < nrec) dot(x.p, 1.9, [110, 170, 255], 0.9); for (let i = 0; i < Math.min(70, 10 + copies * 2); i++) hot(gab[i], 0.35 + 0.35 * f * fire, 1.8, 1); }
      if (L('repair')) for (const p of repair) hot(p, R && rt > 1 ? 0.8 + 0.15 * Math.sin(T * 5 + p[0] * 50) : drug === 'adc' ? 0.42 + 0.12 * Math.sin(T * 4 + p[0] * 50) : 0.22, 1.7, R ? 2 : 1);
      if (L('division')) { for (let i = 0; i < spin.length; i++) hot(spin[i], 0.72 + 0.2 * Math.sin(T * 4 - i * 0.5), 1.5, 0.9); hot(P1, 1, 4.5, 1); hot(P2, 1, 4.5, 1); }
      if (L('stress')) for (const m of stress) hot(path(m.a, m.b, m.c, m.sp, m.ph, T), 0.58, 1.8, 1);
      if (L('marks')) {
        const pu = 3.2 + 0.7 * Math.sin(T * 3);
        for (const t of tmarks) { for (const p of t.rod) dot(p, 1.8, [95, 85, 150], 0.5); dot(t.p, pu, BLUE, 0.9); dot(t.p, pu * 2.6, BLUE, 0.15); }
        BR.slice(0, 2).forEach((b, i) => { for (const p of brRods[i]) dot(p, 2, [95, 85, 150], 0.5); dot(brPts[i], pu, GREEN, 0.9); dot(brPts[i], pu * 2.6, GREEN, 0.15); });
      }
      if (L('other')) { for (const p of tnf) hot(p, 0.5, 1.8, 1); for (const p of ctcf) hot(p, 0.5, 1.8, 1); }
      const mv = Math.min(1, tl * 1.5) * (focus >= 0 && focus !== 6 ? 0.3 : 1);
      for (const p of mito) hot(p, 0.22 + 0.45 * f * tl * resp, 1.3, mv * 0.8);
      let made = 0, open = 0, nD = 0;
      if (R) {
        const per = R.per, BEAM = RT_BEAM, on = rt < BEAM, rp = Math.max(0, Math.min(1, (rt - BEAM - RT_GAP) / RT_REP));
        const BL = [150, 205, 255], PK = [255, 70, 125], WH = [255, 255, 255];
        ctx.lineWidth = 1;
        if (on) { const nPh = Math.min(rPh.length, Math.max(2, Math.round(per * 5))); for (let i = 0; i < nPh; i++) { const m = rPh[i], u = (T / 0.6 + m.ph) % 1, a = add(m.o, sc(BD, -2 + 4 * u)); line(a, add(a, sc(BD, 0.45)), [170, 200, 255], 0.3); } }
        const trail = (trk, age, grow, life) => { if (age < 0 || age > life) return; const fd = 1 - age / life, n = Math.min(trk.length, Math.ceil(age / grow * trk.length)); for (let k = 0; k < n; k++) dot(trk[k], k > trk.length - 5 ? 1.7 : 1.2, BL, fd * 0.8); };
        const nT = Math.min(rTrk.length, Math.round(per * 10)), nH = Math.min(rHit.length, Math.round(per * RADN.hit));
        for (let i = 0; i < nT; i++) trail(rTrk[i].trk, rt - rTrk[i].tf * BEAM, 0.7, 2.6);
        for (let i = 0; i < nH; i++) {
          const h = rHit[i], age = rt - h.tf * BEAM; if (age < 0 || age > 3) continue;
          if (age < 0.5) { line(add(h.p, sc(BD, -2.2)), h.p, [200, 220, 255], 0.7 * (1 - age / 0.5)); dot(h.p, 2 + 5 * (1 - age / 0.5), WH, 0.9 * (1 - age / 0.5)); }
          if (age < 0.9) line(h.p, add(h.p, sc(h.out, Math.min(2.2, age * 4))), [170, 200, 255], 0.5 * (1 - age / 0.9));
          trail(h.trk, age, 0.5, 3);
        }
        /* Water splits, then the radicals walk a few nanometres and are scavenged. Most of the damage comes this way. */
        const OH = [150, 245, 70], SPL = [235, 250, 255];
        const nR = Math.min(rRad.length, Math.round(per * 120));
        ctx.globalCompositeOperation = 'source-over';   // not added to the warm map, or the green washes out to white
        for (let i = 0; i < nR; i++) {
          const m = rRad[i], age = rt - m.tf * BEAM;
          if (age < 0 || age > 2) continue;
          if (age < 0.14) { const u = age / 0.14; dot(m.p, 1.2 + 3 * (1 - u), SPL, 0.75 * (1 - u)); continue; }
          const w = (age - 0.14) / 1.86, q = add(m.p, sc(m.dir, 0.06 * Math.sqrt(w)));
          if (m.reach) { dot(q, 3.2, OH, 0.16); dot(q, 1.9, OH, 0.95 * (1 - w * 0.3)); }
          else { const fd = (1 - w) * (1 - w); dot(q, 2.6, OH, 0.14 * fd); dot(q, 1.6, OH, 0.9 * fd); }
        }
        ctx.globalCompositeOperation = 'lighter';
        /* One-strand breaks are mended in minutes, using the other strand as the pattern, so they go early. */
        const ssbA = on ? 1 : Math.max(0, 1 - rp / 0.12);
        if (ssbA > 0) { const nS = Math.min(rSsb.length, Math.round(per * 33)); for (let i = 0; i < nS; i++) { const m = rSsb[i]; if (Math.sin(T * 7 + m.ph * 60) > 0.93) dot(m.p, 1.2, [255, 185, 110], 0.7 * ssbA); } }
        nD = Math.min(rDsb.length, Math.round(per * RADN.dsb));
        for (let i = 0; i < nD; i++) {
          const d = rDsb[i], age = rt - d.tf * BEAM; if (age < 0) continue; made++;
          const o = d.keep ? 1 : 1 - Math.max(0, Math.min(1, (rp - d.fix * 0.88) / 0.12)); if (o <= 0) continue; if (o > 0.5) open++;
          if (age < 0.4) dot(d.p, 2 + 5 * (1 - age / 0.4), WH, 0.8 * (1 - age / 0.4));
          dot(d.p, 2.1, PK, 0.95 * o); dot(d.p, 5, PK, 0.16 * o);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      if (R) {
        /* One line while the beam is on, then a clock through the mending, then the ending, which is held. */
        const on = rt < RT_BEAM, done = rt >= RT_END - 0.01;
        const rpN = Math.max(0, Math.min(1, (rt - RT_BEAM - RT_GAP) / RT_REP)), hrs = rpN * RT_HOURS;
        const clock = hrs < 1 ? Math.max(1, Math.round(hrs * 60)) + ' min after the session' : Math.round(hrs) + ' h after the session';
        const lines = on
          ? ['Beam on · ' + (R.per * rt / RT_BEAM).toFixed(1) + ' of ' + R.per + ' Gy · breaks through both DNA strands so far: ' + made]
          : done
            ? ['Settled, about a day later · ' + open + ' of ' + nD + ' breaks were never mended',
               'The cell works on as usual and fails when it next tries to divide. Playing again in a moment.']
            : ['Beam off · ' + clock + ' (sped up) · breaks still open: ' + open + ' of ' + nD];
        ctx.font = '12px -apple-system,system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        let wmax = 0; for (const l of lines) wmax = Math.max(wmax, ctx.measureText(l).width);
        ctx.fillStyle = 'rgba(4,6,10,0.6)'; ctx.fillRect(9, 23, Math.min(W - 24, wmax) + 8, 20 + (lines.length - 1) * 16);
        ctx.fillStyle = on ? 'rgba(190,220,255,0.98)' : 'rgba(255,150,180,0.98)'; ctx.fillText(lines[0], 13, 33, W - 24);
        if (lines[1]) { ctx.font = '11px -apple-system,system-ui,sans-serif'; ctx.fillStyle = 'rgba(215,225,240,0.9)'; ctx.fillText(lines[1], 13, 49, W - 24); }
      }
      if (st.lb) {
        ctx.font = '12px -apple-system,system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        for (const l of labels) { if (!l[2]()) continue; const p = typeof l[1] === 'function' ? l[1]() : l[1], q = proj(p), tw = ctx.measureText(l[0]).width, tx = (q[0] + tw + 14 > W - 56) ? q[0] - tw - 10 : q[0] + 8; ctx.fillStyle = 'rgba(4,6,10,0.55)'; ctx.fillRect(tx - 3, q[1] - 9, tw + 6, 18); ctx.fillStyle = 'rgba(225,230,240,0.95)'; ctx.fillText(l[0], tx, q[1]); ctx.fillRect(q[0] - 1.5, q[1] - 1.5, 3, 3); }
      }
      const bx = W - 30, by = 44, bh = Math.max(60, H - 120 - TLPAD());
      for (let i = 0; i < 60; i++) { const c = ramp(1 - i / 59); ctx.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; ctx.fillRect(bx, by + i * bh / 60, 12, bh / 60 + 1); }
      ctx.font = '11px -apple-system,system-ui,sans-serif'; ctx.fillStyle = 'rgba(225,230,240,0.95)'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText('more energy', W - 10, by - 12); ctx.fillText('less', W - 10, by + bh + 12); ctx.fillText('relative scale, simulated', W - 10, by + bh + 27);
      if (drug !== 'none') { ctx.fillStyle = 'rgb(60,215,200)'; ctx.fillRect(W - 100, by + bh + 38, 9, 9); ctx.fillStyle = 'rgba(225,230,240,0.95)'; ctx.fillText('= the drug', W - 10, by + bh + 43); }
      if (R && st.closeup) drawCloseup();   // last, so nothing is drawn over it
      if (TLROOM()) drawTimeline();
    }
    body.appendChild(root);
    body._cellStop = () => { dead = true; };
    setOpen(!!st.open); kpi(); showDrug(); markRad(); if (R) endBuild(); showDetail(); size();
    if (window.IntersectionObserver) new IntersectionObserver(es => { vis0 = es[es.length - 1].isIntersecting; }).observe(stage);
    requestAnimationFrame(frame);
  }

  /* ---------- the damage tally: how many DNA breaks each gray of her radiation made ----------
     Every dose comes from CELL_DATA.rad.cells (the private data file, built from the plans and dose
     files). Everything per gray is a textbook average for a typical cell and lives in RADN, never in
     anyone's records. The caveats are on the panel itself, not only in the notes, because the
     arithmetic is easy to misread: a cell carrying dozens of unmended breaks is not a living cell. */
  const BID = 'cell:breaks', BTITLE = 'Radiation damage \u00b7 DNA breaks per cell';
  const BCELLS = (C.rad && C.rad.cells) || [];
  const BHAVE = BCELLS.length > 1;
  const BMODE = [
    ['dsb', 'Breaks through both strands', RADN.dsb, 'The dangerous kind. A cell mends most of them over hours.'],
    ['ssb', 'Breaks in one strand', 1000, 'Far more common, and mended off the other strand within minutes.'],
    ['keep', 'Never mended', RADN.dsb * 0.04, 'A drawn share of the two-strand breaks: 1 in 25, inside the range the literature gives. Not measured in any cell here.'],
    /* Not a count of breaks: a dose. Breaks made per gray barely change with the size of a session,
       but the harm they do does, so this is the one column where the sessions matter. */
    ['eq', 'Effect, in standard sittings', null, 'The same dose written as the number of ordinary 2 Gy sittings that would do as much: bigger sittings count for more. Grays, not breaks.', true]];
  const BKIND = {tumor: ['#ff5f7d', 'tumour'], healthy: ['#5fc7ff', 'healthy tissue'], other: ['#ffb45f', 'other tissue']};
  const BWARN = 'Read this before the numbers. These are breaks dealt over three years, added up \u2014 not breaks a cell '
    + 'is holding. A cell carrying dozens of unmended two-strand breaks is not a living cell: one or two is usually '
    + 'enough to kill it at its next division, and between one session and the next almost everything is mended. '
    + 'How many breaks a gray makes barely depends on how the course was split up, so adding the grays is fair for the '
    + 'first three columns. What the breaks go on to do is another matter entirely, and that does depend on the size of '
    + 'each session: the fourth column is where the sessions are counted. Which machine and beam gave a gray changes '
    + 'the break count by only a per cent or two, so that is not counted either; it counts for more in the fourth '
    + 'column, and the notes say how much.';
  /* General radiobiology only. Anything particular to the patient — which courses she had, what dose
     each place received, how the targets compared with the tissue beside them — belongs in the private
     data file (rad.cells and rad.cells_note) and is appended after these. */
  const BEQNOTE = 'Why there is a fourth column, and what it is not. The first three count breaks, and a gray makes '
    + 'about the same number of breaks however the course was split up, so adding grays across courses is fair there. '
    + 'But a course given in a few large sessions does far more harm than the same total given in many small ones, '
    + 'because between sessions a cell mends nearly everything, and because some of the killing needs two breaks close '
    + 'together \u2014 which is much likelier when the session is large. Radiation oncology handles that with the '
    + 'linear-quadratic model: it rewrites any course as the number of ordinary 2 Gy sittings that would do as much, '
    + 'written EQD2, using a number called alpha/beta that says how much a given tissue cares about session size. '
    + 'Tumours are usually given 10, brain 2, other normal tissue 3, and those standard values are what this uses; '
    + 'nothing here is measured in anyone\'s cells. It is a model, and a well-tested but rough one: it was built for '
    + 'the sitting sizes of ordinary treatment, and radiosurgery sessions are far larger than that, so the converted '
    + 'numbers for those rows should be read as the right direction and roughly the right size, not as exact.'
;
  const BNOTE = ['The dose in each row comes from the data file and carries its own source, shown when the row is opened. Everything per gray is a textbook average for a typical cell, not a measurement of anyone\'s: about '
    + RADN.dsb + ' breaks through both strands and about 1,000 in one strand, per gray. The two-strand figure is '
    + 'really a range of 20 to 40, so every number here could be a third smaller or a third larger.',
    'A gray is not quite a gray: the machine\u2019s beam matters, a little here and more in the fourth column. '
    + '\u201c6 MV\u201d does not mean 6 MeV photons. It means the beam that comes off a tungsten target struck by 6 MeV '
    + 'electrons, a wide spread of energies most of which are far lower, and the lower a photon\u2019s energy the slower '
    + 'the electron it sets loose, the denser that electron\u2019s trail of damage, and the more harm it does per gray. '
    + 'Taking a machine\u2019s flattening filter out \u2014 done to deliver a dose faster, often for radiosurgery \u2014 '
    + 'makes a beam softer, not harder, because that filter is what absorbs the low-energy photons. '
    + 'For the first three columns this hardly matters: counting the actual breaks, a filtered and an unfiltered 6 MV '
    + 'beam differ by under two per cent inside the beam, rising to about six per cent well outside it '
    + '(Nakano, BJR Open 2021). So these counts take no account of which machine gave a gray, and that is safe. '
    + 'For the fourth column it matters more. Measured as chromosome damage, the same filtered-versus-unfiltered '
    + 'comparison came out about eleven per cent apart, and 6 MV against 10 MV about twenty-eight per cent apart, '
    + 'the softer beam doing more (Farkas, J Radiat Res 2020). Different studies put that effect in different parts '
    + 'of the model and nobody can size it to better than a factor of several, so it is not converted here \u2014 but '
    + 'a course given on one machine and a course given on another are not strictly interchangeable, even at equal '
    + 'grays. The one steady finding is that lower energy does more per gray: megavoltage beams like these are about '
    + 'three quarters as damaging per gray as the kilovoltage x-rays used in laboratories and older machines.',
    'A whole-brain course gives healthy brain and tumour the same dose, so a healthy brain cell and a tumour cell '
    + 'side by side take about the same number of breaks from it; there is no sparing in such a course at all. '
    + 'Radiosurgery is where the sparing comes from, by shaping the dose onto the target so that tissue a few '
    + 'centimetres away receives a small fraction of it.',
    'Why the brain stands a course like that: neurons mostly do not divide, so they never reach the moment where '
    + 'unmended breaks kill a cell. Radiation injury to the brain shows up by another route instead \u2014 white '
    + 'matter, small vessels, memory and processing speed, over months to years.',
    'What these numbers do not answer. How fast any particular cell mends a break, healthy or tumour, is not '
    + 'something a dose tells you; the cell sim draws a difference and says on the canvas that it is an '
    + 'illustration. Whether a given cell survived its dose is not answered here either.'];

  /* The same damage, building up over time. One step line per place a cell could have sat, rising at
     each radiation course on the date it ran, drawn on the viewer's own time window so it lines up
     with every other panel. Only rows whose whole history is known get a line (`parts` in the data);
     the two that are one course seen on its own stay bars, and the panel says why. */
  const BCOURSE = {}; for (const c of RC) BCOURSE[c.k] = c;
  const BLINES = BCELLS.filter(c => c.parts && c.parts.length && c.parts.every(p => BCOURSE[p[0]] && BCOURSE[p[0]].from));
  /* How much a cell in that place had taken by a given moment: the courses given on or before it.
     This is what makes the panel read as of the viewer's cursor rather than only as a final total. */
  const bAsOf = (c, t, M) => {
    if (!c.parts) return M[4] ? c.gy : c.gy * M[2];
    let got = 0, sum = 0, all = true;
    for (const p of c.parts) { sum += bPart(c, p, M); if (bDate(p[0]) <= t) got += bPart(c, p, M); else all = false; }
    /* Once every course is in, show the row's own total rather than the sum of the parts: for the
       most-treated spot those differ by about one per cent, the parts being a plain addition and the
       total the dose model's own highest point, and the row states the latter. The converted column
       is scaled by the same ratio, so the two columns always describe the one dose. */
    if (!all) return got;
    const tot = M[4] ? c.gy : c.gy * M[2];
    return M[4] ? (sum && c.parts.length > 1 ? sum * (c.gy / c.parts.reduce((t2, p) => t2 + p[1], 0)) : sum) : tot;
  };
  /* The standard conversion of radiation oncology, the linear-quadratic model: a dose D given in
     sessions of d gray does as much as EQD2 gray given in the ordinary 2 gray sessions. alpha/beta
     is the tissue's own number and comes from the data file, never from here. This changes nothing
     about how many breaks a gray makes: it is about what those breaks go on to do. */
  const bEq = (gy, d, ab) => gy * (d + ab) / (2 + ab);
  /* What one course contributed to one row, in whichever column is showing. */
  const bPart = (c, p, M) => {
    if (!M[4]) return p[1] * M[2];
    const fx = (BCOURSE[p[0]] || {}).fx;
    return (fx && c.ab) ? bEq(p[1], p[1] / fx, c.ab) : p[1];   // no session count: leave the dose as it is
  };
  const bWhen = t => new Date(t).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'});
  const bDate = k => Date.parse(((BCOURSE[k] || {}).to || (BCOURSE[k] || {}).from) + 'T00:00:00Z');
  function drawOverTime(cv, mode) {
    const w = tlWin(); if (!w || !BLINES.length) return;
    const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const M = BMODE.find(m => m[0] === mode) || BMODE[0];
    const L = 46, Rp = Math.min(210, Math.max(120, W * 0.26)), T = 14, B = 26, pw = Math.max(10, W - L - Rp), ph = Math.max(10, H - T - B);
    const xOf = t => L + pw * Math.max(0, Math.min(1, (t - w.a) / (w.b - w.a)));
    /* every line's steps, so the tallest sets the scale */
    const series = BLINES.map(c => {
      const pts = c.parts.map(p => ({t: bDate(p[0]), gy: p[1], k: p[0]})).sort((a, b) => a.t - b.t);
      let run = 0; for (const p of pts) { run += bPart(c, [p.k, p.gy], M); p.cum = run; }
      return {c: c, pts: pts, end: run};
    });
    const top = Math.max(1, ...series.map(s => s.end)) * 1.12;
    const yOf = v => T + ph * (1 - v / top);
    /* grid */
    ctx.font = '10px -apple-system,system-ui,sans-serif'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const v = top * i / 4, y = yOf(v);
      ctx.strokeStyle = 'rgba(125,150,195,0.16)'; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.stroke();
      ctx.fillStyle = 'rgba(150,170,205,0.85)'; ctx.textAlign = 'right';
      ctx.fillText(v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v), L - 6, y);
    }
    /* a faint rule on each course date, named once along the bottom */
    ctx.textAlign = 'center';
    for (const c of RC) {
      if (!c.from) continue;
      const t = Date.parse(c.from + 'T00:00:00Z'); if (t < w.a || t > w.b) continue;
      const x = xOf(t);
      ctx.strokeStyle = 'rgba(255,180,110,0.28)'; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke();
    }
    /* the lines */
    for (const s of series) {
      const col = (BKIND[s.c.kind] || BKIND.other)[0];
      ctx.setLineDash(s.c.alone ? [5, 4] : []);   // dashed: one course on its own, no earlier history recorded
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath();
      let x0 = L, y0 = yOf(0), started = false;
      for (const p of s.pts) {
        const x = xOf(p.t), y = yOf(p.cum);
        if (!started) { ctx.moveTo(x0, y0); started = true; }
        ctx.lineTo(x, y0); ctx.lineTo(x, y);      // flat, then the step on the day it was given
        x0 = x; y0 = y;
      }
      ctx.lineTo(L + pw, y0); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(L + pw, y0, 2.6, 0, 6.283); ctx.fill();
      s.labelY = y0;
    }
    /* where the viewer's cursor sits: the moment the bars below are read at */
    const cur = tlLock() != null ? tlLock() : Date.now();
    if (cur >= w.a && cur <= w.b) {
      const x = xOf(cur);
      ctx.strokeStyle = 'rgba(120,185,255,0.95)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(120,185,255,0.95)'; ctx.beginPath(); ctx.arc(x, T, 3, 0, 6.283); ctx.fill();
    }
    /* names down the right, pushed apart so none covers another */
    series.sort((a, b) => a.labelY - b.labelY);
    for (let i = 1; i < series.length; i++) if (series[i].labelY - series[i - 1].labelY < 13) series[i].labelY = series[i - 1].labelY + 13;
    ctx.textAlign = 'left';
    for (const s of series) {
      const col = (BKIND[s.c.kind] || BKIND.other)[0];
      ctx.strokeStyle = col; ctx.globalAlpha = 0.5; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L + pw + 3, yOf(s.end)); ctx.lineTo(L + pw + 10, s.labelY); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = col;
      let t = s.c.label; while (t.length > 8 && ctx.measureText(t).width > Rp - 18) t = t.slice(0, -2);
      if (t !== s.c.label) t = t.slice(0, -1) + '\u2026';
      ctx.fillText(t, L + pw + 13, s.labelY);
    }
    /* the window's own dates */
    ctx.fillStyle = 'rgba(150,170,205,0.85)'; ctx.textAlign = 'left';
    ctx.fillText(tlFmt(w.a), L, H - 12); ctx.textAlign = 'right'; ctx.fillText(tlFmt(w.b), L + pw, H - 12);
    ctx.textAlign = 'center';
    ctx.fillText('orange lines: a radiation course', L + pw / 2, H - 12);
  }

  function mountBreaks(body) {
    body.innerHTML = '';
    const root = el('div', 'cellsim brk');
    const bar = el('div', 'bar');
    let mode = store.get('cell.brk', 'dsb');
    if (!BMODE.some(m => m[0] === mode)) mode = 'dsb';
    const warn = el('p', 'cnote warn nfKeep', BWARN); root.appendChild(warn);
    /* The same numbers building up over time, on the viewer's own window. Redrawn on a timer rather
       than requestAnimationFrame, so it keeps up with the window and the Future setting without
       stopping in a hidden tab. */
    const btns = BMODE.map(m => { const b = el('button', '', m[1]); b.onclick = () => { mode = m[0]; store.set('cell.brk', mode); draw(); }; bar.appendChild(b); return [m[0], b]; });
    root.appendChild(bar);
    const sub = el('p', 'sub'); root.appendChild(sub);
    const when = el('p', 'bwhen'); root.appendChild(when);
    let otCv = null, otStop = false;
    if (BLINES.length) {
      const box = el('div', 'otbox'); otCv = el('canvas'); box.appendChild(otCv);
      box.appendChild(el('p', 'sub', 'Damage building up, on the same timeline as the rest of the viewer. '
        + 'A line steps on the day a course was given and stays flat in between. Drag or zoom the window above and it follows.'));
      root.appendChild(box);
      const tick = () => { if (otStop || !otCv.isConnected) return; if (otCv.clientWidth) drawOverTime(otCv, mode); setTimeout(tick, 400); };
      setTimeout(tick, 50);
    }

    const list = el('div', 'brows'); root.appendChild(list);
    const key = el('p', 'sub'); root.appendChild(key);
    for (const t of BNOTE) root.appendChild(el('p', 'cnote nfHide', t));
    root.appendChild(el('p', 'cnote nfHide', BEQNOTE));
    if (C.rad && C.rad.cells_overtime_note) root.appendChild(el('p', 'cnote nfHide', C.rad.cells_overtime_note));
    for (const t of ((C.rad && C.rad.cells_notes) || [])) root.appendChild(el('p', 'cnote nfHide', t));
    if (C.rad && C.rad.cells_note) root.appendChild(el('p', 'cnote nfHide', C.rad.cells_note));
    function draw() {
      const M = BMODE.find(m => m[0] === mode);
      btns.forEach(([k, b]) => b.classList.toggle('on', k === mode));
      if (otCv && otCv.clientWidth) drawOverTime(otCv, mode);
      sub.textContent = M[3];
      const now = tlLock() != null ? tlLock() : Date.now();
      const rows = BCELLS.map(c => ({c: c, n: bAsOf(c, now, M), full: bAsOf(c, Infinity, M)})).sort((a, b) => b.full - a.full);
      const top = Math.max(1, ...rows.map(r => r.full));   // the scale stays put, so the bars grow into it
      const ended = rows.every(r => r.n >= r.full - 0.001);
      when.textContent = ended
        ? 'Everything so far \u00b7 move the cursor on the timeline to see it build up'
        : 'As of ' + bWhen(now) + ' \u00b7 what each cell had taken by then';
      when.classList.toggle('on', !ended);
      list.innerHTML = '';
      for (const r of rows) {
        const kind = BKIND[r.c.kind] || BKIND.other, line = el('div', 'brow');
        const nm = el('div', 'bnm'); nm.textContent = r.c.label;
        const tag = el('span', 'btag'); tag.textContent = kind[1]; tag.style.color = kind[0]; nm.appendChild(tag);
        const wrap = el('div', 'bbar'), ghost = el('div', 'bghost'), fill = el('div', 'bfill');
        ghost.style.width = Math.max(1.5, 100 * r.full / top) + '%'; ghost.style.background = kind[0];
        fill.style.width = (100 * r.n / top) + '%'; fill.style.background = kind[0];
        wrap.append(ghost, fill);
        const val = el('div', 'bval');
        const num = v => v >= 10 ? Math.round(v).toLocaleString() : v > 0 ? v.toFixed(1) : '0';
        const unit = M[4] ? ' Gy' : '';
        val.textContent = r.n >= r.full - 0.001
          ? num(r.n) + unit + '  \u00b7  ' + r.c.gy + ' Gy' + (M[4] ? ' given' : '')
          : num(r.n) + unit + '  of  ' + num(r.full) + unit;
        line.append(nm, wrap, val);
        const more = el('div', 'bmore');
        for (const t of (r.c.e || [])) more.appendChild(el('div', '', t));
        if (r.c.s) more.appendChild(el('div', 'bsrc', 'Source: ' + r.c.s));
        line.appendChild(more);
        line.onclick = () => line.classList.toggle('open');
        list.appendChild(line);
      }
      key.textContent = 'Click a row for where its dose comes from. Colour: '
        + Object.keys(BKIND).map(k => BKIND[k][1]).join(', ') + '.'
        + (M[4] ? ' Alpha/beta per row: ' + BCELLS.map(c => c.ab).filter((v, i, a) => v && a.indexOf(v) === i).sort((x, y) => x - y).join(', ') + '.' : '');
    }
    draw();
    const onDate = () => { if (root.isConnected) draw(); };   // the cursor every other panel follows
    document.addEventListener('ohd:date', onDate);
    body.appendChild(root);
    body._cellStop = () => { otStop = true; document.removeEventListener('ohd:date', onDate); };
  }

  /* ================= plug into the viewer's hooks ================= */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  const mine = id => id === ID || id === BID, H0 = 640, BH0 = 430;   /* tall enough that the cell fills the picture; − / + still change it */
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => id === ID ? TITLE : id === BID ? BTITLE : o.title(id);
  MRD.unit = id => mine(id) ? (C.unit || '') : o.unit(id);
  MRD.h0 = id => id === ID ? H0 : id === BID ? BH0 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); BODIES.set(id, body);
    if (id === BID) return mountBreaks(body); mount(body, hOf(id, H0)); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); const b = BODIES.get(id); if (!b || !b.isConnected) return;
    if (id === BID) return mountBreaks(b); mount(b, hOf(id, H0)); };

  /* Library: its own section, "Cell sim", first in the list */
  MRD.section = (elx, q) => {
    o.section(elx, q);
    if (q && !'cell sim simulation 3d energy map radiation photon beam dose gray gy dna breaks damage repair her2 erbb2 receptor gene copies nucleus ribosome golgi membrane signal pathway mitochondria ecdna trastuzumab pertuzumab enhertu antibody surface'.includes(q)) return;
    const SEC = section(elx, 'cellsim', TITLE, C.count || '', false, 'sec', q);
    const first = [...elx.children].find(d => d.tagName === 'DETAILS' && d !== SEC);
    if (first) elx.insertBefore(SEC, first);
    panelBtns(SEC, 'Cell sim panel', 'grp:cellsim', [ID], TITLE);
    const row = (pid, title, tip, count) => {
      const d = document.createElement('div'); d.className = 't';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(pid); cb.setAttribute('aria-label', 'Show ' + title);
      cb.onclick = e => { e.stopPropagation(); setLabSel([pid], cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = title; nm.title = tip;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = count || '';
      const only = onlyBtn('Show only ' + title + ' (deselect the others)', () => onlyLab('id:' + pid, [pid], title), soloLab && soloLab.key === 'id:' + pid);   // shows on hover, like the imaging rows
      d.append(cb, nm, only, n); d.onclick = () => { cb.checked = !cb.checked; setLabSel([pid], cb.checked); };
      SEC.appendChild(d);
    };
    row(ID, TITLE, C.short || 'One tumor cell in 3D as an energy map', C.count || '');
    if (BHAVE) row(BID, BTITLE, 'How many DNA breaks each gray of her radiation made, per cell', BCELLS.length + ' places');
  };

  const saved = store.get('selected', []);
  if (saved.some(mine)) { sel = saved.filter(id => BYID[id] || MRD.isId(id)); }
  updateBar(); list(); render();
})();
