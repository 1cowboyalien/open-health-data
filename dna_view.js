/* DNA section in the Library of the lab viewer (labs.html). Used by make_lab_view.py when local/dna/dna.json exists.
   Everything about the patient (sample, genes, copy ratios, mutations, drugs, flags, wording) comes from DNA_DATA, never from this code.
   Panel dna:genes = gene copy number in one sequenced sample next to the drugs that target each gene:
     Genes and drugs    = one row per gene: copies vs the genome average (log scale), a mutation tag, drug chips
                          (filled = found in the medication records); click a row for its card
     All gained regions = every gained stretch with the genes in it
     Mitochondria view  = (when DNA_DATA.mito exists) variant table for the mitochondrial genome and a drawing of the
                          reads around one position (one row per read, letters only where a read differs)
     Findings views     = one per entry of DNA_DATA.views: an intro, optional pictures (figures, drawn under the intro), any number of plain tables (a cell may be a
                          {chip,strong} tag) and notes; for further topics that need no drawing of their own
     Microbes view      = (when DNA_DATA.microbes exists) organisms named among reads that did not match the reference,
                          and a table of where every unmatched read went
   Words are folded: each view opens on one sentence and its pictures; the rest of the intro, "What it may mean", picture captions, flag
                          texts, sources and long table cells open from drop-downs. A findings view starts with a row of small pictures, one per
                          gene or mutation it names, and the first one drawn large.
   What it looks like = (when DNA_DATA.visuals exists) a gene name, a position or a flag in any view opens a card with pictures of the
                          sequencing reads (copy number, depth at the change, the reads letter by letter, depth across the gene; made
                          outside this repo, served at /dna/img/) and, where the server allows it (/dna/access: this Mac and the home
                          network), the IGV genome browser on the reads themselves (/dna/igv/), with track switches, one read-depth
                          scale for all rows or one each, and a key to IGV's colours and symbols
   Flags (DNA_DATA.flags) show as boxes at the top of the panel and as rows in the Library.
   It plugs into the same hooks as the MRD, imaging, procedure and pathology panels (MRD.isId/title/unit/h0/panel/refresh/section).
   Data: DNA_DATA = {sample:{label,date,source,analysis}, groups:[{key,title}], n_genes_measured, status_labels:{status:text}, footnote,
     genes:[{gene,group,chrom,start,end,ratio,state,bins,tumor_reads,normal_reads,region,note,mutation:{name,reads,effect}|null,
             drugs:[{drug,cls,status,note,checked,labels:[{name,link,date}],given:{first,last,orders}|null}]}], regions:[{chrom,start,end,kb,ratio,state,genes}],
     flags:[{date,by,title,text,source}],
     mito:{title,intro,sample_names:[a,b],variants:[{pos,change,a_alt,a_depth,a_pct,b_alt,b_depth,call,note,flag}],notes:[text],source,
           pileup:{pos,start,ref,caption,samples:[{label,summary,rows:[{s,e,d:{pos:letter}}]}]}|null}|null,
     views:[{key,title,count,intro,figures:[{src (a data:image/ address),alt,caption}],tables:[{title,columns:[text],rows:[[text|{chip,strong}]]}],notes:[text],source}],
     microbes:{title,intro,sample_names:[a,b],organisms:[{name,tumor,normal,kind,note}],notes:[text],categories:[{label,tumor,normal,what}],source}|null}, made outside this repo (it holds health data).
   Drug status keys: approved-here (approved for this patient's kind of cancer), approved-other, investigational. */
