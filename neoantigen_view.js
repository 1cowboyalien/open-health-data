/* Neoantigens section in the Library of the lab viewer (labs.html). Used by make_lab_view.py when local/neoantigen/neoantigen.json exists.
   Everything about the patient (mutations, numbers, HLA type, wording, sources) comes from NEO_DATA, never from this code.
   Panel neo:hla = the tumor's protein-changing mutations turned into peptides and scored against the patient's own class I HLA
   molecules: a ranked list with a bar per change (predicted binding, shorter bar = tighter), how much worse the normal version
   of the same peptide binds, where the change sits in the tumor's family tree, and which allele holds it. Click a row for the
   mutant and normal sequence, every passing peptide/allele pair and the notes.
   Library: the panel row, then one row per view (Candidates, All changes, Trunk only, ...); each has "only".
   Data: NEO_DATA = {title, unit, section (the Library section heading; 'Neoantigens' if absent), intro, warn, hla:[allele],
     hla_note, hla_badge (short line beside the alleles; omitted = nothing shown), how:[[label,text]],
     counts:{changes,cand,trunk (changes in the trunk),trunk_cand (candidates among them),scored},
     aff_help, fold_help, where_help, pct_help,
     views:[[key,label,tip]], not_tested, limits:[text], method, sources:[text], keywords,
     changes:[{rank, gene, chg, chgs (short), whr (short where), label, effect, grade, where, tx, pos, tracked, sig_pct, bg_pct (percent of that lab's tumor reads, bare number, no % sign), pep, wt_pep, at, nlen,
       cand, star, flag, fsnote, aff (nM), pct, allele, bpep, bwt, bwt_aff, fold (null = wholly novel), novel, npass,
       peps:[{allele, pep, wt, aff, pct, wt_aff, fold, novel}]}]},
   made outside this repo by ../genomics/neoantigen/build_view.py (it holds health data).
   View keys understood here: cand, all, trunk, tracked, flag, fs. */
