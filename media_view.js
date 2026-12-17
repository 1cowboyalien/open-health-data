/* Media (its own Library section): videos and sound made for the family, played inside the viewer.
   Built in only if local/media/media.json exists (MEDIA_DATA, made outside this repo):
     {section?, note?, items: [{id, group, title, version?, newest?, made, seconds, detail?, about?,
       small?: "<name>.mp4" (a smaller copy for slow links), full: "<name>.mp4", small_mb?, full_mb?, poster?: "<name>.jpg"}]}
   The server answers /media/web/<name> (with byte ranges, so the player can seek) and /media/poster/<name> from local/media/ only.
   Not a time panel: it does not use the time axis. The player element is kept between redraws so a
   viewer redraw (window change, another panel opened) does not stop what is playing. */
(() => {
  const SID = 'media:all', mine = id => id === SID, NAME = MEDIA_DATA.section || 'Media';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const fd = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? (+m[2]) + '/' + (+m[3]) + '/' + m[1] : (s || ''); };
  const len = s => s ? Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0') : '';
  const D = {items: MEDIA_DATA.items || [], note: MEDIA_DATA.note || '', err: null};
  const V = Object.assign({pick: null, at: {}, q: 'small'}, store.get('media.view', {}));
  const save = () => store.set('media.view', V);
  let ROOT = null, PLAYER = null, SHOWN = null;

  if (!document.getElementById('mdCss')) { const st = document.createElement('style'); st.id = 'mdCss';
    st.textContent = '.md-wrap{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}.md-main{flex:1 1 520px;min-width:0;max-width:1100px}' +
      '.md-stage{background:#000;border-radius:8px;overflow:hidden;aspect-ratio:16/9;display:flex;align-items:center;justify-content:center}.md-stage video{width:100%;height:100%;display:block;background:#000}' +
      '.md-stage audio{width:92%}.md-h{font-size:14px;font-weight:600;margin:8px 0 2px;color:var(--ink)}.md-sub{font-size:11.5px;color:var(--muted)}' +
      '.md-about{font-size:12.5px;line-height:1.45;color:var(--ink2);margin-top:6px;max-width:80ch}.md-bar{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:6px;font-size:11.5px}' +
      '.md-b{font-size:11px;padding:1px 8px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}.md-b.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}' +
      '.md-list{flex:0 1 260px;min-width:220px;display:flex;flex-direction:column;gap:6px}.md-grp{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin-top:2px}' +
      '.md-card{display:flex;gap:8px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:5px;background:var(--card);cursor:pointer;text-align:left;font:inherit;color:inherit;width:100%}' +
      '.md-card.on{border-color:var(--ink);box-shadow:0 0 0 1px var(--ink)}.md-card img,.md-card .md-ph{width:96px;height:54px;object-fit:cover;border-radius:5px;background:#000;flex:none}' +
      '.md-card b{font-size:12.5px;display:block;color:var(--ink)}.md-new{font-size:10px;border-radius:8px;padding:0 6px;background:var(--ink);color:var(--bg);margin-left:5px;vertical-align:1px}' +
      '.md-note{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.4}';
    document.head.append(st); }

  const item = id => (D.items || []).find(x => x.id === id);
  const current = () => item(V.pick) || (D.items || []).find(x => x.newest) || (D.items || [])[0];

  let _body = null; const BODY = () => (_body && _body.isConnected ? _body : null);

  /* the player for one item; made once per item and re-used */
  function player(it) {
    const q = it.small && it.full ? V.q : it.small ? 'small' : 'full', name = q === 'small' ? it.small : it.full;
    if (PLAYER && PLAYER._id === it.id && PLAYER._q === q) return PLAYER;
    if (PLAYER) { try { PLAYER.pause(); } catch (e) {} }
    const el = document.createElement(it.kind === 'audio' ? 'audio' : 'video');
    el._id = it.id; el._q = q; el.controls = true; el.preload = 'metadata'; el.playsInline = true;
    if (it.kind !== 'audio' && it.poster) el.poster = '/media/poster/' + encodeURIComponent(it.poster);
    el.src = '/media/web/' + encodeURIComponent(name);
    el.setAttribute('aria-label', it.title + (it.version ? ' ' + it.version : ''));
    const at = V.at[it.id];
    if (at > 5) el.addEventListener('loadedmetadata', () => { if (at < el.duration - 5) el.currentTime = at; }, {once: true});
    let last = 0;
    el.addEventListener('timeupdate', () => { const t = el.currentTime; if (Math.abs(t - last) < 5) return; last = t; V.at[it.id] = Math.round(t); save(); });
    el.addEventListener('ended', () => { delete V.at[it.id]; save(); });
    el.addEventListener('ratechange', () => { if (ROOT) ROOT.querySelectorAll('.md-rate').forEach(b => b.classList.toggle('on', +b.dataset.r === el.playbackRate)); });
    PLAYER = el; return el;
  }

  function build() {
    const root = document.createElement('div'); root.className = 'md-wrap';
    const it = current(); SHOWN = it ? it.id : null;
    const main = document.createElement('div'); main.className = 'md-main';
    if (it) {
      const stage = document.createElement('div'); stage.className = 'md-stage';
      stage.append(player(it));
      main.append(stage);
      const h = document.createElement('div'); h.className = 'md-h'; h.textContent = it.title + (it.version ? ', ' + it.version : '');
      const sub = document.createElement('div'); sub.className = 'md-sub';
      sub.textContent = [it.made ? 'Made ' + fd(it.made) : '', len(it.seconds), it.detail].filter(Boolean).join(' · ');
      main.append(h, sub);
      {
        const bar = document.createElement('div'); bar.className = 'md-bar';
        const mk = (label, tip, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'md-b'; b.textContent = label; b.title = tip; b.onclick = fn; return b; };
        bar.append(mk('From the start', 'Play from the beginning', () => { PLAYER.currentTime = 0; PLAYER.play(); }));
        if (it.kind !== 'audio') bar.append(mk('Full screen', 'Fill the screen (Esc to leave)', () => { const v = PLAYER; (v.requestFullscreen || v.webkitRequestFullscreen || v.webkitEnterFullscreen || (() => {})).call(v); }));
        bar.append(Object.assign(document.createElement('span'), {className: 'md-sub', textContent: ' Speed'}));
        [0.5, 1, 1.5, 2].forEach(r => { const b = mk(r + '×', 'Play at ' + r + '× speed', () => { PLAYER.playbackRate = r; }); b.classList.add('md-rate'); b.dataset.r = r; if (PLAYER.playbackRate === r) b.classList.add('on'); bar.append(b); });
        if (it.small && it.full) {   // two copies: a smaller one for slow links and the full-size one
          bar.append(Object.assign(document.createElement('span'), {className: 'md-sub', textContent: ' Picture'}));
          [['small', 'Smaller' + (it.small_mb ? ' · ' + it.small_mb + ' MB' : ''), 'A smaller copy that starts faster on a phone or a slow link'], ['full', 'Full size' + (it.full_mb ? ' · ' + it.full_mb + ' MB' : ''), 'The full-size video']].forEach(([k, l, tip]) => {
            const b = mk(l, tip, () => { if (V.q === k) return; const t = PLAYER.currentTime, on = !PLAYER.paused; V.q = k; V.at[it.id] = Math.round(t); save(); ROOT = null; draw(BODY());
              if (on) PLAYER.addEventListener('loadedmetadata', () => { const p = PLAYER.play(); if (p && p.catch) p.catch(() => {}); }, {once: true}); });
            if (V.q === k) b.classList.add('on'); bar.append(b); });
        }
        main.append(bar);
      }
      if (it.about) { const a = document.createElement('div'); a.className = 'md-about'; a.textContent = it.about; main.append(a); }
    }
    const lst = document.createElement('div'); lst.className = 'md-list';
    let grp = null;
    D.items.forEach(x => {
      if (x.group !== grp) { grp = x.group; const g = document.createElement('div'); g.className = 'md-grp'; g.textContent = grp || 'Other'; lst.append(g); }
      const c = document.createElement('button'); c.type = 'button'; c.className = 'md-card' + (it && x.id === it.id ? ' on' : '');
      c.innerHTML = (x.poster ? '<img alt="" loading="lazy" src="/media/poster/' + encodeURIComponent(x.poster) + '">' : '<span class="md-ph"></span>') +
        '<span><b>' + esc(x.title) + (x.version ? ', ' + esc(x.version) : '') + (x.newest ? '<span class="md-new">newest</span>' : '') + '</b>' +
        '<span class="md-sub">' + esc([fd(x.made), len(x.seconds)].filter(Boolean).join(' · ')) + '</span></span>';
      c.onclick = () => pick(x.id);
      lst.append(c); });
    root.append(main, lst);
    if (D.note) { const n = document.createElement('div'); n.className = 'md-note'; n.style.flexBasis = '100%'; n.textContent = D.note; root.append(n); }
    return root;
  }

  function pick(id) { V.pick = id; save(); ROOT = null; if (BODY()) draw(BODY()); list(); }

  function draw(body) {
    _body = body;
    if (!D.items.length) { body.innerHTML = '<div class="md-note">Nothing has been added yet.</div>'; return; }
    const cur = current();
    if (ROOT && SHOWN === (cur && cur.id) && ROOT.parentNode === body) return;      // already showing: leave the player alone
    const was = PLAYER && !PLAYER.paused && SHOWN === (cur && cur.id);
    if (!ROOT || SHOWN !== (cur && cur.id)) ROOT = build();
    body.innerHTML = ''; body.append(ROOT);
    if (was) { const p = PLAYER.play(); if (p && p.catch) p.catch(() => {}); }   // moving the player in the page pauses it
  }

  /* ---------- plug into the viewer's hooks ---------- */
  const o = {isId: MRD.isId, title: MRD.title, unit: MRD.unit, h0: MRD.h0, panel: MRD.panel, refresh: MRD.refresh, section: MRD.section};
  MRD.isId = id => mine(id) || o.isId(id);
  MRD.title = id => mine(id) ? NAME : o.title(id);
  MRD.unit = id => { if (!mine(id)) return o.unit(id); const n = D.items ? D.items.length : 0; return n + ' item' + (n === 1 ? '' : 's') + ' · videos and sound made for the family'; };
  MRD.h0 = id => mine(id) ? 640 : o.h0(id);
  MRD.panel = (id, body) => { if (!mine(id)) return o.panel(id, body); draw(body); };
  MRD.refresh = id => { if (!mine(id)) return o.refresh(id); if (BODY()) draw(BODY()); };
  MRD.section = (el, q) => {
    o.section(el, q);
    const words = 'media video videos sound music credits end credits film movie ' + (D.items || []).map(x => (x.title + ' ' + (x.group || '')).toLowerCase()).join(' ');
    if (q && !words.includes(q)) return;
    const n = D.items ? D.items.length : 0;
    const SEC = section(el, 'media', NAME, n + ' item' + (n === 1 ? '' : 's'), false, 'sec', q);
    if (typeof panelBtns === 'function') panelBtns(SEC, 'media panel', 'grp:media', [SID], NAME);
    const d = document.createElement('div'); d.className = 't';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = sel.includes(SID); cb.setAttribute('aria-label', 'Show Media');
    cb.onclick = e => { e.stopPropagation(); setLabSel([SID], cb.checked); };
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = NAME; nm.title = 'Videos and sound made for the family, played here';
    const cnt = document.createElement('span'); cnt.className = 'n'; cnt.textContent = D.items ? n + ' item' + (n === 1 ? '' : 's') : '…';
    const only = onlyBtn('Show only Media (deselect the others)', () => onlyLab('id:' + SID, [SID], NAME), soloLab && soloLab.key === 'id:' + SID);
    d.append(cb, nm, only, cnt); d.onclick = () => { cb.checked = !cb.checked; setLabSel([SID], cb.checked); }; SEC.append(d);
    (D.items || []).forEach(x => {   // sub-items: each video gets its own "only"
      const label = x.title + (x.version ? ', ' + x.version : '');
      const s = document.createElement('div'); s.className = 't'; s.style.paddingLeft = '22px';
      const sn = document.createElement('span'); sn.className = 'nm'; sn.textContent = label; sn.title = [fd(x.made), len(x.seconds)].filter(Boolean).join(' · ');
      const so = onlyBtn('Show only Media, at ' + label, () => { V.pick = x.id; save(); ROOT = null; onlyLab('item:media:' + x.id, [SID], 'Media · ' + label); if (BODY()) draw(BODY()); },
        soloLab && soloLab.key === 'item:media:' + x.id);
      const sl = document.createElement('span'); sl.className = 'n'; sl.textContent = len(x.seconds);
      s.append(sn, so, sl); s.onclick = () => { if (!sel.includes(SID)) { V.pick = x.id; save(); ROOT = null; setLabSel([SID], true); } else pick(x.id); }; SEC.append(s); });
  };
  const saved = store.get('selected', []);
  if (saved.includes(SID) && !sel.includes(SID)) sel = saved.filter(id => BYID[id] || MRD.isId(id));
  updateBar(); list(); render();
})();
