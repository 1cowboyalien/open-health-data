// Phone fit: on narrow screens (760 px and under) the records page is scaled down so the data gets the room, not the controls.
// Only phones change; on a computer nothing here applies. Built into the page by make_lab_view.py, after navfold.js.
// - narrower page and panel margins, so every chart is wider;
// - in panel title bars, "💬 Ask questions" becomes "💬", and the move (⤒ ↑ ↓ ⤓) and height (− +) buttons hide behind one "⋯";
// - smaller buttons, selects and tables;
// - long notes and colour keys under a chart fold to two lines; tap them (or "more") to open, tap again to fold;
// - on upright phones a panel's chart grows to fill its screen (no blank space under a short chart);
// - long tables show their first rows (about 260 px) with "show all N rows";
// - rows of lesion chips scroll sideways in one line instead of wrapping into many.
// - upright phones show one panel per screen (html.phpager): main scrolls and snaps panel by panel instead of the page, so the
//   browser's address bar stays put; the Library is a full-screen sheet; "Ask questions" opens its chat as a sheet under the panel;
//   a text box only gets the keyboard when it is tapped; the first visit leads with the 3D panels (see each part below).
// Panels redraw themselves often, so a MutationObserver re-applies the title-bar and fold changes after each redraw.
(function () {
  const narrow = window.matchMedia('(max-width:760px)');
  const css = document.createElement('style');
  css.textContent = `@media (max-width:760px){
main{padding:6px!important}
.navpin{margin-left:-6px!important;margin-right:-6px!important;margin-top:-6px!important}
#txStatus{display:none!important}
.cmp,#txCard,#kfCard,#single,#mrd,section.det{padding-left:6px!important;padding-right:6px!important}
.cmp button,.cmp select,#txCard button,#txCard select,#single button,#single select,#mrd button,#mrd select{font-size:12px!important;padding:2px 9px!important;line-height:21px!important;min-height:0!important}
.cmp input[type=text],.cmp input[type=date],#txCard input[type=text]{font-size:12px!important}
.cmp table,#single table,#mrd table{font-size:10.5px!important}.cmp td,.cmp th,#single td,#single th,#mrd td,#mrd th{padding:2px 4px!important}
.cmph .u,.txh>.sub,.cmph>.sub{font-size:10.5px!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;display:block}
.askPanelBtn.phIcon{font-size:13px!important;padding:0 6px!important}
.phMoreBtn{font-size:12px!important;padding:0 8px!important}
:is(.ctl,.pbar,.kfbar)>button:is([aria-label=Shorter],[aria-label=Taller]),:is(.ctl,.pbar,.kfbar)>.pmove,:is(.ctl,.pbar,.kfbar)>button.pmv{display:none!important}
.phOpen :is(.ctl,.pbar,.kfbar)>button:is([aria-label=Shorter],[aria-label=Taller]),.phOpen :is(.ctl,.pbar,.kfbar)>.pmove,.phOpen :is(.ctl,.pbar,.kfbar)>button.pmv{display:inline-flex!important}
.pall{flex-wrap:wrap}.pall button{white-space:nowrap!important;padding:1px 7px!important;font-size:11.5px!important}
.wnav{flex-wrap:wrap!important;row-gap:4px}.wnav #wp{flex:1 1 90px;min-width:90px;width:auto!important}
#kfCard .kfright,#kfCard .kfbar{flex-wrap:wrap!important;max-width:100%}
#kfCard .mhead button{min-height:32px!important;min-width:34px!important;font-size:13px!important}#kfCard .mnav{gap:6px}#kfCard.unpinned{margin-top:6px}
.lc-row{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}.lc-row::-webkit-scrollbar{display:none}.lc-row>*{flex:none}
.phFold{display:-webkit-box!important;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;position:relative;cursor:pointer}
.phFold.legend,.phFold.txlegend{display:block!important;max-height:2.9em}
.phFoldTag{display:inline-block;font-size:10.5px;color:var(--accent);margin:1px 0 4px;cursor:pointer;user-select:none}
/* one panel per screen: the page itself never scrolls (so the browser's address bar stays put); main scrolls and snaps panel by panel */
html.phpager,html.phpager body{height:100%;overflow:hidden;overscroll-behavior:none}
html.phpager .wrap{display:block;height:100vh;height:100dvh;min-height:0}
html.phpager main{height:100vh;height:100dvh;box-sizing:border-box;overflow-y:auto;overflow-x:hidden;scroll-snap-type:y mandatory;scroll-padding-top:var(--phpin,40px);overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
html.phpager .phpage{scroll-snap-align:start;scroll-snap-stop:always;min-height:calc(100vh - var(--phpin,40px) - 12px);min-height:calc(100dvh - var(--phpin,40px) - 12px);box-sizing:border-box;margin-top:0!important;margin-bottom:10px!important}
html.phpager .navpin:not(.folded){max-height:72vh;overflow-y:auto;overscroll-behavior:contain}
/* the Library is a full-screen sheet, opened from "☰ Library" on the folded top bar */
html.phpager body:not(.nolib) aside{display:block!important;position:fixed!important;inset:0;z-index:70;max-height:none!important;overflow-y:auto;background:var(--bg);padding:46px 12px calc(env(safe-area-inset-bottom) + 16px)}
.phLibClose{display:none}
html.phpager body:not(.nolib) .phLibClose{display:block;position:fixed;top:8px;right:10px;z-index:71;font-size:13px;padding:4px 12px}
/* "Ask questions" on a panel: the chat is a sheet under the panel, not a strip beside it */
body.askFocus{padding-right:0!important}
#askSide{top:auto!important;left:0;right:0;bottom:0;width:100%!important;height:54vh!important;height:54dvh!important;border-radius:14px 14px 0 0;box-shadow:0 -6px 18px rgba(0,0,0,.35)}
#askSide .head{padding:8px 12px!important}#askSide .head .t{font-size:13px!important}#askSide .head .s{display:none}
#askSide .chips{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;padding:8px 12px 0!important}#askSide .chips::-webkit-scrollbar{display:none}#askSide .chips button{flex:none;white-space:nowrap}
#askSide form{padding:8px 12px calc(env(safe-area-inset-bottom) + 8px)!important}#askSide textarea,#askTop input,aside input[type=search]{font-size:16px!important}
html.phpager body.askFocus main{height:46vh;height:46dvh;scroll-snap-type:none}html.phpager body.askFocus .phpage{min-height:0}
body.askFocus .askTarget{outline-offset:-2px!important}
/* a minimized panel is a thin bar, not a whole blank screen */
html.phpager .phpage:is(.pmin,.txmin,.kffold){min-height:0!important;scroll-snap-align:none;scroll-snap-stop:normal;margin-bottom:4px!important}
/* the screen sets a panel's height here, so the Shorter / Taller buttons are not offered */
html.phpager :is(.ctl,.pbar,.kfbar)>button:is([aria-label=Shorter],[aria-label=Taller]){display:none!important}
/* the 3D start screen button is on the folded top bar (navfold.js), not floating over the panels and sheets */
html.phpager #phOpen{display:none!important}
/* a finger has no hover: each Library row's "only" is always there */
.t .only{display:inline-block!important;opacity:.8;line-height:22px!important;padding:0 9px!important}
#kfCard .mnav{display:flex;max-width:100%;margin-left:0}#kfCard .mnavl{flex:1 1 0;min-width:0;max-width:none}
/* pathology viewer: the photo gets the full width, its text goes under it */
.pth-main{flex-direction:column!important}.pth-main .pth-side{flex:0 0 auto!important;max-height:200px}
.phFold1{-webkit-line-clamp:1!important}
/* the finest size (S): buttons keep a finger-sized height on the glass */
html.phzS :is(.cmp,#txCard,#single,#mrd) :is(button,select){font-size:13px!important;line-height:26px!important;padding:2px 11px!important}html.phzS .nfold button{font-size:15px;padding:5px 12px}
/* framed pages (tissue plan, deep read) take the screen, not a fixed height */
html.phpager .lc-frame,html.phpager .dr-frame{height:calc(100dvh - var(--phpin,40px) - 190px)!important;min-height:0!important}
/* Slice viewer: one row (the scan chooser and "⚙ More") above the picture; More opens the other rows */
.phNvBtn{display:none}
html.phpager .phNvBtn{display:inline-block}
html.phpager .nvwrap:not(.phNvOpen) .nvmain>.nvbar:first-child>:not(:first-child):not(.phNvBtn):not([data-r=status]){display:none!important}
html.phpager .nvwrap:not(.phNvOpen) .nvmain>.nvbar:not(:first-child),html.phpager .nvwrap:not(.phNvOpen) .nvmain>.nvdisp{display:none!important}
html.phpager .nvwrap .nvside{max-height:calc(100dvh - 760px)!important;min-height:120px}
.phTbl{overflow:auto;-webkit-overflow-scrolling:touch;max-width:100%}
.nfTagBtn{display:block;margin:6px auto 2px;font-size:11px!important;padding:2px 12px!important;color:var(--accent);background:none;border:1px solid var(--line);border-radius:10px}
}
@media (min-width:761px){.nfTagBtn,.phLibClose{display:none!important}}`;
  document.head.appendChild(css);

  const MOVE = /^[⤒⤓↑↓]$/;
  function header(h) {   // one panel title bar
    if (!narrow.matches || !h) return;
    const ask = h.querySelector(':scope > .askPanelBtn, .hlift > .askPanelBtn');
    if (ask && !ask.classList.contains('phIcon')) { ask.title = ask.title || ask.textContent.trim(); ask.textContent = '💬'; ask.classList.add('phIcon'); }
    const bars = [...h.querySelectorAll('.ctl, .pbar, .kfbar')];
    const bar = bars.find(x => x.querySelector('.pmove, [aria-label=Shorter]') || [...x.children].some(b => MOVE.test(b.textContent.trim()))) || bars[0];
    if (!bar || h.querySelector('.phMoreBtn')) return;
    let n = 0;
    [...bar.children].forEach(b => { if (b.tagName === 'BUTTON' && MOVE.test(b.textContent.trim())) { b.classList.add('pmv'); n++; } });
    if (!n && !bar.querySelector('[aria-label=Shorter],[aria-label=Taller],.pmove')) return;
    const more = document.createElement('button'); more.type = 'button'; more.className = 'phMoreBtn'; more.textContent = '⋯';
    more.title = 'Move this panel up or down, or make it shorter or taller';
    more.onclick = e => { e.stopPropagation(); h.classList.toggle('phOpen'); more.textContent = h.classList.contains('phOpen') ? '✕⋯' : '⋯'; };
    bar.insertBefore(more, bar.firstChild);
  }
  let nvOpen = false;
  const WARN = '.neo-warn, .drg-warn, .cnote.warn, .dna-flag, .cst-card';
  const FOLD_MIN = 64;   // px: notes and keys taller than about three lines fold
  function fold(el) {
    if (!narrow.matches || el.dataset.phf || !el.offsetParent) return;
    if (el.querySelector('input,select,textarea,canvas,table') || el.closest('.cmph,.txh,.phFoldOK,td,th,table')) return;   // never a table cell
    const one = el.matches(WARN);   // a caution box stays in sight as its first line; a tap opens it
    if (el.offsetHeight < (one ? 30 : FOLD_MIN)) return;
    el.dataset.phf = '1'; el.classList.add('phFold'); if (one) el.classList.add('phFold1');
    const tag = document.createElement('span'); tag.className = 'phFoldTag';
    const isKey = el.classList.contains('legend') || /legend|key/i.test(el.className) || el.querySelector('i,svg,.sw');
    const set = open => { el.classList.toggle('phFold', !open); tag.textContent = open ? '▴ less' : (isKey ? '▾ show the key' : '▾ more'); };
    set(false);
    const flip = e => { if (e.target.closest('a,button')) return; set(el.classList.contains('phFold')); };
    el.addEventListener('click', flip); tag.addEventListener('click', flip);
    el.after(tag);
  }
  const TABLE_MAX = 260;   // px: a longer table shows its first rows; "show all" opens it
  // A table gets a box of its own that scrolls both ways inside itself: a table wider than the screen can be swiped sideways,
  // and a long one takes the rest of its screen (never under TABLE_MAX) and scrolls there, with "show all N rows" to open it fully.
  function tableFold(t) {
    if (!narrow.matches || t.dataset.phf || !t.offsetParent || t.closest('.cmph,.txh,table table')) return;
    const par = t.parentElement; if (!par) return;
    const wide = t.offsetWidth > par.clientWidth + 4, tall = t.offsetHeight > TABLE_MAX + 60;
    if (!wide && !tall) return;
    t.dataset.phf = '1';
    let box = par;
    if (par.children.length > 1 || !/auto|scroll/.test(getComputedStyle(par).overflowX)) { box = document.createElement('div'); box.className = 'phTbl'; t.before(box); box.appendChild(t); }
    else box.classList.add('phTbl');
    if (!tall) return;
    const rows = t.tBodies[0] ? t.tBodies[0].rows.length : t.rows.length;
    const tag = document.createElement('span'); tag.className = 'phFoldTag';
    const room = () => { if (!pager()) return TABLE_MAX; const pg = box.closest('.phpage'); if (!pg) return TABLE_MAX;
      const P = main.clientHeight - pinH() - 12; return Math.max(TABLE_MAX, Math.round(P - (box.getBoundingClientRect().top - pg.getBoundingClientRect().top) - 44)); };
    box._phRoom = () => { if (box.dataset.phopen !== '1') { const h = room() + 'px'; if (box.style.maxHeight !== h) box.style.maxHeight = h; } };   // pages() calls this again as the panel settles
    const set = open => { box.style.maxHeight = open ? '' : room() + 'px'; box.dataset.phopen = open ? '1' : ''; tag.textContent = open ? '▴ fewer rows' : '▾ show all ' + rows + ' rows'; };
    set(false); tag.onclick = () => set(box.dataset.phopen !== '1'); box.after(tag);
  }
  function apply(root) {
    if (!narrow.matches) return;
    (root || document).querySelectorAll('.cmph, .txh, #kfCard > .mhead, #single > .dethead, #mrd > .dethead').forEach(header);
    (root || document).querySelectorAll('.cmp .sub, #txCard .sub, #txLegend, .cmp .legend, #single .sub, #mrd .sub, ' + WARN).forEach(fold);
    (root || document).querySelectorAll('.cmp table, #single table, #mrd table').forEach(tableFold);
    (root || document).querySelectorAll('.nvwrap').forEach(w => {   // Slice viewer: "⚙ More" (kept open or closed across its redraws)
      const bar = w.querySelector('.nvmain > .nvbar'); if (!bar || !bar.firstElementChild) return;
      w.classList.toggle('phNvOpen', nvOpen);
      if (bar.querySelector('.phNvBtn')) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'phNvBtn';
      const lab = () => { b.textContent = nvOpen ? '▴ Fewer controls' : '⚙ More'; }; lab();
      b.onclick = () => { nvOpen = !nvOpen; w.classList.toggle('phNvOpen', nvOpen); lab(); later(); };
      bar.firstElementChild.after(b); });
    pages();
  }

  // ---- One panel per screen ----
  // html.phpager is on for upright phones (not the sideways scaled layout). main becomes the scroller, each panel is at
  // least one screen tall and scrolling snaps to panel tops; a panel taller than the screen scrolls through as usual.
  const root = document.documentElement, main = document.querySelector('main'), pin = document.querySelector('.navpin');
  const pager = () => narrow.matches && !root.classList.contains('fitwide') && !!main;
  // panels that lay HTML over their chart once, or copy a picture into a canvas: growing the box afterwards would leave them out of step
  const NOGROW = new Set(['proc:timeline', 'photo:strip', 'photos:time', 'story:strip']);
  function pages() {
    const on = pager();
    if (root.classList.contains('phpager') !== on) root.classList.toggle('phpager', on);
    if (!on) return;
    document.querySelectorAll('#cmpList > *, #single, #mrd, #txCard, #kfCard').forEach(e => {
      const want = !e.closest('.navpin');
      if (e.classList.contains('phpage') !== want) e.classList.toggle('phpage', want);
    });
    if (pin && pin.classList.contains('folded')) { const h = pin.offsetHeight + 'px'; if (root.style.getPropertyValue('--phpin') !== h) root.style.setProperty('--phpin', h); }
    // A panel built around one 3D picture (.stage: Cell sim, the radiation playback) gets exactly one screen: the picture
    // takes the height its buttons leave (at least 240 px). Redone when the screen or the rest of the panel changes height; the canvases
    // re-measure themselves every frame.
    const P = main.clientHeight - (parseFloat(root.style.getPropertyValue('--phpin')) || 40) - 12;
    document.querySelectorAll('.phTbl').forEach(b => { if (b._phRoom && b.offsetParent) b._phRoom(); });
    document.querySelectorAll('.phpage').forEach(pg => {
      /* Every other panel: its chart grows to use the screen, so a short chart does not leave the rest of the screen blank
         (Dan, 2026-12-07). The chart = the tallest box in the panel that holds a canvas and has its height set by the panel
         (or the 3D timelapse box); never smaller than the height the panel gave it. The Slice viewer sizes itself. */
      let stg = pg.querySelector('.stage'); const last = pg.lastElementChild, isStage = !!stg;
      // Keyframes: the Concern graph takes the spare height (its 1 to 10 scale gains from it; the two mark rows do not)
      if (pg.id === 'kfCard') { stg = pg.querySelector('.mstrack'); if (stg && stg.offsetParent && !stg.dataset.phbase) stg.dataset.phbase = String(stg.offsetHeight); }
      else if (!stg && !pg.querySelector('.nvwrap') && !NOGROW.has(pg.dataset.id)) {
        stg = [...pg.querySelectorAll('canvas')].map(c => c.parentElement).concat([...pg.querySelectorAll('.phx.inpanel')])
          .filter(b => b && b.style.height && b.offsetParent && !b.closest('.phx .ph3d, .phx .bars')).sort((x, y) => y.offsetHeight - x.offsetHeight)[0] || null;
        if (stg && !stg.dataset.phbase) stg.dataset.phbase = String(parseFloat(stg.style.height) || stg.offsetHeight); }
      if (!stg || !last || !stg.offsetParent || document.body.classList.contains('askFocus')) return;
      const cs = getComputedStyle(pg);
      const natural = last.getBoundingClientRect().bottom - pg.getBoundingClientRect().top + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
      const key = P + ':' + Math.round(natural - stg.offsetHeight);   // screen height + the height of everything but the picture
      if (stg.dataset.phfit === key && Math.abs(stg.offsetHeight - (+stg.dataset.phh || stg.offsetHeight)) <= 4) return;   // unless a redraw put the old height back on the same box
      stg.dataset.phfit = key;
      const h = Math.max(isStage ? 240 : Math.min(+stg.dataset.phbase, 260), Math.round(stg.offsetHeight + P - natural));   // the chart takes what its buttons leave of the screen, shrinking too
      stg.dataset.phh = String(h);
      if (Math.abs(h - stg.offsetHeight) > 4) stg.style.height = h + 'px';
    });
  }
  // While panels are rebuilt (keepScroll in make_lab_view.py calls phHold) snapping is off, and 350 ms after the last
  // rebuild the panel that was on screen is put back where it was (and kept there for 2.5 s while panels finish loading);
  // otherwise the browser's snapping follows whichever panel happened to stay in the page. A touch or wheel cancels it.
  let hold = null, holdT = 0, settling = null;
  const pinH = () => parseFloat(root.style.getPropertyValue('--phpin')) || 40, keyOf = e => e.dataset.id || e.id;
  const shown = () => [...document.querySelectorAll('.phpage')].filter(e => e.offsetParent);
  // put the held panel back at its place; panels still loading can shift the page, so this repeats for 2.5 s
  function settle(h, until) {
    if (h.key === undefined || hold || settling !== h || userBusy()) return;   // the person scrolled, or a newer rebuild took over
    const pgs = shown(), pg = h.key != null ? pgs.find(e => keyOf(e) === h.key) : h.y === 0 ? pgs[0] : null;
    if (pg) { const d = pg.getBoundingClientRect().top - (main.getBoundingClientRect().top + pinH()) - h.off; if (Math.abs(d) > 1) main.scrollTop += d; }
    else if (h.key === null) main.scrollTop = h.y;
    if (Date.now() < until) setTimeout(() => settle(h, until), 250);
  }
  window.phHold = () => {
    if (!pager() || userBusy()) return;   // never while a finger is (or just was) moving the page
    if (!hold) {
      const top = main.getBoundingClientRect().top + pinH(), pg = shown().find(e => e.getBoundingClientRect().bottom > top + 1);
      hold = {key: pg ? keyOf(pg) : null, off: pg ? pg.getBoundingClientRect().top - top : 0, y: main.scrollTop};
      main.style.scrollSnapType = 'none';
    }
    clearTimeout(holdT); holdT = setTimeout(() => {
      const h = hold; hold = null; settling = h;
      settle(h, Date.now() + 2500);
      main.style.scrollSnapType = '';
    }, 350);
  };
  let lastUser = 0;
  const userBusy = () => Date.now() - lastUser < 2000;
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'wheel']) main && main.addEventListener(ev, () => { lastUser = Date.now(); if (hold) hold.key = undefined; if (settling) settling.key = undefined; }, {passive: true});
  // Code written for a scrolling page (window.scrollY, scrollBy, scroll events, document.scrollingElement) keeps working:
  // while the pager is on, those read and move main instead.
  (function shim() {
    if (!main) return;
    try {
      for (const k of ['scrollY', 'pageYOffset']) {
        const d = Object.getOwnPropertyDescriptor(window, k);
        if (d && d.configurable && d.get) Object.defineProperty(window, k, {configurable: true, get: () => pager() ? main.scrollTop : d.get.call(window)});
      }
      for (const k of ['scrollBy', 'scrollTo']) {
        const f = window[k];
        window[k] = function () { if (settling) settling.key = undefined; return pager() ? main[k].apply(main, arguments) : f.apply(window, arguments); };   // a scroll the page asks for is not undone by settle()
      }
      const se = Object.getOwnPropertyDescriptor(Document.prototype, 'scrollingElement');
      if (se && se.get) Object.defineProperty(document, 'scrollingElement', {configurable: true, get: () => pager() ? main : se.get.call(document)});
    } catch (e) {}
    main.addEventListener('scroll', () => { if (pager()) document.dispatchEvent(new Event('scroll', {bubbles: true})); }, {passive: true});
  })();
  // The keyboard only comes up when a text box is tapped: a box that code focuses on its own is let go again, and a touch
  // anywhere else puts the keyboard away.
  let tapped = null, tapAt = 0;
  const TEXT = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=file]),textarea';
  document.addEventListener('pointerdown', e => { tapped = e.target; tapAt = Date.now(); }, true);
  document.addEventListener('focusin', e => {
    if (!narrow.matches || !e.target.matches || !e.target.matches(TEXT)) return;
    const own = tapped && Date.now() - tapAt < 1500 && (tapped === e.target || (tapped.closest && tapped.closest('label') && tapped.closest('label').contains(e.target)));
    if (!own) e.target.blur();
  }, true);
  document.addEventListener('touchstart', e => {
    const a = document.activeElement;
    if (narrow.matches && a && a.matches && a.matches(TEXT) && e.target !== a) a.blur();
  }, {passive: true, capture: true});
  // Library sheet: a close button
  const aside = document.querySelector('aside');
  if (aside) {
    const x = document.createElement('button'); x.type = 'button'; x.className = 'phLibClose'; x.textContent = '✕ Close';
    x.onclick = () => { const b = document.getElementById('libBtn'); if (b) b.click(); };
    aside.prepend(x);
  }
  // First visit on a phone: after the brain MRI start screen come the other 3D panels, Cell sim then the radiation playback
  // (when this copy has them), then everything else in its usual order. Done once; moving panels afterwards is kept.
  function lead() {
    try {
      if (!narrow.matches || localStorage.getItem('phone.lead')) return;
      localStorage.setItem('phone.lead', '1');
      const ids = [];
      if (typeof CELL_DATA !== 'undefined' && CELL_DATA.stages) ids.push('cell:sim');
      if (typeof RT_DATA !== 'undefined' && RT_DATA.plans && RT_DATA.plans.length) ids.push('rt:beam3d');
      // the start screen is the 3D timelapse already: its panel is not shown a second time (it stays in the Library)
      const dup = new URLSearchParams(location.search).get('phone') !== '0' && !location.hash ? ['img:brain:3d'] : [];
      if (!ids.length && !sel.some(x => dup.includes(x))) return;
      sel = ids.concat(sel.filter(x => !ids.includes(x) && !dup.includes(x))); store.set('selected', sel);
      txPos = Math.max(txPos, ids.length); store.set('txpos', txPos);
      if (kfPos != null && kfPos < ids.length) { kfPos = ids.length; store.set('kfpos', kfPos); }
      if (mode !== 'compare') setMode('compare'); else { updateBar(); list(); render(); }
    } catch (e) {}
  }
  let queued = false;
  let again = 0;   // once more after notefold.js (60 ms) has hidden a redrawn panel's notes, so the chart takes the room they leave
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; apply(); clearTimeout(again); again = setTimeout(pages, 200); }, 30); };   // a timer, not requestAnimationFrame: that never fires in a hidden tab
  new MutationObserver(later).observe(document.body, {childList: true, subtree: true});
  narrow.addEventListener('change', later);
  new MutationObserver(later).observe(root, {attributes: true, attributeFilter: ['class']});
  window.addEventListener('load', later); pages(); lead(); if (pager()) { main.scrollTop = 0; window.phHold(); } later();
  window.addEventListener('resize', later);
})();