(() => {
  const D = NEO_DATA, ID = 'neo:hla';
  if (!D || !D.changes || !D.changes.length) return;
  const PANEL = {title: D.title, unit: D.unit, h0: 680};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const V = Object.assign({view: 'cand', sort: 'aff', q: '', open: []}, store.get('neo.view', {}));
  const save = () => store.set('neo.view', V);
  const TEST = {cand: c => c.cand, all: () => true, trunk: c => /^trunk/i.test(c.where), tracked: c => !!c.tracked,
    flag: c => !!c.flag, fs: c => c.effect === 'frameshift'};
  let VIEWS = (D.views || []).filter(v => TEST[v[0]]);
  if (!VIEWS.length) VIEWS = [['all', 'All changes', '']];   /* the data named no view this file knows */
  if (!TEST[V.view] || !VIEWS.some(v => v[0] === V.view)) V.view = VIEWS[0][0];
  const count = k => D.changes.filter(TEST[k]).length;
  const SORTS = [['aff', 'Binding'], ['fold', 'Difference from normal'], ['where', 'Where in the tumor'], ['gene', 'Gene']];
  const WORD = w => /^trunk/i.test(w) ? 0 : /^branch/i.test(w) ? 1 : 2;
  const CMP = {
    aff: (a, b) => (a.cand === b.cand ? 0 : a.cand ? -1 : 1) || a.aff - b.aff,
    fold: (a, b) => (b.novel ? 1e9 : b.fold || 0) - (a.novel ? 1e9 : a.fold || 0),
    where: (a, b) => WORD(a.where) - WORD(b.where) || a.aff - b.aff,
    gene: (a, b) => a.gene.localeCompare(b.gene)};
  /* bar: tight binding = long bar. 1 nM and under is full, 5000 nM and over is empty (log scale) */
  const barw = nM => Math.max(2, Math.min(100, (Math.log10(5000) - Math.log10(Math.max(1, nM))) / (Math.log10(5000)) * 100));
  const nm = v => v == null ? '–' : v < 10 ? v.toFixed(1) + ' nM' : v < 1000 ? Math.round(v) + ' nM' : (v / 1000).toFixed(1) + ' µM';
  const pc = v => v == null || v === '' ? '' : esc(v) + '%';
  /* "in 68.1% and 62.1% of the two labs' tumor reads", or one lab's share when only one is given */
  function reads(c) {
    const a = pc(c.sig_pct), b = pc(c.bg_pct);
    if (a && b) return ' · in ' + a + ' and ' + b + ' of the two labs\u2019 tumor reads';
    return a || b ? ' · in ' + (a || b) + ' of one lab\u2019s tumor reads' : '';
  }
  const fold = c => c.novel ? 'wholly novel' : c.fold == null ? '–' : c.fold >= 100 ? Math.round(c.fold) + '×' : c.fold.toFixed(1) + '×';
  const col = c => !c.cand ? '#98a1ad' : /^trunk/i.test(c.where) ? '#2f6fb0' : /^branch/i.test(c.where) ? '#5b9bd5' : '#98c0e0';
  let BODY = null, CLOSE = null;
  const redraw = () => { if (BODY && BODY.isConnected) draw(ID, BODY); };

  if (!document.getElementById('neoCss')) { const st = document.createElement('style'); st.id = 'neoCss';
    st.textContent =
      '.neo-warn{font-size:12px;border:1px solid var(--line);border-left:3px solid #e0a020;border-radius:4px;padding:5px 9px;margin:0 0 7px;color:var(--ink2);line-height:1.45}' +
      '.neo-intro{font-size:12.5px;color:var(--ink2);margin:0 0 7px;line-height:1.45}' +
      '.neo-hla{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;margin:0 0 8px;font-size:12px}' +
      '.neo-hla b{font-size:10.5px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.03em;margin-right:3px}' +
      '.neo-hla i{font-style:normal;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;border:1px solid var(--line);border-radius:10px;padding:1px 8px;background:var(--card)}' +
      '.neo-how{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px;margin:0 0 9px}.neo-how div{border:1px solid var(--line);border-radius:7px;padding:5px 9px;font-size:12px;line-height:1.35}' +
      '.neo-how b{display:block;font-size:10.5px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.03em}' +
      '.neo-bar{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12px;margin-bottom:6px}.neo-bar .lab{color:var(--muted);font-size:11px;margin-left:6px}.neo-bar .lab:first-child{margin-left:0}' +
      '.neo-b{font-size:11px;padding:2px 9px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer;white-space:nowrap}' +
      '.neo-b.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}' +
      '.neo-q{font-size:12px;padding:2px 8px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);width:140px!important;flex:0 0 140px;min-width:0;margin:0}' +
      '.neo-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:var(--ink2);margin:0 0 6px}.neo-leg span{display:flex;align-items:center;gap:5px}.neo-leg i{width:11px;height:11px;border-radius:2px}' +
      '.neo-list{border:1px solid var(--line);border-radius:7px;overflow:auto;max-height:430px}' +
      '.neo-r,.neo-h{display:grid;grid-template-columns:28px minmax(110px,1.6fr) minmax(60px,1.6fr) 62px 74px minmax(70px,1fr) 74px;gap:0 8px;align-items:center;padding:3px 9px;font-size:12px}' +
      '.neo-h{position:sticky;top:0;background:var(--card);border-bottom:1px solid var(--line);font-size:10.5px;color:var(--muted);font-weight:600;z-index:1}.neo-h span,.neo-r .num{text-align:right}' +
      '.neo-r{border-bottom:1px solid var(--line);cursor:pointer}.neo-r:hover{background:rgba(127,127,127,.09)}.neo-r .rk{color:var(--muted);font-size:11px;text-align:left}' +
      '.neo-r .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.neo-r.cd .nm b{font-weight:700}.neo-r .nm i{font-style:normal;color:var(--muted);font-size:11px}' +
      '.neo-r .st{font-size:9.5px;font-weight:700;border:1px solid #2f6fb0;color:#2f6fb0;border-radius:3px;padding:0 3px;margin-right:4px;vertical-align:1px}' +
      '.neo-r .fl{font-size:9.5px;font-weight:700;border:1px solid #b8860b;color:#b8860b;border-radius:3px;padding:0 3px;margin-right:4px;vertical-align:1px}' +
      '.neo-r .bw{height:11px;background:rgba(127,127,127,.13);border-radius:2px;overflow:hidden}.neo-r .bw i{display:block;height:100%;border-radius:2px}' +
      '.neo-r .num{font-variant-numeric:tabular-nums;white-space:nowrap}.neo-r .hi{color:#1e8449;font-weight:600}.neo-r .lo{color:var(--muted)}' +
      '.neo-r .wh{font-size:11px;color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}' +
      '.neo-r .al{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;text-align:right}' +
      '.neo-x{border-bottom:1px solid var(--line);padding:7px 12px 10px 37px;font-size:12.5px;line-height:1.45;background:rgba(127,127,127,.05)}' +
      '.neo-x .seq{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;letter-spacing:.5px;word-break:break-all;margin:3px 0}' +
      '.neo-x .seq b{background:rgba(47,111,176,.22);border-radius:2px;padding:0 1px;font-weight:700}' +
      '.neo-x .seq u{text-decoration:none;color:var(--muted)}.neo-x .sl{font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em;margin-right:5px}' +
      '.neo-x .nt{margin-top:5px;padding:4px 7px;border-radius:5px;background:rgba(47,111,176,.14)}.neo-x .fg{background:rgba(224,160,32,.16)}' +
      '.neo-x table{border-collapse:collapse;margin-top:6px;font-size:11.5px;width:100%;max-width:560px}' +
      '.neo-x th{text-align:right;font-size:10px;color:var(--muted);font-weight:600;padding:1px 6px;text-transform:uppercase;letter-spacing:.03em}' +
      '.neo-x th:first-child,.neo-x td:first-child{text-align:left}.neo-x td{padding:1px 6px;text-align:right;font-variant-numeric:tabular-nums;border-top:1px solid var(--line)}' +
      '.neo-x td.pp{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;text-align:left}' +
      '.neo-foot{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.5;border-top:1px solid var(--line);padding-top:7px}.neo-foot code{font-size:10.5px}' +
      '.neo-narrow .neo-x th:nth-child(5),.neo-narrow .neo-x td:nth-child(5){display:none}' +
      '@media (max-width:760px){.neo-x th:nth-child(5),.neo-x td:nth-child(5){display:none}}' +
      '.neo-narrow .neo-r,.neo-narrow .neo-h{grid-template-columns:26px minmax(90px,1.7fr) minmax(40px,1fr) 58px;gap:0 6px}.neo-narrow .c5,.neo-narrow .c6,.neo-narrow .c7{display:none}.neo-narrow .neo-x{padding-left:12px}' +
      '@media (max-width:760px){.neo-r,.neo-h{grid-template-columns:26px minmax(90px,1.7fr) minmax(40px,1fr) 58px;gap:0 6px}.neo-r .c5,.neo-r .c6,.neo-r .c7,.neo-h .c5,.neo-h .c6,.neo-h .c7{display:none}.neo-x{padding-left:12px}}';
    document.head.append(st); }

  /* the mutant window with the new residues marked, and the normal one under it */
  function seqs(c) {
    const mark = (s, from, len) => esc(s.slice(0, from)) + '<b>' + esc(s.slice(from, from + len)) + '</b>' + esc(s.slice(from + len));
    const wt = c.wt_pep || '';
    return '<div class="seq"><span class="sl">Mutated</span>' + mark(c.pep, c.at, c.nlen) + '</div>' +
      (wt ? '<div class="seq"><span class="sl">Normal</span><u>' + (c.effect === 'frameshift'
        ? esc(wt.slice(0, c.at)) + '<b>' + esc(wt.slice(c.at)) + '</b>'
        : mark(wt, c.at, c.nlen)) + '</u></div>' : '');
  }

  function peptable(c) {
    const R = c.peps || [];
    if (!R.length) return '';
    return '<table><tr><th>HLA</th><th>Peptide</th><th title="' + esc(D.aff_help || '') + '">Binding</th>' +
      '<th title="' + esc(D.pct_help || '') + '">Rank</th><th>Normal peptide</th><th title="' + esc(D.fold_help || '') + '">Difference</th></tr>' +
      R.map(r => '<tr><td>' + esc(r.allele) + '</td><td class="pp">' + esc(r.pep) + '</td><td>' + nm(r.aff) + '</td>' +
        '<td>' + (r.pct == null ? '–' : r.pct < 0.01 ? '<0.01%' : r.pct.toFixed(2) + '%') + '</td>' +
        '<td class="pp">' + (r.novel ? '<i style="color:var(--muted)">none</i>' : esc(r.wt || '–')) + '</td>' +
        '<td>' + (r.novel ? 'wholly novel' : r.fold == null ? '–' : (r.fold >= 100 ? Math.round(r.fold) : r.fold.toFixed(1)) + '×') + '</td></tr>').join('') +
      '</table>';
  }

  function rows() {
    const q = (V.q || '').trim().toLowerCase();
    return D.changes.filter(TEST[V.view])
      .filter(c => !q || (c.gene + ' ' + c.chg + ' ' + c.bpep + ' ' + c.allele + ' ' + c.where).toLowerCase().includes(q))
      .sort(CMP[V.sort] || CMP.aff);
  }

  function fill(listEl) {
    const R = rows();
    if (CLOSE) CLOSE.style.display = V.open.length ? '' : 'none';
    listEl.innerHTML = '<div class="neo-h"><span class="rk" style="text-align:left">#</span><span style="text-align:left">Gene and change</span>' +
      '<span style="text-align:left" title="' + esc(D.aff_help || '') + '">Predicted binding (longer = tighter)</span>' +
      '<span title="' + esc(D.aff_help || '') + '">Binding</span><span class="c5" title="' + esc(D.fold_help || '') + '">vs normal</span>' +
      '<span class="c6" style="text-align:left" title="' + esc(D.where_help || '') + '">Where in tumor</span><span class="c7">HLA</span></div>';
    if (!R.length) { const e = document.createElement('div'); e.className = 'neo-r'; e.style.cursor = 'auto';
      e.innerHTML = '<span></span><span class="nm" style="grid-column:2/-1;color:var(--muted)">Nothing matches.</span>'; listEl.append(e); return; }
    R.forEach(c => {
      const key = c.gene + ' ' + c.chg;
      const r = document.createElement('div'); r.className = 'neo-r' + (c.cand ? ' cd' : ''); r.tabIndex = 0; r.setAttribute('role', 'button');
      r.title = key + ' · ' + c.where + (c.tracked ? '\nSignatera follows this one' : '') + '\nClick for the sequence and every peptide';
      r.innerHTML = '<span class="rk">' + c.rank + '</span>' +
        '<span class="nm">' + (c.star ? '<b class="st" title="Worth a closer look">★</b>' : '') + (c.flag ? '<b class="fl" title="Flagged by the family">⚑</b>' : '') +
        '<b>' + esc(c.gene) + '</b> <i>' + esc(c.chgs || c.chg) + '</i></span>' +
        '<span class="bw"><i style="width:' + barw(c.aff).toFixed(1) + '%;background:' + col(c) + '"></i></span>' +
        '<span class="num' + (c.aff < 50 ? ' hi' : c.cand ? '' : ' lo') + '">' + nm(c.aff) + '</span>' +
        '<span class="num c5' + (c.cand ? '' : ' lo') + '">' + fold(c) + '</span>' +
        '<span class="wh c6" title="' + esc(c.where) + '">' + esc(c.whr || c.where) + '</span><span class="al c7">' + esc(c.allele) + '</span>';
      const tog = () => { V.open = V.open.includes(key) ? V.open.filter(n => n !== key) : V.open.concat(key); save(); fill(listEl); };
      r.onclick = tog; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(); } };
      listEl.append(r);
      if (V.open.includes(key)) { const x = document.createElement('div'); x.className = 'neo-x';
        x.innerHTML = '<div><b>' + esc(c.gene) + '</b> ' + esc(c.chg) + ' · ' + esc(c.effect) + ' · ' + esc(c.where) +
          ' · grade ' + esc(c.grade) + (c.tracked ? ' · <span style="color:#2f6fb0">Signatera target</span>' : '') + '</div>' +
          '<div style="color:var(--muted);font-size:11.5px">' + esc(c.pos) + ' · ' + esc(c.tx) +
          reads(c) + '</div>' +
          seqs(c) +
          '<div style="font-size:11.5px;color:var(--ink2)">' + (c.cand
            ? 'Best peptide binds <b>' + nm(c.aff) + '</b> on HLA-' + esc(c.allele) + (c.novel ? ', and has no normal counterpart at all.' : ', ' + fold(c) + ' tighter than the normal version.') +
              ' ' + c.npass + ' peptide/allele pair' + (c.npass === 1 ? '' : 's') + ' pass.'
            : 'No peptide here binds tightly <i>and</i> much better than its normal version, so this change is not a candidate. Its best-binding peptides are listed for completeness.') + '</div>' +
          peptable(c) +
          (c.fsnote ? '<div class="nt">' + esc(c.fsnote) + '</div>' : '') +
          (c.star ? '<div class="nt">' + esc(c.star) + '</div>' : '') +
          (c.flag ? '<div class="nt fg">Flagged by the family in genomics/FLAGGED.md.</div>' : '');
        listEl.append(x); }
    });
  }

  function draw(id, body) {
    BODY = body; body.innerHTML = '';
    body.classList.toggle('neo-narrow', body.clientWidth > 0 && body.clientWidth < 560);
    const btn = (txt, on, fn, tip) => { const b = document.createElement('button'); b.className = 'neo-b' + (on ? ' on' : ''); b.textContent = txt; if (tip) b.title = tip; b.onclick = fn; return b; };
    const lab = t => { const s = document.createElement('span'); s.className = 'lab'; s.textContent = t; return s; };
    const warn = document.createElement('div'); warn.className = 'neo-warn'; warn.innerHTML = '<b>Prediction only.</b> ' + esc(D.warn || '');
    const intro = document.createElement('div'); intro.className = 'neo-intro'; intro.textContent = D.intro || '';
    const hla = document.createElement('div'); hla.className = 'neo-hla'; hla.title = D.hla_note || '';
    hla.innerHTML = '<b>Her HLA type</b>' + (D.hla || []).map(a => '<i>' + esc(a) + '</i>').join('') +
      (D.hla_badge ? '<span style="font-size:11px;color:var(--muted);margin-left:6px">' + esc(D.hla_badge) + '</span>' : '');
    const how = document.createElement('div'); how.className = 'neo-how';
    how.innerHTML = (D.how || []).map(h => '<div><b>' + esc(h[0]) + '</b>' + esc(h[1]) + '</div>').join('');
    body.append(warn, intro, hla, how);
    const listEl = document.createElement('div'); listEl.className = 'neo-list';
    const bar = document.createElement('div'); bar.className = 'neo-bar'; bar.append(lab('Show'));
    VIEWS.forEach(v => bar.append(btn(v[1] + ' (' + count(v[0]) + ')', V.view === v[0], () => { V.view = v[0]; save(); redraw(); list(); }, v[2])));
    const bar2 = document.createElement('div'); bar2.className = 'neo-bar'; bar2.append(lab('Sort by'));
    SORTS.forEach(s => bar2.append(btn(s[1], V.sort === s[0], () => { V.sort = s[0]; save(); redraw(); })));
    const q = document.createElement('input'); q.className = 'neo-q'; q.type = 'search'; q.placeholder = 'Find a gene'; q.value = V.q || '';
    q.setAttribute('aria-label', 'Find a gene, peptide or allele');
    q.oninput = () => { V.q = q.value; save(); fill(listEl); };
    bar2.append(lab('Find'), q);
    /* always built, hidden while nothing is open, so opening a row shows it without a full redraw */
    CLOSE = btn('Close all', false, () => { V.open = []; save(); fill(listEl); });
    CLOSE.style.display = V.open.length ? '' : 'none';
    bar2.append(CLOSE);
    const leg = document.createElement('div'); leg.className = 'neo-leg';
    leg.innerHTML = '<span><i style="background:#2f6fb0"></i>Candidate, in every tumor cell</span><span><i style="background:#5b9bd5"></i>Candidate, in most tumor cells</span>' +
      '<span><i style="background:#98c0e0"></i>Candidate, smaller group</span><span><i style="background:#98a1ad"></i>Not a candidate</span>' +
      '<span><b class="st" style="border:1px solid #2f6fb0;color:#2f6fb0;border-radius:3px;padding:0 3px;font-size:9.5px">★</b>Worth a closer look</span>' +
      '<span><b class="fl" style="border:1px solid #b8860b;color:#b8860b;border-radius:3px;padding:0 3px;font-size:9.5px">⚑</b>Flagged by the family</span>';
    body.append(bar, bar2, leg, listEl);
    fill(listEl);
    const foot = document.createElement('div'); foot.className = 'neo-foot';
    foot.innerHTML = (D.not_tested ? '<div><b>' + esc(D.not_tested) + '</b></div>' : '') +
      (D.limits || []).map(t => '<div>• ' + esc(t) + '</div>').join('') +
      '<div style="margin-top:4px">' + esc(D.aff_help || '') + ' ' + esc(D.fold_help || '') + ' ' + esc(D.where_help || '') + '</div>' +
      (D.method ? '<div style="margin-top:4px">' + esc(D.method) + '</div>' : '') +
      (D.sources && D.sources.length ? '<div style="margin-top:4px">Sources: ' + D.sources.map(s => '<code>' + esc(s) + '</code>').join(' · ') + '</div>' : '');
    body.append(foot);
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

  /* Library: Neoantigens -> the panel, then one row per view of it */
  MRD.section = (el, q) => {
    o.section(el, q);
    const hay = ((D.keywords || '') + ' ' + D.title + ' ' + VIEWS.map(v => v[1]).join(' ') + ' ' +
      D.changes.map(c => c.gene + ' ' + c.chg).join(' ')).toLowerCase();
    if (q && !hay.includes(q)) return;
    const NAME = D.section || 'Neoantigens';
    const C = D.counts || {};
    const SEC = section(el, 'neo', NAME, (C.cand != null ? C.cand + ' of ' + (C.changes || D.changes.length) : D.changes.length) + ' candidates', false, 'sec', q);
    panelBtns(SEC, NAME + ' panel', 'grp:neo', [ID], NAME);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(ID); cb.setAttribute('aria-label', 'Show ' + D.title);
    cb.onclick = e => { e.stopPropagation(); setLabSel([ID], cb.checked); };
    const nmEl = document.createElement('span'); nmEl.className = 'nm'; nmEl.textContent = D.title; nmEl.title = D.intro || '';
    const n = document.createElement('span'); n.className = 'n'; n.textContent = 'predicted';
    d.append(cb, nmEl, onlyBtn('Show only ' + D.title + ' (deselect the others)', () => onlyLab('id:' + ID, [ID], D.title), soloLab && soloLab.key === 'id:' + ID), n);
    d.onclick = () => { cb.checked = !cb.checked; setLabSel([ID], cb.checked); };
    SEC.append(d);
    VIEWS.forEach(v => {
      const e = document.createElement('div'); e.className = 't'; e.title = v[2] + '\nClick: open the panel on this list';
      const on = sel.includes(ID) && V.view === v[0];
      const rb = document.createElement('input'); rb.type = 'checkbox'; rb.checked = on; rb.setAttribute('aria-label', 'List ' + v[1]);
      const go = () => { V.view = v[0]; save(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } };
      rb.onclick = ev => { ev.stopPropagation(); go(); };
      const nm2 = document.createElement('span'); nm2.className = 'nm'; nm2.textContent = '↳ ' + v[1]; nm2.style.paddingLeft = '12px';
      const c = document.createElement('span'); c.className = 'n'; c.textContent = count(v[0]);
      const ok = 'item:neo:' + v[0];
      const only = onlyBtn('Show only the ' + NAME + ' panel, on this list', () => { if (!(soloLab && soloLab.key === ok)) { V.view = v[0]; save(); } onlyLab(ok, [ID], NAME + ' · ' + v[1]); }, soloLab && soloLab.key === ok);
      e.append(rb, nm2, only, c); e.onclick = go; SEC.append(e);
    });
  };

  const saved = store.get('selected', []);
  if (saved.includes(ID) && !sel.includes(ID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