(() => {
  const D = DNA_DATA, ID = 'dna:genes';
  const PANEL = {title: 'DNA · gene copies and matching drugs', unit: D.sample.label + ' · ' + D.genes.length + ' genes shown', h0: 620};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const V = Object.assign({view: 'genes', sort: 'group', cur: null, onlyDrugs: false, vsame: true}, store.get('dna.view', {}));
  const save = () => store.set('dna.view', V);
  /* which genes the table shows: V.genes is 'all' or a list of gene names (ticked in the Library) */
  const ALLG = D.genes.map(g => g.gene);
  if (V.genes == null) V.genes = 'all';
  if (Array.isArray(V.genes)) V.genes = V.genes.filter(x => ALLG.includes(x));
  const inG = name => V.genes === 'all' || V.genes.includes(name);
  const picksG = () => V.genes === 'all' ? ALLG.slice() : V.genes.slice();
  const setPicksG = names => { const ks = ALLG.filter(x => names.includes(x)); V.genes = ks.length === ALLG.length ? 'all' : ks; };
  let BODY = null;
  const redraw = () => { if (BODY && BODY.isConnected) draw(ID, BODY); };
  const STATE = {amplified: 'amplified', gained: 'gained', average: 'about average', lower: 'fewer copies'};
  const STAT = D.status_labels || {};
  const fx = x => (x >= 10 ? x.toFixed(0) : x.toFixed(x >= 2 ? 1 : 2)) + '×';
  const fd = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', {month: 'short', year: 'numeric', timeZone: 'UTC'});
  const LO = -2, HI = 4;                                   // log2 scale: 0.25x .. 16x
  const pos = x => (Math.min(HI, Math.max(LO, Math.log2(x))) - LO) / (HI - LO) * 100;

  if (!document.getElementById('dnaCss')) { const st = document.createElement('style'); st.id = 'dnaCss';
    st.textContent =
      '.dna-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;margin-bottom:8px}' +
      '.dna-b{font-size:11px;padding:1px 8px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer;white-space:nowrap}' +
      '.dna-b.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}' +
      '.dna-wrap{overflow:auto;border-top:1px solid var(--line)}' +
      '.dna-t{width:100%;border-collapse:collapse;font-size:12.5px}.dna-t th{position:sticky;top:0;background:var(--card);text-align:left;font-weight:600;color:var(--ink2);font-size:11px;padding:4px 8px;border-bottom:1px solid var(--line);z-index:1}' +
      '.dna-t td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:middle}.dna-t tr.g td{background:var(--bg);font-weight:600;font-size:11.5px;color:var(--ink2);padding-top:10px}' +
      '.dna-t tr.r{cursor:pointer}.dna-t tr.r:hover td{background:var(--bg)}.dna-t tr.r.cur td{background:var(--band)}' +
      '.dna-gene{font-weight:600}.dna-sub{color:var(--muted);font-size:11px}' +
      '.dna-ax{position:relative;height:18px;min-width:220px}.dna-ax i{position:absolute;top:0;bottom:0;width:1px;background:var(--line)}.dna-ax i.one{background:var(--muted)}' +
      '.dna-fill{position:absolute;top:4px;height:10px;border-radius:2px}.dna-fill.up{background:#c2410c}.dna-fill.dn{background:#2a78d6}.dna-fill.av{background:var(--muted)}' +
      '.dna-val{position:absolute;top:0;font-size:11px;line-height:18px;color:var(--ink);font-variant-numeric:tabular-nums;padding:0 4px;white-space:nowrap}' +
      '.dna-tick{position:relative;height:14px;min-width:220px;font-size:10px;color:var(--muted)}.dna-tick span{position:absolute;transform:translateX(-50%)}' +
      '.dna-chip{display:inline-block;font-size:11px;padding:0 7px;border-radius:9px;margin:1px 3px 1px 0;border:1px solid var(--ink2);color:var(--ink);white-space:nowrap}' +
      '.dna-chip.given{background:var(--ink);color:var(--bg);border-color:var(--ink)}.dna-chip.other{border-style:solid;border-color:var(--muted);color:var(--ink2)}.dna-chip.inv{border-style:dashed;border-color:var(--muted);color:var(--ink2)}' +
      '.dna-mut{display:inline-block;font-size:11px;padding:0 6px;border-radius:3px;background:var(--hi);color:#fff;margin-left:6px}' +
      '.dna-none{color:var(--muted);font-size:11.5px}' +
      '.dna-card{border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:8px 0;background:var(--card);font-size:12.5px}.dna-card h4{margin:0 0 4px;font-size:14px}.dna-card ul{margin:4px 0 0 18px;padding:0}.dna-card li{margin:2px 0}' +
      '.dna-pile{font:12px/1.25 ui-monospace,SFMono-Regular,Menlo,monospace;margin:2px 0 0;letter-spacing:.28em;white-space:pre}.dna-pile .r{font-weight:700;color:var(--ink)}.dna-pile .m{color:var(--muted)}.dna-pile .o{font-weight:700;color:var(--ink)}.dna-pile .x{font-weight:700;color:#c2410c}.dna-pile .hl{background:rgba(194,65,12,.16)}' +
      'details.dna-more{margin:6px 0;font-size:12.5px}details.dna-more>summary{cursor:pointer;color:var(--accent);font-size:12px;width:fit-content;padding:2px 0}details.dna-more>div{border-left:3px solid var(--line);padding:4px 0 4px 12px;margin:2px 0 6px;line-height:1.45;max-width:900px}details.dna-more ul{margin:2px 0 0 18px;padding:0}details.dna-more li{margin:3px 0}' +
      '.dna-lead{font-size:13.5px;line-height:1.4;margin:6px 0 2px;max-width:900px}' +
      '.dna-flag{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;border-left:4px solid var(--hi);padding:3px 10px;margin:4px 0;font-size:12.5px}.dna-flag details.dna-more{margin:0}.dna-flag details.dna-more[open]{flex-basis:100%}' +
      'details.dna-cell>summary{cursor:pointer;list-style:none}details.dna-cell>summary::-webkit-details-marker{display:none}details.dna-cell>summary::after{content:" more";color:var(--accent);white-space:nowrap}details.dna-cell[open]>summary>span{display:none}details.dna-cell[open]>summary::after{content:"less"}' +
      'select.dna-pick{font-size:11.5px;padding:2px 6px;max-width:260px}select.dna-pick option{color:#000;background:#fff}' +
      '.dna-h{font-weight:600;font-size:12.5px;margin:12px 0 4px}' +
      '.dna-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:var(--ink2);margin:6px 0}.dna-foot{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.4}';
    document.head.append(st); }

  /* Words stay folded until asked for: lead() splits a paragraph into its first sentence and the rest, more() is a drop-down (which ones
     are open is remembered while the page is open), cellText() folds a long table cell to its first words. */
  const OPEN = {};
  const lead = t => { t = String(t == null ? '' : t); const m = /^([\s\S]{30,240}?[.!?])\s+(?=[A-Z0-9"'(])/.exec(t); return m ? [m[1], t.slice(m[0].length)] : [t, '']; };
  const more = (key, label, html) => html ? '<details class="dna-more" data-more="' + esc(key) + '"' + (OPEN[key] ? ' open' : '') + '><summary>' + label + '</summary><div>' + html + '</div></details>' : '';
  const introBlock = (key, text) => { const [a, b] = lead(text); return '<div class="dna-lead">' + esc(a) + '</div>' + more(key + ':intro', 'More about this', esc(b)); };
  const notesBlock = (key, notes) => (notes || []).length ? more(key + ':notes', 'What it may mean (' + notes.length + (notes.length === 1 ? ' point)' : ' points)'), '<ul>' + notes.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>') : '';
  const cellText = t => { t = String(t == null ? '' : t); if (t.length <= 90) return esc(t); let c = t.slice(0, 64); c = c.slice(0, Math.max(c.lastIndexOf(' '), 30));
    return '<details class="dna-cell"><summary><span>' + esc(c) + ' …</span></summary>' + esc(t) + '</details>'; };
  const chip = d => { const c = d.given ? 'given' : d.status === 'approved-here' ? '' : d.status === 'approved-other' ? 'other' : 'inv';
    const tip = d.cls + ' · ' + STAT[d.status] + (d.given ? '\nIn the medication records: ' + fd(d.given.first) + ' to ' + fd(d.given.last) : '\nNot in the medication records') + (d.note ? '\n' + d.note : '');
    const vk = typeof VMAP === 'object' && VMAP[String(d.drug).toLowerCase()];   // a drug with a how-it-works picture opens it on click
    return '<span class="dna-chip ' + c + (vk ? ' dna-see" data-vis="' + esc(vk) : '') + '" title="' + esc(tip + (vk ? '\nClick to see how it works' : '')) + '">' + (d.given ? '✓ ' : '') + esc(d.drug) + (vk ? ' ▸' : '') + '</span>'; };
  const bar = g => { const p1 = pos(1), p = pos(g.ratio), cls = g.state === 'average' ? 'av' : g.ratio > 1 ? 'up' : 'dn';
    const l = Math.min(p, p1), w = Math.max(Math.abs(p - p1), .6);
    const lab = g.ratio >= 1 ? 'left:' + (p + .5) + '%' : 'right:' + (100 - p + .5) + '%';
    return '<div class="dna-ax">' + [.25, .5, 1, 2, 4, 8, 16].map(t => '<i class="' + (t === 1 ? 'one' : '') + '" style="left:' + pos(t) + '%"></i>').join('') +
      '<div class="dna-fill ' + cls + '" style="left:' + l + '%;width:' + w + '%"></div><span class="dna-val" style="' + lab + '">' + fx(g.ratio) + '</span></div>'; };
  const ticks = '<div class="dna-tick">' + [.25, .5, 1, 2, 4, 8, 16].map(t => '<span style="left:' + pos(t) + '%">' + t + '×</span>').join('') + '</div>';

  /* ---- "What it looks like": pictures of the sequencing reads for a gene, mutation or flagged site (DNA_DATA.visuals, pictures at
     /dna/img/), and the IGV genome browser on the reads themselves (/dna/igv/, offered only where the server allows it: /dna/access).
     DNA_DATA.visuals = {items:{key:{title,name,label,kind,pics:[copy|site|letters|gene],thumb (true: a small preview is at <key>_thumb.png),locus,wide,match:[text]}},
       tracks:[{key,name,type:'alignment'|'wig'|'annotation',file,color,on,height}]}. Sample and laboratory names come from the data. ---- */
  const VIS = D.visuals || null, VI = VIS ? VIS.items || {} : {}, VMAP = {};
  Object.keys(VI).forEach(k => { VMAP[k.toLowerCase()] = k; (VI[k].match || []).forEach(m => { VMAP[String(m).toLowerCase()] = k; }); });
  /* a cell's text -> an item: the whole text, else its first two words, else its first word */
  const visKey = t => { if (!VIS || t == null) return null; t = String(t).trim().toLowerCase(); if (VMAP[t]) return VMAP[t];
    const w = t.split(/[\s,;()]+/).filter(Boolean); if (w.length > 1 && VMAP[w[0] + ' ' + w[1]]) return VMAP[w[0] + ' ' + w[1]];
    const m = /^[a-z0-9:.-]+/.exec(t); return (m && VMAP[m[0]]) || null; };
  /* a table row -> the items it names: the first two cells read together (a gene and its change), else the first cell; then any further Gene or Marker column */
  const NAMECOL = c => /^(gene|marker)$/i.test(String(c).trim());
  const rowKeys = (cells, heads) => { const ks = [], put = (i, k) => { if (k && !ks.some(x => x[1] === k)) ks.push([i, k]); };
    put(0, (cells.length > 1 && VMAP[(cells[0] + ' ' + cells[1]).trim().toLowerCase()]) || visKey(cells[0]));
    heads.forEach((c, i) => { if (i && NAMECOL(c)) put(i, visKey(cells[i])); }); return ks; };
  const VMODES = {copy: 'Copy number', site: 'Depth at the change', letters: 'The letters', gene: 'Read depth across the gene', how: 'How it works', igv: 'Explore in IGV'};
  const VCAP = {
    copy: 'Each dot compares the tumor\'s read depth with its own normal sample, and then with the average for the whole genome: 1× is average, 2× is twice as many reads as average. Top: the whole chromosome. Bottom: the stretch around the gene, enlarged. Depth is not the same as copies per cell, which also depends on how much of the sample was tumor. The two colours are two laboratories\' reads.',
    site: 'How many reads cover each letter, one row per sample. Orange: reads that carry the change; the pale band marks its position. These are simple counts made for the picture; figures elsewhere in this section use stricter rules and can differ by a few reads.',
    letters: 'Ten reads picked at random from each sample, written out letter by letter under the reference. Because they are picked at random, the share that carry the change is about the share in the whole sample.',
    how: 'Top row: the drug\'s steps, drawn (not to scale). Middle row: real molecular shapes from public structure databases; each caption says whether the shape was measured in a laboratory or predicted by software, and whether it shows the drug itself or a close relative. Bottom row: what Erica\'s own records and DNA show for this drug and its target. How the drug works is general knowledge from its label, not from her records.',
    gene: 'Read depth across the gene, one row per sample. Peaks sit on exons because these tests read exons only. Peaks with no exon drawn beneath belong to a neighbouring gene.'};
  const SCALE_NOTE = 'Samples were not sequenced to the same total depth, so part of a height difference on "Same scale" is simply how much each sample was sequenced. The copy number picture corrects for that.';
  let ACCESS = {igv: false}, IGVEL = null, IGVB = null, IGVBUSY = Promise.resolve(), IGVLIB = null, IGVT = null, IGVMAX = null;
  if (VIS) fetch('/dna/access').then(r => r.ok ? r.json() : {igv: false}).then(j => { ACCESS = j || {igv: false}; if (V.vis) redraw(); }).catch(() => {});
  if (VIS && !document.getElementById('dnaVisCss')) { const st = document.createElement('style'); st.id = 'dnaVisCss';
    st.textContent =
      '.dna-see{color:var(--accent);cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}' +
      '.dna-vis h4 button{float:right}.dna-vis img{display:block;width:100%;max-width:1000px;height:auto;border-radius:8px;border:1px solid var(--line);background:#fff}' +
      '.dna-vtabs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}' +
      '.dna-strip{display:flex;gap:8px;overflow-x:auto;padding:4px 2px 8px;margin:6px 0 0;scrollbar-width:thin}' +
      '.dna-tile{flex:0 0 150px;display:flex;flex-direction:column;gap:2px;align-items:stretch;text-align:left;padding:4px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink);cursor:pointer;font-size:11px}' +
      '.dna-tile img{width:100%;height:90px;object-fit:contain;object-position:center top;border-radius:5px;background:#fff;border:0}.dna-tile b{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dna-tile span{color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-height:13px}' +
      '.dna-tile:hover{border-color:var(--ink2)}.dna-tile.on{background:var(--card);color:var(--ink);border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}' +
      '.dna-igv{background:#fff;color:#000;border:1px solid var(--line);border-radius:8px;min-height:420px;overflow:hidden;position:relative;z-index:0;isolation:isolate}' +
      '.dna-sw{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;margin:6px 0}.dna-sw label{display:flex;gap:5px;align-items:center;cursor:pointer}' +
      'details.dna-lgd{margin-top:10px;border:1px solid var(--line);border-radius:8px}details.dna-lgd summary{cursor:pointer;padding:6px 10px;font-weight:600;list-style:none;display:flex;justify-content:space-between;align-items:center}' +
      'details.dna-lgd summary::-webkit-details-marker{display:none}details.dna-lgd[open] summary .dna-b::after{content:"Minimize"}details.dna-lgd:not([open]) summary .dna-b::after{content:"Show"}' +
      '.dna-lg{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:4px 22px;padding:2px 10px 10px;font-size:12px}' +
      '.dna-lg h5{grid-column:1/-1;margin:8px 0 2px;font-size:11px;color:var(--ink2);font-weight:600}.dna-lg div{display:flex;gap:8px;align-items:flex-start}' +
      '.dnl{flex:0 0 44px;height:13px;margin-top:2px;position:relative;display:flex;align-items:center;justify-content:center;font:700 10px/1 ui-monospace,monospace}' +
      '.dnl.read{background:#b4b4b4;clip-path:polygon(0 0,86% 0,100% 50%,86% 100%,0 100%)}.dnl.faint{background:#e6e6e6;border:1px solid #cfcfcf}' +
      '.dnl.del{background:linear-gradient(#b4b4b4,#b4b4b4) left/13px 100% no-repeat,linear-gradient(#b4b4b4,#b4b4b4) right/13px 100% no-repeat,linear-gradient(#000,#000) center/100% 2px no-repeat}' +
      '.dnl.ins{background:#b4b4b4}.dnl.ins::after{content:"";width:4px;height:13px;background:#8a5ea1}' +
      '.dnl.gap{background:linear-gradient(to right,#b4b4b4 0 42%,transparent 42% 58%,#b4b4b4 58%)}' +
      '.dnl.cov{background:#b4b4b4}.dnl.dip{background:#b4b4b4;clip-path:polygon(0 0,35% 0,35% 45%,65% 45%,65% 0,100% 0,100% 100%,0 100%)}' +
      '.dnl.covalt{background:linear-gradient(to right,#b4b4b4 0 44%,#0000c8 44% 56%,#b4b4b4 56%)}.dnl.black{background:linear-gradient(#000,#000) center/100% 4px no-repeat}' +
      '.dnl.c1{background:#c80000}.dnl.c2{background:#000096}.dnl.c3{background:#009600}.dnl.c4{background:#1432c8}.dnl.c5{background:#009696}.dnl.c6{background:linear-gradient(to right,#b46a2a 0 33%,#7a3fa0 33% 66%,#c9a227 66%)}' +
      '.dnl.ref{background:linear-gradient(to right,#00c800 0 25%,#0000c8 25% 50%,#d17105 50% 75%,#ff0000 75%)}' +
      '.dnl.exon{background:linear-gradient(#00008b,#00008b) center/100% 2px no-repeat}.dnl.exon::after{content:"";width:15px;height:13px;background:#00008b}' +
      '.dnl.utr{background:linear-gradient(#00008b,#00008b) center/100% 2px no-repeat}.dnl.utr::after{content:"";width:15px;height:6px;background:#00008b}' +
      '.dnl.dash{background:repeating-linear-gradient(to right,#6b7280 0 4px,transparent 4px 8px) center/100% 2px no-repeat}' +
      '.dnl.pos{background:linear-gradient(#d00,#d00) center/3px 100% no-repeat;border:1px solid #999;border-radius:7px}' +
      '.dnl.fwd{background:rgba(230,150,150,.75);clip-path:polygon(0 0,86% 0,100% 50%,86% 100%,0 100%)}.dnl.rev{background:rgba(150,150,230,.75);clip-path:polygon(14% 0,100% 0,100% 100%,14% 100%,0 50%)}' +
      '.dnl.conn{background:linear-gradient(#b4b4b4,#b4b4b4) left/14px 100% no-repeat,linear-gradient(#b4b4b4,#b4b4b4) right/14px 100% no-repeat,linear-gradient(#b4b4b4,#b4b4b4) center/100% 1.5px no-repeat}' +
      '.dnl.clip{background:linear-gradient(to right,#ff0000 0 8%,#00c800 8% 16%,#0000c8 16% 24%,#b4b4b4 24%)}.dnl.sq{background:repeating-linear-gradient(#b4b4b4 0 2px,transparent 2px 3.5px)}' +
      '.dnl.txt{font:600 10px/1 sans-serif;color:var(--ink);border:1px solid var(--line);border-radius:4px}';
    document.head.append(st); }
  const lgRow = (cls, text, inner) => '<div><span class="dnl ' + cls + '"' + (inner && inner.style ? ' style="' + inner.style + '"' : '') + '>' + (inner && inner.html || '') + '</span><span>' + text + '</span></div>';
  function igvLegend() {
    const wig = ((VIS && VIS.tracks) || []).filter(t => t.type === 'wig');
    return '<details class="dna-lgd" ' + (V.vlegend === true ? 'open' : '') + '><summary>What the colours, symbols and lines mean in IGV<span class="dna-b"></span></summary><div class="dna-lg">' +
      '<h5>Reads (each grey row is one read: one short stretch of DNA read by the machine)</h5>' +
      lgRow('read', 'Grey bar: a read whose letters match the reference. The pointed end shows which direction it was read.') +
      lgRow('del', '<b>Two grey pieces joined by a thin black line: a deletion.</b> The letters under the line are missing from that read.') +
      lgRow('', 'Coloured letter or block inside a read: a letter that differs from the reference (A green, C blue, G orange-brown, T red). One alone is usually machine noise; the same letter in a column of reads is a real difference.', {style: 'background:#b4b4b4;color:#fff', html: '<span style="background:#00c800">A</span><span style="background:#0000c8">C</span><span style="background:#d17105">G</span><span style="background:#ff0000">T</span>'}) +
      lgRow('ins', 'Purple mark: extra letters in that read (an insertion). Click it to see them.') +
      lgRow('gap', 'White gap between two grey bars on one row: nothing missing. Two separate reads are drawn on the same row to save space.') +
      lgRow('faint', 'Very pale read: it fits more than one place in the genome equally well, so its position is not trustworthy.') +
      '<h5>Reads drawn in a colour instead of grey (the read\'s partner is not where expected; can hint at a rearrangement, single ones are common noise)</h5>' +
      lgRow('c1', 'Red: the two ends of the DNA fragment lie farther apart than expected.') + lgRow('c2', 'Dark blue: the two ends lie closer together than expected.') +
      lgRow('c3', 'Green: the two ends face away from each other.') + lgRow('c4', 'Blue: both ends face the same way, rightward.') +
      lgRow('c5', 'Teal: both ends face the same way, leftward.') + lgRow('c6', 'Any other colour: the partner read lies on a different chromosome; each chromosome has its own colour.') +
      '<h5>Depth graph (the grey histogram above each set of reads)</h5>' +
      lgRow('cov', 'Grey: how many reads cover each letter. The small numbers at the left are the bottom (0) and top of its scale.') +
      lgRow('dip', 'A dip in the grey: fewer reads cover those letters, as happens across a deletion carried by some reads.') +
      lgRow('covalt', 'Coloured bar: a position where a notable share of reads differ from the reference; the colours show the mix of letters.') +
      lgRow('black', 'Thick black strip just under the depth graph: not DNA. It marks that more reads exist here than are drawn (a sample is shown to keep the page fast). A break in the strip means every read there is drawn.') +
      '<h5>Other rows</h5>' +
      lgRow('ref', 'Row under the ruler: the reference genome. Letters when zoomed in to about 60 letters or fewer, a colour strip when zoomed out.') +
      lgRow('exon', 'Genes row, thick box: a protein-coding part of an exon; the gene\'s name is printed beneath. The line with small arrows is an intron and shows the direction the gene is read.') +
      lgRow('utr', 'Genes row, thin box: part of an exon that is not translated into protein.') +
      wig.map(t => lgRow('', esc(t.name) + ': one dot per 1,000 letters, the tumor\'s depth compared with its normal sample and the genome average.', {style: 'background:radial-gradient(circle,' + esc(t.color || '#888') + ' 3px,transparent 3.5px)'})).join('') +
      (wig.length ? lgRow('dash', 'Dotted line in those rows: 1, the genome average. Dots above it mean extra copies; the scale runs 0 to 10.') : '') +
      '<h5>Only after you change a row\'s settings (the gear at its right)</h5>' +
      lgRow('fwd', 'Colour by read strand, pink: the read came from the forward strand of the DNA.') +
      lgRow('rev', 'Colour by read strand, lilac-blue: the reverse strand. A real change shows on both colours; one seen on only one colour is suspect.') +
      lgRow('conn', 'View as pairs: the two reads from the two ends of one DNA fragment share a row, joined by a thin line the colour of the reads. The stretch under it was simply not read.') +
      lgRow('ref', 'Show all bases: every letter of every read is coloured, not only the ones that differ.') +
      lgRow('clip', 'Show soft clips: the ends of a read that did not match here, drawn as coloured letters. Many reads clipped at one position can mark a breakpoint.') +
      lgRow('sq', 'Display mode squished: reads as very thin rows. Full: one read per row. Group by: reads sorted into labelled blocks.') +
      lgRow('txt', 'Set data range / Autoscale: the scale of that row\'s depth graph. The Auto scale and Same scale buttons above set all read rows at once.', {html: '0–N'}) +
      lgRow('txt', 'Reference row: Three-frame Translate shows the amino acids the letters would code for (green = start, red = stop); Reverse shows the opposite strand.', {html: 'aa'}) +
      '<h5>Frame and controls</h5>' +
      lgRow('pos', 'Rounded bar at the top with a red line: the whole chromosome, and where on it you are looking.') +
      lgRow('txt', 'Boxed name at the top left of a row: which sample or data set it shows. Gear at the right: that row\'s settings. Grey bar at the right: drag to move the row.', {html: 'Name'}) +
      lgRow('txt', 'Top bar: chromosome menu, a box to type a gene name or position, and − + to zoom. The other buttons switch on a centre line, a line that follows the mouse, the row names, and save a picture.', {html: '− +'}) +
      '</div></details>'; }
  const tilePic = it => it.pics.includes('letters') ? 'letters' : it.pics[0];
  /* a row of small pictures, one per gene or mutation of the view; the chosen one is drawn large beneath */
  const strip = (ks, cur) => '<div class="dna-strip">' + ks.map(k => { const it = VI[k];
    return '<button class="dna-tile' + (k === cur ? ' on' : '') + '" data-vis="' + esc(k) + '" title="' + esc(it.title + (it.name ? ' ' + it.name : '') + (it.label ? '\n' + it.label : '')) + '"><img loading="lazy" src="/dna/img/' + encodeURIComponent(k) + '_' + (it.thumb ? 'thumb' : tilePic(it)) + '.png" alt=""><b>' + esc(it.title) + '</b><span>' + esc(it.name || it.label || '') + '</span></button>'; }).join('') + '</div>';
  function visCard(key, auto) {   // auto: shown without being asked for (the first of a view), so it never starts the genome browser by itself
    const it = VI[key], modes = it.pics.concat(ACCESS.igv && VIS.tracks && it.kind !== 'drug' ? ['igv'] : []);
    let m = V.vmode || 'letters'; if (!modes.includes(m) || (auto && m === 'igv')) m = modes.includes('letters') ? 'letters' : modes[0];
    const scaled = m === 'site' || m === 'gene' || m === 'igv';
    let h = '<div class="dna-card dna-vis" data-viskey="' + esc(key) + '"><h4><button class="dna-b" data-visx title="Close">×</button>' + (it.kind === 'drug' ? 'How it works: ' : 'What it looks like: ') + esc(it.title) + (it.name ? ' ' + esc(it.name) : '') + (it.label ? ' <span class="dna-sub">' + esc(it.label) + '</span>' : '') + '</h4>' +
      '<div class="dna-vtabs">' + modes.map(k => '<button class="dna-b' + (k === m ? ' on' : '') + '" data-vmode="' + k + '">' + VMODES[k] + '</button>').join('') +
      (scaled ? '<span style="color:var(--muted)">|</span><span style="font-size:11px;color:var(--ink2)">Read-depth scale:</span><button class="dna-b' + (V.vsame ? '' : ' on') + '" data-vsame="0" title="Each row is stretched to fill its own height, so shapes are easy to see">Auto scale</button><button class="dna-b' + (V.vsame ? ' on' : '') + '" data-vsame="1" title="All rows share one scale, so the height difference is the difference in read count. ' + esc(SCALE_NOTE) + '">Same scale</button>' : '') + '</div>';
    if (m === 'igv') {
      h += '<div class="dna-vtabs">' + (it.kind !== 'gene' ? '<button class="dna-b" data-vgo="locus">Go to the change</button>' : '<button class="dna-b" data-vgo="locus">Go to the gene</button>') + (it.wide ? '<button class="dna-b" data-vgo="wide">Wider stretch (copy number)</button>' : '') + '</div>' +
        '<div class="dna-sw">' + VIS.tracks.map(t => '<label><input type="checkbox" data-vtrack="' + esc(t.key) + '"' + (trackOn(t) ? ' checked' : '') + '>' + esc(t.name) + '</label>').join('') + '</div>' +
        '<div data-igvslot></div>' +
        more('vis:igv', 'How to use the genome browser', 'IGV (Integrative Genomics Viewer) on the reads themselves; shown only on the home network. Drag to move, + and − to zoom, click a read for its details. The row of coloured letters under the ruler is the reference genome. Read rows appear once you zoom in, and only the neighbourhoods of the genes and sites in this section hold reads.') + igvLegend();
    } else {
      h += '<img src="/dna/img/' + encodeURIComponent(key) + '_' + m + (V.vsame && (m === 'site' || m === 'gene') ? '_same' : '') + '.png" alt="' + esc(it.title + ': ' + VMODES[m]) + '" loading="lazy">' +
        more('vis:' + m, 'How to read this picture', esc(VCAP[m]) + (V.vsame && scaled ? ' ' + esc(SCALE_NOTE) : ''));
    }
    return h + '</div>'; }
  const trackOn = t => (V.vtracks && t.key in V.vtracks) ? V.vtracks[t.key] : !!t.on;
  const trackCfg = t => { const c = {name: t.name, type: t.type, url: '/dna/igv/' + t.file, height: t.height || 70};
    if (t.type === 'alignment') Object.assign(c, {format: 'bam', indexURL: '/dna/igv/' + t.file + '.bai', samplingDepth: 150});
    else if (t.type === 'wig') Object.assign(c, {format: 'bedgraph', min: 0, max: 10, color: t.color || '#888', graphType: 'points', windowFunction: 'mean', guideLines: [{color: '#6b7280', dotted: true, y: 1}]});
    else Object.assign(c, {format: 'bed', displayMode: 'EXPANDED'});
    return c; };
  function covMax(v) { let m = 0; for (const vp of v.viewports) { const f = vp.cachedFeatures || (vp.featureCache && vp.featureCache.features); if (!f) continue;
    const cm = f.coverageMap || (f.alignmentContainer && f.alignmentContainer.coverageMap); if (!cm || !cm.coverage) continue;
    const rf = vp.referenceFrame, s = Math.floor(rf.start), e = Math.ceil(rf.start + rf.bpPerPixel * vp.getWidth());
    for (let p = Math.max(s, cm.bpStart); p < e; p++) { const c = cm.coverage[p - cm.bpStart]; if (c && c.total > m) m = c.total; } } return m; }
  function igvScale(force) { if (!IGVB) return; const al = IGVB.trackViews.filter(v => v.track.type === 'alignment' && v.track.coverageTrack);
    const M = V.vsame ? Math.max(10, ...al.map(covMax)) : 0; if (!force && M === IGVMAX) return; IGVMAX = M;
    for (const v of al) { const c = v.track.coverageTrack; c.autoscale = !V.vsame; if (V.vsame) c.dataRange = {min: 0, max: M}; v.repaintViews(); } }
  function igvOpen(slot, key, where) {
    const it = VI[key], locus = (where === 'wide' && it.wide) || it.locus;
    if (!IGVLIB) IGVLIB = new Promise((ok, bad) => { const s = document.createElement('script'); s.src = '/dna/igv/lib/igv.min.js'; s.onload = ok; s.onerror = bad; document.head.append(s); });
    if (!IGVEL) { IGVEL = document.createElement('div'); IGVEL.className = 'dna-igv'; IGVEL.textContent = 'Loading the genome browser…'; }
    if (IGVEL.parentNode !== slot) slot.append(IGVEL);
    IGVBUSY = IGVBUSY.then(() => IGVLIB).then(() => {
      if (IGVB) return IGVB.search(locus);
      IGVEL.textContent = '';
      return igv.createBrowser(IGVEL, {reference: {id: 'reference', name: 'reference', fastaURL: '/dna/igv/ref/genome.fa', indexURL: '/dna/igv/ref/genome.fa.fai', wholeGenomeView: false},
        locus: locus, tracks: VIS.tracks.filter(trackOn).map(trackCfg)}).then(b => { IGVB = b;
          if (!IGVT) IGVT = setInterval(() => { if (IGVB && IGVEL.isConnected && V.vsame) igvScale(false); }, 1500); });
    }).then(() => igvScale(true)).catch(e => { IGVEL.textContent = 'The genome browser could not start: ' + (e && e.message || e); }); }
  function visWire(body) {
    const showVis = k => { V.vis = k; V.visOff = false; save(); redraw(); const c = body.querySelector('.dna-vis'); if (c) c.scrollIntoView({block: 'nearest'}); };
    body.querySelectorAll('.dna-t').forEach(T => { const heads = [...T.querySelectorAll('thead th')].map(th => th.textContent);
      T.querySelectorAll('tbody tr').forEach(tr => { if (tr.classList.contains('g') || tr.classList.contains('r')) return;
        const cellText0 = td => { const d = td.querySelector('details.dna-cell'); return d ? d.lastChild.textContent : td.textContent; };
        rowKeys([...tr.children].map(cellText0), heads).forEach(([i, k]) => { const td = tr.children[i];
          const el = td.querySelector('.dna-gene') || td; el.classList.add('dna-see'); el.title = 'See what this looks like in the reads'; el.onclick = () => showVis(k); }); }); });
    body.querySelectorAll('[data-vis]').forEach(b => b.onclick = e => { e.stopPropagation(); showVis(b.dataset.vis); });
    const x = body.querySelector('[data-visx]'); if (x) x.onclick = () => { V.vis = null; V.visOff = true; save(); redraw(); };
    const on = body.querySelector('.dna-tile.on'); if (on) { const S = on.parentNode; S.scrollLeft = Math.max(0, on.getBoundingClientRect().left - S.getBoundingClientRect().left + S.scrollLeft - (S.clientWidth - on.offsetWidth) / 2); }
    body.querySelectorAll('[data-vmode]').forEach(b => b.onclick = () => { V.vmode = b.dataset.vmode; const c = b.closest('[data-viskey]'); if (c) { V.vis = c.dataset.viskey; V.visOff = false; } save(); redraw(); });
    body.querySelectorAll('[data-vsame]').forEach(b => b.onclick = () => { V.vsame = b.dataset.vsame === '1'; save();
      if (body.querySelector('[data-igvslot]')) { body.querySelectorAll('[data-vsame]').forEach(o => o.classList.toggle('on', (o.dataset.vsame === '1') === V.vsame)); igvScale(true); } else redraw(); });
    const slot = body.querySelector('[data-igvslot]');
    if (slot && V.vis && VI[V.vis]) { igvOpen(slot, V.vis, V.vwhere);
      body.querySelectorAll('[data-vgo]').forEach(b => b.onclick = () => { V.vwhere = b.dataset.vgo; igvOpen(slot, V.vis, V.vwhere); });
      body.querySelectorAll('[data-vtrack]').forEach(c => c.onchange = () => { const t = VIS.tracks.find(t => t.key === c.dataset.vtrack); V.vtracks = Object.assign({}, V.vtracks); V.vtracks[t.key] = c.checked; save();
        IGVBUSY = IGVBUSY.then(() => IGVB && (c.checked ? IGVB.loadTrack(trackCfg(t)) : IGVB.removeTrackByName(t.name))).then(() => igvScale(true)).catch(() => {}); });
      const lg = body.querySelector('details.dna-lgd'); if (lg) lg.ontoggle = () => { V.vlegend = lg.open; save(); }; } }

  const PHN = () => window.matchMedia('(max-width:760px)').matches;   // a phone: the gene card's drug list opens on a tap
  function card(g) {
    return '<div class="dna-card"><h4>' + esc(g.gene) + ' <span class="dna-sub">chr' + esc(g.chrom) + ':' + (g.start / 1e6).toFixed(2) + ' Mb (hg19)' + (g.region ? ' · ' + esc(g.region) : '') + '</span></h4>' +
      '<div><b>' + fx(g.ratio) + ' the genome average</b> (' + STATE[g.state] + '): ' + g.tumor_reads.toLocaleString() + ' tumor reads vs ' + g.normal_reads.toLocaleString() + ' normal reads over ' + g.bins + ' captured 1 kb bins.</div>' +
      (g.note ? '<div>' + esc(g.note) + '</div>' : '') +
      (g.mutation ? '<div style="margin-top:4px"><b>Mutation:</b> ' + esc(g.mutation.name) + ' · ' + esc(g.mutation.reads) + '<br>' + esc(g.mutation.effect) + '</div>' : '') +
      (g.drugs.length ? (PHN() ? '<details style="margin-top:6px"><summary style="cursor:pointer"><b>Drugs that target it (' + g.drugs.length + ')</b></summary><ul>' : '<div style="margin-top:6px"><b>Drugs that target it</b><ul>') + g.drugs.map(d => '<li><b>' + esc(d.drug) + '</b> · ' + esc(d.cls) + ' · ' + STAT[d.status] +
        (d.given ? ' · <b>given</b> ' + fd(d.given.first) + ' to ' + fd(d.given.last) + ' (medication records)' : ' · not in the medication records') + (d.note ? '<br><span class="dna-sub">' + esc(d.note) + '</span>' : '') + ((d.labels || []).length ? '<br><span class="dna-sub">' + (d.checked ? 'Label checked ' + esc(d.checked) + ': ' : '') + d.labels.map(l => l.link ? '<a href="' + esc(l.link) + '" target="_blank" rel="noopener" style="color:var(--accent)">' + esc(l.name) + ' label ↗</a>' : esc(l.name) + ' (no US label)').join(' · ') + '</span>' : '') + '</li>').join('') + '</ul>' + (PHN() ? '</details>' : '</div>')
        : '<div class="dna-none" style="margin-top:6px">No drug targets this gene.</div>') +
      '<div class="dna-sub" style="margin-top:6px">Source: ' + esc(D.sample.source) + ' · ' + esc(D.sample.analysis) + '</div></div>'; }

  const flagSee = f => { if (!VIS) return ''; const ks = []; String(f.title).split(/[^A-Za-z0-9:-]+/).forEach(w => { const k = visKey(w); if (k && !ks.includes(k)) ks.push(k); });
    return ks.map(k => '<button class="dna-b" data-vis="' + esc(k) + '" title="See what it looks like in the reads">See ' + esc(VI[k].title) + '</button>').join(''); };
  const viewKeys = X => { const ks = []; if (!VIS) return ks; (X.tables || []).forEach(T => T.rows.forEach(r => rowKeys(r.map(c => c && typeof c === 'object' ? c.chip : c == null ? '' : String(c)), T.columns).forEach(([i, k]) => { if (!ks.includes(k)) ks.push(k); }))); return ks; };
  function draw(id, body) {
    BODY = body;
    let h = '<div class="dna-bar">' +
      [['genes', 'Genes and drugs'], ['regions', 'All gained regions']].concat(D.mito ? [['mito', D.mito.title]] : []).concat(D.microbes ? [['microbes', D.microbes.title]] : []).map(([k, t]) => '<button class="dna-b' + (V.view === k ? ' on' : '') + '" data-view="' + k + '">' + t + '</button>').join('') +
      ((D.views || []).length ? '<select class="dna-b dna-pick' + (V.view.startsWith('x:') ? ' on' : '') + '" data-viewpick aria-label="More findings"><option value="">More findings (' + D.views.length + ') ▾</option>' + D.views.map(v => '<option value="x:' + esc(v.key) + '"' + (V.view === 'x:' + v.key ? ' selected' : '') + '>' + esc(v.title) + '</option>').join('') + '</select>' : '') +
      (V.view === 'genes' ? '<span style="color:var(--muted)">|</span>' +
        [['group', 'Grouped'], ['ratio', 'By copy number'], ['chrom', 'By chromosome']].map(([k, t]) => '<button class="dna-b' + (V.sort === k ? ' on' : '') + '" data-sort="' + k + '">' + t + '</button>').join('') +
        '<label style="font-size:11px;margin-left:6px"><input type="checkbox" data-od ' + (V.onlyDrugs ? 'checked' : '') + '> only genes with a drug</label>' : '') +
      '<span style="margin-left:auto;color:var(--ink2)">' + esc(D.sample.label) + ' · ' + D.n_genes_measured.toLocaleString() + ' genes measured</span></div>';
    (D.flags || []).forEach((f, i) => { h += '<div class="dna-flag"><b>⚑ ' + esc(f.title) + '</b>' + flagSee(f) +
      more('flag:' + i, 'Why it is flagged', esc(f.text) + '<div class="dna-sub" style="margin-top:4px">' + esc(f.date) + ' · flagged by ' + esc(f.by) + ' · ' + esc(f.source) + '</div>') + '</div>'; });
    /* pictures first: the genes and mutations a view names as a row of small pictures, the chosen (or first) one large beneath */
    const visBlock = ks => { if (!VIS) return ''; const picked = V.vis && VI[V.vis] ? V.vis : null, cur = picked || (V.visOff ? null : ks[0]) || null;
      return (ks.length > 1 ? strip(ks, cur) : '') + (cur ? visCard(cur, !picked) : ''); };
    if (V.view === 'genes') {
      h += '<div class="dna-leg"><span><span class="dna-chip given">✓ drug</span>given (medication records)</span><span><span class="dna-chip">drug</span>' + esc(STAT['approved-here'] || 'approved for this cancer') + ', not in records</span>' +
        '<span><span class="dna-chip other">drug</span>' + esc(STAT['approved-other'] || 'approved elsewhere') + '</span><span><span class="dna-chip inv">drug</span>' + esc(STAT.investigational || 'trials only') + '</span><span><span class="dna-mut">mutation</span>tumor-only mutation found</span></div>';
      const cur = D.genes.find(g => g.gene === V.cur), gc = cur ? card(cur) : '', vc = VIS && V.vis && VI[V.vis] ? visCard(V.vis) : '';
      h += PHN() ? vc + gc : gc + vc;   // a phone: the pictures first, the words under them
      let gs = D.genes.filter(g => (!V.onlyDrugs || g.drugs.length) && inG(g.gene));
      if (V.genes !== 'all') h += '<div class="dna-sub" style="margin:4px 0">' + (V.genes.length ? 'Showing ' + V.genes.length + ' of ' + ALLG.length + ' genes (ticked in the Library). ' : 'No gene is ticked. Tick genes in the Library, or ') + '<button class="dna-b" data-allg>Show all genes</button></div>';
      const row = g => '<tr class="r' + (g.gene === V.cur ? ' cur' : '') + '" data-gene="' + esc(g.gene) + '"><td><span class="dna-gene">' + esc(g.gene) + '</span>' + (g.mutation ? '<span class="dna-mut" title="' + esc(g.mutation.name + '\n' + g.mutation.reads) + '">mutation</span>' : '') +
        '<div class="dna-sub">' + esc(g.region || 'chr' + g.chrom) + '</div></td><td>' + bar(g) + '</td><td>' +
        (g.drugs.length ? g.drugs.map(chip).join('') : '<span class="dna-none">no drug targets it</span>') + '</td></tr>';
      let rows = '';
      if (V.sort === 'group') D.groups.forEach(G => { const x = gs.filter(g => g.group === G.key); if (x.length) rows += '<tr class="g"><td colspan="3">' + esc(G.title) + '</td></tr>' + x.map(row).join(''); });
      else { const CH = c => c === 'X' ? 23 : +c; gs = gs.slice().sort(V.sort === 'ratio' ? (a, b) => b.ratio - a.ratio : (a, b) => CH(a.chrom) - CH(b.chrom) || a.start - b.start); rows = gs.map(row).join(''); }
      h += '<div class="dna-wrap"><table class="dna-t"><thead><tr><th style="width:150px">Gene</th><th style="width:38%">Copies vs genome average (1× = normal)' + ticks + '</th><th>Drugs that target it</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    } else if (V.view.startsWith('x:') && (D.views || []).some(v => 'x:' + v.key === V.view)) {
      const X = D.views.find(v => 'x:' + v.key === V.view);
      const cellx = c => c && typeof c === 'object' ? (c.strong ? '<span class="dna-mut">' + esc(c.chip) + '</span>' : '<span class="dna-chip other">' + esc(c.chip) + '</span>') : esc(c);
      h += introBlock(V.view, X.intro);
      (X.figures || []).filter(F => /^data:image\/(png|jpeg|svg\+xml)[;,]/.test(F.src || '')).forEach(F => { h += '<figure style="margin:10px 0;display:block;width:100%"><img src="' + esc(F.src) + '" alt="' + esc(F.alt || '') + '" style="display:block;width:100%;max-width:960px;height:auto;border-radius:8px;border:1px solid var(--line)"></figure>' + more(V.view + ':fig', 'How to read this picture', esc(F.caption || '')); });
      h += visBlock(viewKeys(X));
      (X.tables || []).forEach(T => { h += '<div class="dna-h">' + esc(T.title) + '</div><div class="dna-wrap"><table class="dna-t"><thead><tr>' + T.columns.map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
        T.rows.map(r => '<tr>' + r.map((c, i) => '<td' + (i === 0 ? ' style="font-weight:600;white-space:nowrap"' : i === r.length - 1 ? ' class="dna-sub" style="color:var(--ink2);font-size:12px"' : ' style="white-space:nowrap"') + '>' + (c && typeof c === 'object' ? cellx(c) : cellText(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>'; });
      h += notesBlock(V.view, X.notes) + more(V.view + ':src', 'Where this comes from', esc(X.source || ''));
    } else if (V.view === 'mito' && D.mito) {
      const M = D.mito, sn = M.sample_names || ['Sample', 'Comparison'];
      h += introBlock('mito', M.intro) + (V.vis && VI[V.vis] ? visCard(V.vis) : '') +
        '<div class="dna-wrap"><table class="dna-t"><thead><tr><th>Position</th><th>Change</th><th style="width:26%">' + esc(sn[0]) + ': share of reads with the change</th><th>' + esc(sn[1]) + '</th><th>Call</th><th>Note</th></tr></thead><tbody>' +
        M.variants.map(v => '<tr' + (v.flag ? ' class="cur"' : '') + '><td><span class="dna-gene">' + v.pos + '</span></td><td>' + esc(v.change) + '</td><td><div class="dna-ax" style="min-width:120px"><div class="dna-fill ' + (v.flag ? 'up' : 'av') +
          '" style="left:0;width:' + Math.max(v.a_pct * .62, 1) + '%"></div><span class="dna-val" style="left:' + (v.a_pct * .62 + 1) + '%">' + v.a_pct.toFixed(v.a_pct < 10 ? 1 : 0) + '% (' + v.a_alt.toLocaleString() + ' of ' + v.a_depth.toLocaleString() + ')</span></div></td><td style="white-space:nowrap">' +
          v.b_alt + ' of ' + v.b_depth + '</td><td>' + (v.flag ? '<span class="dna-mut">⚑ ' + esc(v.call) + '</span>' : '<span class="dna-chip other">' + esc(v.call) + '</span>') + '</td><td class="dna-sub" style="color:var(--ink2)">' + cellText(v.note) + '</td></tr>').join('') +
        '</tbody></table></div>';
      if (M.pileup) { const P = M.pileup, L = P.ref.length;
        h += '<div class="dna-card"><b>What the change looks like: position ' + P.pos + '</b>' + more('mito:pile', 'How to read this picture', esc(P.caption || '')) + '<div style="overflow:auto">';
        const cell = (ch, cls) => '<span class="' + cls + '">' + ch + '</span>';
        P.samples.forEach(S => {
          let t = '<div style="margin-top:8px"><b>' + esc(S.label) + '</b> <span class="dna-sub">' + esc(S.summary) + '</span></div><pre class="dna-pile">';
          t += P.ref.split('').map((c, i) => cell(c, 'r' + (P.start + i === P.pos ? ' hl' : ''))).join('') + '\n';
          S.rows.forEach(r => { let line = '';
            for (let i = 0; i < L; i++) { const x = P.start + i, hl = x === P.pos ? ' hl' : '';
              if (x < r.s || x > r.e) line += cell(' ', hl.trim());
              else { const b = r.d[x]; line += b == null ? cell('·', 'm' + hl) : b !== P.ref[i] ? cell(esc(b), (x === P.pos ? 'x' : 'o') + hl) : cell(esc(b), 'm' + hl); } }
            t += line + '\n'; });
          h += t + '</pre>'; });
        h += '</div></div>'; }
      h += notesBlock('mito', M.notes) + more('mito:src', 'Where this comes from', esc(M.source));
    } else if (V.view === 'microbes' && D.microbes) {
      const M = D.microbes, sn = M.sample_names || ['Sample', 'Comparison'], n = x => x.toLocaleString();
      const mx = Math.max(1, ...M.organisms.map(o => Math.max(o.tumor, o.normal)));
      h += introBlock('microbes', M.intro) + (V.vis && VI[V.vis] ? visCard(V.vis) : '') +
        '<div class="dna-wrap"><table class="dna-t"><thead><tr><th>Organism named</th><th>Kind</th><th style="width:34%">' + esc(sn[0]) + '</th><th>' + esc(sn[1]) + '</th><th>Note</th></tr></thead><tbody>' +
        M.organisms.map(o => '<tr><td><span class="dna-gene">' + esc(o.name) + '</span></td><td><span class="dna-chip other">' + esc(o.kind) + '</span></td><td><div class="dna-ax" style="min-width:120px"><div class="dna-fill ' + (o.tumor ? 'up' : 'av') +
          '" style="left:0;width:' + Math.max(o.tumor / mx * 80, o.tumor ? 1.5 : 0) + '%"></div><span class="dna-val" style="left:' + (o.tumor / mx * 80 + 1) + '%">' + o.tumor + '</span></div></td><td>' + o.normal + '</td><td class="dna-sub" style="color:var(--ink2)">' + cellText(o.note) + '</td></tr>').join('') +
        '</tbody></table></div>' + notesBlock('microbes', M.notes) +
        '<div class="dna-wrap"><table class="dna-t"><thead><tr><th>Where every unmatched read went</th><th style="text-align:right">' + esc(sn[0]) + '</th><th style="text-align:right">' + esc(sn[1]) + '</th><th>What it is</th></tr></thead><tbody>' +
        M.categories.map(c => '<tr><td>' + esc(c.label) + '</td><td style="text-align:right;font-variant-numeric:tabular-nums">' + n(c.tumor) + '</td><td style="text-align:right;font-variant-numeric:tabular-nums">' + n(c.normal) + '</td><td class="dna-sub" style="color:var(--ink2)">' + cellText(c.what) + '</td></tr>').join('') +
        '</tbody></table></div>' + more('microbes:src', 'Where this comes from', esc(M.source));
    } else {
      if (VIS && V.vis && VI[V.vis]) h += visCard(V.vis);
      h += '<div class="dna-wrap"><table class="dna-t"><thead><tr><th>Region (hg19)</th><th>Size</th><th style="width:30%">Copies vs genome average' + ticks + '</th><th>Genes</th></tr></thead><tbody>' +
        D.regions.map(r => '<tr><td>chr' + esc(r.chrom) + ':' + (r.start / 1e6).toFixed(2) + '–' + (r.end / 1e6).toFixed(2) + ' Mb</td><td>' + (r.kb >= 1000 ? (r.kb / 1000).toFixed(1) + ' Mb' : r.kb + ' kb') + '</td><td>' +
          bar({ratio: r.ratio, state: 'gained'}) + '</td><td class="dna-sub" style="font-size:11.5px;color:var(--ink2)">' + esc(r.genes) + '</td></tr>').join('') + '</tbody></table></div>';
    }
    h += more('foot', 'About this data and its limits', esc(D.footnote || ''));
    body.innerHTML = h;
    body.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { V.view = b.dataset.view; V.vis = null; V.visOff = false; save(); redraw(); });
    const vp = body.querySelector('[data-viewpick]'); if (vp) vp.onchange = () => { if (!vp.value) return; V.view = vp.value; V.vis = null; V.visOff = false; save(); redraw(); };
    body.querySelectorAll('details[data-more]').forEach(d => d.ontoggle = () => { OPEN[d.dataset.more] = d.open; });
    body.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { V.sort = b.dataset.sort; save(); redraw(); });
    const od = body.querySelector('[data-od]'); if (od) od.onchange = () => { V.onlyDrugs = od.checked; save(); redraw(); };
    const ag = body.querySelector('[data-allg]'); if (ag) ag.onclick = () => { V.genes = 'all'; save(); redraw(); list(); };
    body.querySelectorAll('tr.r').forEach(tr => tr.onclick = () => { V.cur = V.cur === tr.dataset.gene ? null : tr.dataset.gene; if (VIS) V.vis = V.cur ? visKey(V.cur) : null; save(); redraw(); if (typeof list === 'function') list(); });
    if (VIS) visWire(body);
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

  /* Library: DNA -> the panel + one group per copy-number group; clicking a gene opens its card */
  MRD.section = (el, q) => {
    o.section(el, q);
    const hay = ('dna gene genes copy number amplification exome tumor drugs therapy mitochondria flagged microbes bacteria virus ' + (D.views || []).map(v => v.title).join(' ') + ' ' + (D.microbes ? D.microbes.organisms.map(o => o.name).join(' ') + ' ' : '') + (D.flags || []).map(f => f.title).join(' ') + ' ' + D.genes.map(g => g.gene + ' ' + g.drugs.map(d => d.drug).join(' ')).join(' ')).toLowerCase();
    if (q && !hay.includes(q)) return;
    const SEC = section(el, 'dna', 'DNA', D.sample.label, true, 'sec', q), s0 = SEC.firstChild;
    panelBtns(SEC, 'DNA panel', 'grp:dna', [ID], 'DNA');
    const row = (label, count, tip, checked, onTick, onName, pid) => {   // pid: a panel id (the row is a whole panel) or {key, id, label, pick} (one item in a panel): either way the row gets its own "only"
      const d = document.createElement('div'); d.className = 't';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = checked; cb.setAttribute('aria-label', 'Show ' + label);
      cb.onclick = e => { e.stopPropagation(); onTick(cb.checked); };
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = label; nm.title = tip;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = count;
      d.append(cb, nm); if (pid) d.append(typeof pid === 'string' ? onlyBtn('Show only ' + label + ' (deselect the others)', () => onlyLab('id:' + pid, [pid], label), soloLab && soloLab.key === 'id:' + pid)
        : onlyBtn('Show only this panel, with just ' + pid.label, () => { if (!(soloLab && soloLab.key === pid.key)) pid.pick(); onlyLab(pid.key, [pid.id], pid.label); }, soloLab && soloLab.key === pid.key)); d.append(n); d.onclick = onName || (() => { cb.checked = !cb.checked; onTick(cb.checked); }); return d; };
    /* "only" on a view row (no tick of its own): just the DNA panel, on that view; it goes before the count */
    const viewOnly = (d, view, title) => { const k = 'item:dna:' + (view ? 'view:' + view : 'flag:' + title),   // view null (a flag): the panel as it is
      b = onlyBtn('Show only the DNA panel, on ' + title, () => { if (!(soloLab && soloLab.key === k) && view) { V.view = view; save(); } onlyLab(k, [ID], 'DNA · ' + title); }, soloLab && soloLab.key === k);
      const n = d.querySelector('.n'); if (n) d.insertBefore(b, n); else d.appendChild(b); };
    (D.flags || []).forEach(f => { const d = document.createElement('div'); d.className = 't'; d.title = f.text; d.innerHTML = '<span class="nm">⚑ ' + esc(f.title) + '</span>'; d.onclick = () => { if (!sel.includes(ID)) setLabSel([ID], true); }; viewOnly(d, null, f.title); SEC.append(d); });
    if (D.mito) { const d = document.createElement('div'); d.className = 't'; d.title = D.mito.intro; d.innerHTML = '<span class="nm">' + esc(D.mito.title) + '</span><span class="n">' + D.mito.variants.length + ' sites</span>';
      d.onclick = () => { V.view = 'mito'; save(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } }; viewOnly(d, 'mito', D.mito.title); SEC.append(d); }
    if (D.microbes) { const d = document.createElement('div'); d.className = 't'; d.title = D.microbes.intro; d.innerHTML = '<span class="nm">' + esc(D.microbes.title) + '</span><span class="n">' + D.microbes.organisms.length + ' named</span>';
      d.onclick = () => { V.view = 'microbes'; save(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } }; viewOnly(d, 'microbes', D.microbes.title); SEC.append(d); }
    (D.views || []).forEach(X => { const d = document.createElement('div'); d.className = 't'; d.title = X.intro; d.innerHTML = '<span class="nm">' + esc(X.title) + '</span><span class="n">' + esc(X.count || '') + '</span>';
      d.onclick = () => { V.view = 'x:' + X.key; save(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } }; viewOnly(d, 'x:' + X.key, X.title); SEC.append(d); });
    SEC.append(row('Gene copies and drugs', D.genes.length + ' genes', 'Gene copy number in the tumor next to the drugs that target each gene', sel.includes(ID), v => setLabSel([ID], v), null, ID));
    /* gene ticks choose which genes the table shows (several at once); the name opens that gene's card */
    const shownG = () => sel.includes(ID) && V.view === 'genes';
    const showGenes = names => { setPicksG(names); V.view = 'genes'; save(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } };
    D.groups.forEach(G => { const gs = D.genes.filter(g => g.group === G.key), names = gs.map(g => g.gene);
      const k = shownG() ? names.filter(inG).length : 0;
      const S = section(SEC, 'dna:' + G.key, G.title.replace(/ \(.*/, ''), (k ? k + '/' : '') + gs.length + ' genes', false, 'grp', q);
      gs.forEach(g => { const open = () => { V.view = 'genes'; V.cur = g.gene; if (!inG(g.gene)) setPicksG(picksG().concat(g.gene)); save(); };
        S.append(row(g.gene + (g.mutation ? ' ●' : ''), fx(g.ratio), g.gene + ': ' + fx(g.ratio) + ' the genome average' + (g.mutation ? '\nMutation: ' + g.mutation.name : '') + '\nTick: show this gene in the table (tick several to see them together)\nClick the name: open its card in the DNA panel',
          shownG() && inG(g.gene),
          v => { const base = shownG() ? picksG() : []; showGenes(v ? base.concat(g.gene) : base.filter(x => x !== g.gene)); },
          () => { open(); if (!sel.includes(ID)) setLabSel([ID], true); else { redraw(); list(); } },
          {key: 'item:dna:' + g.gene, id: ID, label: 'DNA · ' + g.gene, pick: () => { setPicksG([g.gene]); V.view = 'genes'; V.cur = g.gene; save(); }})); });
      const ss = S.firstChild, add = b => ss.insertBefore(b, ss.lastChild), gkey = 'grp:dna:' + G.key;
      add(miniBtn('All', 'Tick every gene in this group', () => showGenes((shownG() ? picksG() : []).concat(names))));
      add(miniBtn('None', 'Untick every gene in this group', () => showGenes(shownG() ? picksG().filter(x => !names.includes(x)) : [])));
      add(groupOnlyBtn('DNA panel', gkey, [ID], soloLab && soloLab.key === gkey, false, () => {
        if (!(soloLab && soloLab.key === gkey)) { const mine = shownG() ? names.filter(inG) : []; setPicksG(mine.length ? mine : names); V.view = 'genes'; save(); }
        onlyLab(gkey, [ID], 'DNA · ' + G.title.replace(/ \(.*/, '')); }));
      ss.lastChild.previousSibling.title = soloLab && soloLab.key === gkey ? 'Turn off "only" and bring back the earlier selection' : 'Show only the DNA panel, with just the genes of this group (or the ones ticked in it)';
    });
  };

  const saved = store.get('selected', []);
  if (saved.includes(ID) && !sel.includes(ID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
