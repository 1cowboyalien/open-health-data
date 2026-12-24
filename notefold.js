// Notes fold: every panel that has explanation text or a colour key gets an "ⓘ Hide notes" button in its title bar,
// next to ▾ Minimize. Hiding takes away that panel's descriptions and keys, so the chart sits closer to the panels
// around it once the viewer knows what it shows; "ⓘ Show notes" brings them back. The top bar has the same for all
// panels at once. Built into the page by make_lab_view.py, after phone_fit.js; works on computers and phones.
// - What counts as a note: a .sub / .note / p block, or one whose class names a key, note, foot or intro (.legend, .dna-leg, .cst-note, .dna-foot, .dec-intro…) inside the panel (not its title bar), at least
//   NOTE_MIN characters long (keys of any length), with no inputs, charts, pictures or tables inside it;
//   never the slice viewer's live readouts (KEEP; add class nfKeep to keep any other block).
//   MORE lists explanation blocks that the rules above miss (found by a panel-by-panel check, 2026-12-07): the
//   "drag to turn" hints on the 3D pictures, the method caution on the swelling panel, the picture captions on the
//   radiation room view, and the lesson text beside the pathology photos. They hide whatever their length. Give a
//   new block class nfHide to add it without editing this file.
// - Remembered per browser in localStorage 'notefold' ({panel key: true = hidden}; 'all' = choice for panels not yet
//   set). Not part of the Start view, so a new visitor always sees the explanations first.
// Panels redraw themselves often, so a MutationObserver re-marks the notes after each redraw.
(function () {
  const KEY = 'notefold', NOTE_MIN = 60;
  let st = {}; try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const css = document.createElement('style');
  css.textContent = `.nfOff .nfNote,.nfOff .nfNote+.phFoldTag{display:none!important}
.nfBtn{white-space:nowrap}.nfOff .nfBtn,.nfAllOff #nfAll{color:var(--accent)}
@media (max-width:760px){.nfBtn .nfw{display:none}}`;
  document.head.appendChild(css);

  const HEADS = '.cmph, .txh, #single > .dethead, #mrd > .dethead, section.det > .dethead';
  const panelOf = h => h.closest('.cmp, .dosebox, #txCard, #single, #mrd, section.det') || h.parentElement;
  const keyOf = (p, h) => p.id && p.id !== 'cmp' ? p.id : ((h.querySelector('b, h2') || h).textContent.trim().replace(/💬.*$/, '').slice(0, 60) || 'panel');
  // Notes and colour keys start hidden everywhere until a choice is made: a panel is a picture or a chart
  // first, and the explanation and its sources are a click away. Each panel then ends with a
  // "ⓘ Show notes and key" button, so it is clear there is more to read. A browser that has already chosen,
  // for one panel or for all of them, keeps what it chose.
  const narrow = window.matchMedia('(max-width:760px)');
  const hidden = k => k in st ? !!st[k] : 'all' in st ? !!st.all : true;
  const KEYS = '.legend, .txlegend, [class*="-leg"]';   // colour keys: hidden whatever their length (e.g. .dna-leg, .cst-leg)
  const MORE = '.nfHide, .hint, .msw-warn, .rtb figcaption, .pth-lesson, .pth-look, .pth-li .tx, .pth-ex .tx, .rtbkey, .bdz .leg, .bdz .basis, .bdz .key, .dna-lead, .neo-how, .drg-how, .md-about, .md-note, .mklegend';
  const KEEP = '.nvread, .nvside, .nfKeep';   // live readouts (the slice viewer's pointer and scan line) are data, not notes
  const blocked = 'input,select,textarea,canvas,img,video,table';

  function notes(p) {
    const out = [];
    p.querySelectorAll('.sub, .note, p, ' + KEYS + ', ' + MORE + ', [class*="-note"], [class*="-foot"], [class*="-intro"]').forEach(el => {
      const more = el.matches(MORE);
      // a "what to look for" list sits in a box with its own heading: take the box, so no heading is left behind
      if (el.matches('.pth-look') && el.parentElement.children.length === 2 && el.previousElementSibling && el.previousElementSibling.tagName === 'B') el = el.parentElement;
      if (el.closest(HEADS) || el.closest('td, th, tr, button, .calpop, .skintip, ' + KEEP) || el.parentElement.closest('.nfNote')) return;
      const isKey = el.matches(KEYS);
      if (el.querySelector(isKey ? 'input,select,textarea,canvas' : blocked)) return;
      if (!isKey && !more && el.textContent.trim().length < NOTE_MIN) return;
      if (more && !el.textContent.trim()) return;
      out.push(el);
    });
    return out;
  }
  function label(b, off) {
    b.innerHTML = off ? 'ⓘ <span class="nfw">Show notes</span>' : 'ⓘ <span class="nfw">Hide notes</span>';
    b.title = off ? 'Show this panel\'s explanations and colour keys again' : 'Hide this panel\'s explanations and colour keys, so the chart sits closer to the panels around it';
    b.setAttribute('aria-pressed', off ? 'true' : 'false');
  }
  function panel(h) {
    const p = panelOf(h); if (!p || !p.offsetParent) return;
    const k = keyOf(p, h), ns = notes(p);
    ns.forEach(el => el.classList.add('nfNote'));
    const off = hidden(k); p.classList.toggle('nfOff', off);
    let b = h.querySelector('.nfBtn');
    if (!ns.length && !p.querySelector('.nfNote')) { if (b) b.remove(); const t0 = p.querySelector(':scope > .nfTagBtn'); if (t0) t0.remove(); return; }
    if (!b) {
      const min = [...h.querySelectorAll('button')].find(x => /Minimize|Open$/.test(x.textContent.trim()));
      b = document.createElement('button'); b.type = 'button'; b.className = 'nfBtn';
      b.onclick = e => { e.stopPropagation(); const k2 = keyOf(p, h); st[k2] = !hidden(k2); save(); apply(); };
      if (min) min.before(b); else (h.querySelector('.ctl, .pbar') || h).appendChild(b);
    }
    if (b.dataset.off !== String(off)) { b.dataset.off = String(off); label(b, off); }
    let t = p.querySelector(':scope > .nfTagBtn');
    if (!t) { t = document.createElement('button'); t.type = 'button'; t.className = 'nfTagBtn'; t.onclick = e => { e.stopPropagation(); b.click(); }; }
    if (p.lastElementChild !== t) p.appendChild(t);
    const txt = off ? 'ⓘ Show notes and key ▾' : 'ⓘ Hide notes and key ▴';
    if (t.textContent !== txt) t.textContent = txt;
  }
  function topBar() {
    const pall = document.querySelector('.pall'); if (!pall) return;
    let b = pall.querySelector('#nfAll');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'nfAll';
      b.onclick = () => { const off = !allOff(); st = {all: off}; save(); apply(); };
      const max = pall.querySelector('#maxAll'); if (max) max.before(b); else pall.appendChild(b);
    }
    const off = allOff();
    if (b.dataset.off !== String(off)) {
      b.dataset.off = String(off);
      b.innerHTML = off ? 'ⓘ <span class="nfw">Show all notes</span>' : 'ⓘ <span class="nfw">Hide all notes</span>';
      b.title = off ? 'Show the explanations and colour keys in every panel again' : 'Hide the explanations and colour keys in every panel, so the charts sit closer together (each panel also has its own ⓘ button)';
      document.body.classList.toggle('nfAllOff', off);
    }
  }
  function allOff() {   // "all hidden" when the default is hidden and no panel was opened on its own
    return ('all' in st ? !!st.all : narrow.matches) && !Object.keys(st).some(k => k !== 'all' && !st[k]);
  }
  let busy = false;
  function apply() {
    if (busy) return; busy = true;
    try { document.querySelectorAll(HEADS).forEach(h => { try { panel(h); } catch (e) {} }); topBar(); }
    finally { busy = false; }
  }
  let queued = false;
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; apply(); }, 60); };   // a timer, not requestAnimationFrame: that never fires in a hidden tab
  new MutationObserver(later).observe(document.body, {childList: true, subtree: true});
  window.addEventListener('load', later); later();
})();
