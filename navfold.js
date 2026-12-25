// Fold-away top bar. On phones the pinned bar (mode buttons, time window, and any panel pinned to it)
// can fill the whole screen. Folded, it is one thin line: the time window and a "Controls" button.
// Starts folded on narrow screens; on a computer it starts open and "▴" in the first row folds it.
// The choice is kept per screen kind in localStorage "navfold.phone" / "navfold.wide" (not a labs.* key,
// so it is not part of the saved Start view).
(function () {
  const pin = document.querySelector('.navpin');
  if (!pin) return;
  const css = document.createElement('style');
  css.textContent =
    '.nfold{display:none;align-items:center;gap:8px;font-size:12px;min-height:28px}' +
    '.navpin.folded>.nfold{display:flex}.navpin.folded>:not(.nfold){display:none!important}' +
    '.navpin.folded{padding-top:4px;padding-bottom:4px}' +
    '.nfold .nfw{color:var(--ink2);font-weight:500;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.nfold .nff{color:var(--accent);font-size:11px;margin-left:4px;font-weight:400}' +
    '.nfold button{font-size:13px;padding:3px 10px}' +
    '#navFoldBtn{font-size:12px;padding:2px 7px}' +
    '@media (max-width:760px){#navFoldBtn{font-size:13px;padding:3px 10px}}';
  document.head.appendChild(css);

  const strip = document.createElement('div');
  strip.className = 'nfold';
  strip.innerHTML = '<span class="nfw" id="nfWin"></span><button id="nfHead" title="Back to the 3D brain MRI start screen" style="display:none">🧠</button><button id="nfSite" title="Show the full computer layout, scaled to this screen" style="display:none">🖥</button><button id="nfLib" title="Show or hide the Library (left bar)">☰ Library</button><button id="nfOpen" title="Show the buttons and the time window">Controls ▾</button>';
  pin.insertBefore(strip, pin.firstChild);
  // Phones: a way to the full computer layout and back, and how fine the phone layout is drawn (window.phoneSite, the viewport script).
  // 🖥 on the folded bar and a row in the opened Controls ("Size: S M L · 🖥 Full site"); in the full layout a "📱 Phone layout" button stays on screen.
  (function () {
    const PS = window.phoneSite; if (!PS || !PS.state().phone || !PS.state().forced) return;   // only in the phone layout, which now opens only with ?fit=phone
    const c = document.createElement('style');
    c.textContent = '.phSiteRow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:6px 0 2px}.phSiteRow button{font-size:12px;padding:2px 9px}.phSiteRow button.on{border-color:var(--accent);color:#fff}' +
      '.navpin.folded>.phSiteRow{display:none!important}html.fitwide .phSiteRow .phz{display:none}' +
      '#phBackBtn{display:none;position:fixed;left:16px;bottom:calc(env(safe-area-inset-bottom) + 16px);z-index:950;font-size:34px;padding:12px 26px;border-radius:40px;background:var(--bg);color:var(--ink);border:3px solid var(--accent);box-shadow:0 4px 18px rgba(0,0,0,.4)}html.fitwide.phFull #phBackBtn{display:block}';
    document.head.appendChild(c);
    const row = document.createElement('div'); row.className = 'phSiteRow';
    row.innerHTML = '<span class="phz">Size</span><button class="phz" data-z="s" title="Smallest: the most fits on the screen">S</button><button class="phz" data-z="m" title="Medium">M</button><button class="phz" data-z="l" title="Large: the phone\'s own text size">L</button><button id="phFullBtn" title="Show the full computer layout, scaled to this screen">🖥 Full site</button>';
    pin.appendChild(row);
    const back = document.createElement('button'); back.id = 'phBackBtn'; back.textContent = '📱 Phone layout'; back.title = 'Back to the phone layout'; document.body.appendChild(back);
    const paint = () => { const s = PS.state(); row.querySelectorAll('[data-z]').forEach(b => b.classList.toggle('on', b.dataset.z === s.zoom));
      document.documentElement.classList.toggle('phFull', s.full); document.getElementById('phFullBtn').textContent = s.full ? '📱 Phone layout' : '🖥 Full site'; };
    row.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { PS.zoom(b.dataset.z); paint(); });
    const flip = () => { PS.full(!PS.state().full); paint(); };
    document.getElementById('phFullBtn').onclick = flip; back.onclick = flip;
    const site = document.getElementById('nfSite'); site.style.display = ''; site.onclick = flip;
    // the start screen's "🧠 3D" button lives here on phones (phone_view.js makes #phOpen; phone_fit.js hides the floating one)
    const head = document.getElementById('nfHead'); head.onclick = () => { const b = document.getElementById('phOpen'); if (b) b.click(); };
    const seen = () => { head.style.display = document.getElementById('phOpen') && !document.documentElement.classList.contains('fitwide') ? '' : 'none'; };
    new MutationObserver(seen).observe(document.body, {childList: true}); new MutationObserver(seen).observe(document.documentElement, {attributes: true, attributeFilter: ['class']}); seen();
    paint();
  })();

  const row = pin.querySelector('.nrow');
  const foldBtn = document.createElement('button');
  foldBtn.id = 'navFoldBtn';
  foldBtn.textContent = '▴ Fold';
  foldBtn.title = 'Fold this bar to one line, to give the charts more room';
  if (row) row.appendChild(foldBtn);

  // Phones (upright = narrow, sideways = html.fitwide from the viewport script) start folded, and the bar folds
  // itself again once you scroll on into the charts (auto-hide), so a panel gets the whole screen.
  const narrow = window.matchMedia('(max-width:760px)');
  const side = () => document.documentElement.classList.contains('fitwide');
  const phone = () => narrow.matches || side();
  const key = () => 'navfold.' + (side() ? 'side' : narrow.matches ? 'phone' : 'wide');
  const want = () => { const v = localStorage.getItem(key()); return v === null ? phone() : v === '1'; };
  document.getElementById('nfLib').style.display = 'none';

  const fmt = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((s || '').trim());
    if (!m) return (s || '').trim();
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };
  function summary() {
    const a = document.getElementById('wal'), b = document.getElementById('wbl');
    const solo = document.getElementById('soloBar');
    const filt = solo && solo.textContent.trim() ? '<span class="nff">· filtered</span>' : '';
    document.getElementById('nfWin').innerHTML = (a && b ? fmt(a.textContent) + ' – ' + fmt(b.textContent) : 'Time window') + filt;
  }
  function set(folded, remember) {
    pin.classList.toggle('folded', folded);
    if (remember) localStorage.setItem(key(), folded ? '1' : '0');
    summary();
    window.dispatchEvent(new Event('resize'));  // charts below re-measure the space they have
  }
  let openY = null;
  document.getElementById('nfOpen').onclick = () => { set(false, !phone()); openY = window.scrollY; };
  document.getElementById('nfLib').onclick = () => { const b = document.getElementById('libBtn'); if (b) b.click(); libLabel(); };
  function libLabel() {
    const l = document.getElementById('nfLib');
    l.style.display = phone() ? '' : 'none';
    l.textContent = document.body.classList.contains('nolib') ? '☰ Library' : '◧ Hide Library';
  }
  foldBtn.onclick = () => set(true, true);
  narrow.addEventListener('change', () => { set(want(), false); libLabel(); });
  new MutationObserver(() => { set(want(), false); libLabel(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  libLabel(); new MutationObserver(libLabel).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // the sheet's own Close button also changes it
  // auto-hide: opened on a phone, it folds again (without changing the saved choice) after you scroll 150 px
  window.addEventListener('scroll', () => {
    if (!phone() || pin.classList.contains('folded') || openY === null) return;
    if (Math.abs(window.scrollY - openY) > 150) { openY = null; set(true, false); }
  }, { passive: true });

  const mo = new MutationObserver(() => { if (pin.classList.contains('folded')) summary(); });
  ['wal', 'wbl', 'soloBar'].forEach(id => { const el = document.getElementById(id); if (el) mo.observe(el, { childList: true, characterData: true, subtree: true }); });
  set(want(), false);

  // Keyframes / Concern pinned to the top bar: once you scroll down into the charts it folds to its title line
  // (like its own ▾ button, but without changing the saved setting) and opens again back at the top of the page.
  // Clicking the title line while it is folded this way opens it; it folds again once you scroll on by 150 px.
  const kf = document.getElementById('kfCard');
  if (!kf) return;
  const css2 = document.createElement('style');
  css2.textContent =
    '.navpin .mcard.kfauto .mtrack,.navpin .mcard.kfauto .mstrack,.navpin .mcard.kfauto #msRow{display:none}' +
    '.navpin .mcard.kfauto .mhead{cursor:pointer}' +
    '.navpin .mcard.kfauto .mhead b::after{content:" ▸ scrolled: click to open";font-weight:400;font-size:11px;color:var(--muted)}';
  document.head.appendChild(css2);
  let keepOpen = false, openedAt = 0, auto = false;
  const pinned = () => !!kf.closest('.navpin');
  function apply(on) {
    if (on === auto) return;
    auto = on;
    kf.classList.toggle('kfauto', on);
    if (!on && !kf.classList.contains('kffold')) {
      if (typeof kfDraw === 'function') kfDraw(); else window.dispatchEvent(new Event('resize'));
    }
  }
  function onScroll() {
    const y = window.scrollY;
    if (y < 10 || (keepOpen && openedAt !== null && Math.abs(y - openedAt) > 150)) keepOpen = false;
    if (!pinned()) return apply(false);
    if (y > 120 && !keepOpen) apply(true);
    else if (y < 10 || keepOpen) apply(false);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  // Sideways phone: the pinned Keyframes panel shows only its title line (and the time scroll bar), so opening
  // Controls doesn't cover the screen; tap the title to show the tracks, tap again to hide them.
  css2.textContent +=
    'html.fitwide .navpin .mcard.kfside .mtrack,html.fitwide .navpin .mcard.kfside .mstrack,html.fitwide .navpin .mcard.kfside #msRow{display:none}' +
    'html.fitwide .navpin .mcard.kfside .mhead,html.fitwide .navpin .mcard.kfopen .mhead{cursor:pointer}' +
    'html.fitwide .navpin .mcard.kfside:not(.kfauto) .mhead b::after{content:" ▸ tap to show the tracks";font-weight:400;font-size:11px;color:var(--muted)}' +
    'html.fitwide .navpin:not(.folded){max-height:58vh;overflow-y:auto;overscroll-behavior:contain}';
  let kfOpen = false;
  function sideKf() {
    const on = side() && pinned() && !kfOpen;
    if (on === kf.classList.contains('kfside')) return;
    kf.classList.toggle('kfside', on); kf.classList.toggle('kfopen', side() && kfOpen);
    if (!on) { if (typeof kfDraw === 'function') kfDraw(); else window.dispatchEvent(new Event('resize')); }
  }
  new MutationObserver(sideKf).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  kf.querySelector('.mhead').addEventListener('click', e => {
    if (!side() || e.target.closest('button,input,select,a')) return;
    kfOpen = auto ? true : !kfOpen; sideKf();
  });
  sideKf();
  kf.querySelector('.mhead').addEventListener('click', e => {
    if (!auto || e.target.closest('button,input,select,a')) return;
    keepOpen = true; openedAt = null; apply(false);
    // the redraw nudges the page for a moment: measure from where it settles
    setTimeout(() => { openedAt = window.scrollY; }, 500);
  });
  onScroll();
})();
