import { store } from './store.js';
import { GENERAL_TIPS } from './tips.js';
export function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** Collapsible "Theory" section with the videos and reading for an opening. Remembers open/closed. */
export function linksBox(opening) {
  const box = h('div', 'links');
  if (!opening.links || !opening.links.length) return box;
  const d = h('details', 'theorybox');
  d.open = store.get('theoryOpen', false);
  d.addEventListener('toggle', () => store.set('theoryOpen', d.open));
  d.append(h('summary', '', `Theory: videos and reading (${opening.links.length})`));
  for (const l of opening.links) {
    const a = h('a', '', l.title);
    a.href = l.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    d.append(a);
  }
  box.append(d);
  return box;
}

/** Collapsible "Tips" section: rules of thumb for this opening, then the general ones. */
export function tipsBox(opening) {
  const box = h('div', 'links');
  const own = opening.tips || [];
  const d = h('details', 'theorybox');
  d.open = store.get('tipsOpen', true);
  d.addEventListener('toggle', () => store.set('tipsOpen', d.open));
  d.append(h('summary', '', `Tips: rules of thumb (${own.length + GENERAL_TIPS.length})`));
  const list = (items) => { const ul = h('ul', 'tiplist'); for (const t of items) ul.append(h('li', '', t)); return ul; };
  if (own.length) d.append(h('div', 'muted tiphead', opening.name), list(own));
  d.append(h('div', 'muted tiphead', 'In every opening'), list(GENERAL_TIPS));
  box.append(d);
  return box;
}

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  start: '<path d="M6 5v14"/><path d="M18 5l-9 7 9 7"/>',
  flip: '<path d="M8 4v14"/><path d="M4 14l4 4 4-4"/><path d="M16 20V6"/><path d="M12 10l4-4 4 4"/>',
};
/** Inline SVG icon button markup. The title doubles as the accessible name. */
export const iconButton = (id, name, title) =>
  `<button id="${id}" class="icon" title="${title}" aria-label="${title}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg></button>`;

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);

/** chess.com style move table: "1. e4 e5" rows. onPick(index) makes the moves clickable. offFrom marks moves outside the book. */
export function moveList(el, sans, { current = sans.length - 1, onPick, offFrom = -1 } = {}) {
  el.replaceChildren();
  if (!sans.length) {
    el.append(h('div', 'muted', 'No moves yet'));
    return;
  }
  for (let i = 0; i < sans.length; i += 2) {
    const row = h('div', 'mrow');
    row.append(h('span', 'mnum', i / 2 + 1 + '.'));
    for (const j of [i, i + 1]) {
      const b = h('span', 'mmv' + (j === current ? ' cur' : '') + (offFrom >= 0 && j >= offFrom ? ' off' : '') + (sans[j] && onPick ? ' click' : ''), sans[j] || '');
      if (sans[j] && onPick) b.onclick = () => onPick(j);
      row.append(b);
    }
    el.append(row);
  }
  el.scrollTop = el.scrollHeight;
}

export const engineOn = () => store.get('engineOn', true);

/** White's share of the bar, 0..100, from a centipawn score (White's point of view). */
export const whiteShare = (cp) => 50 + 50 * (2 / (1 + Math.exp(-cp / 400)) - 1);

/** Vertical evaluation bar like chess.com. White fills from White's side of the board. */
export function createEvalBar(el) {
  el.className = 'evalbar';
  el.innerHTML = '<div class="ebw"></div><div class="ebl"></div>';
  const w = el.querySelector('.ebw');
  const l = el.querySelector('.ebl');
  let last = null;
  const api = {
    el,
    set(r, orientation = 'w') {
      if (r) last = r;
      el.classList.toggle('busy', !r);
      el.classList.toggle('flip', orientation === 'b');
      if (!last) { el.style.setProperty('--share', '50%'); l.textContent = ''; return; }
      const pct = last.mate ? (last.mate > 0 ? 100 : 0) : whiteShare(last.cp);
      const whiteAhead = last.mate ? last.mate > 0 : last.cp >= 0;
      // Layout is pure CSS: vertical beside the board on desktop, horizontal above it on phones.
      // "flip" = Black at the bottom, so White's end of the bar swaps sides.
      el.style.setProperty('--share', pct + '%');
      el.classList.toggle('flip', orientation === 'b');
      // the number sits at the end of the side that is ahead
      l.className = 'ebl ' + (whiteAhead ? 'lw onwhite' : 'lb onblack');
      l.textContent = last.mate ? '#' + Math.abs(last.mate) : (Math.abs(last.cp) / 100).toFixed(1);
      el.title = (whiteAhead ? 'White' : 'Black') + ' is ahead: ' + (last.mate ? 'mate in ' + Math.abs(last.mate) : (Math.abs(last.cp) / 100).toFixed(2) + ' pawns');
    },
    show(on) { el.style.visibility = on ? 'visible' : 'hidden'; },
  };
  return api;
}

/**
 * Evaluate every position you show it. A newer position cancels an older one that has not started.
 * onResult(r) lets the caller print the score or best move.
 */
export function createLive(app, bar, onResult = () => {}) {
  let token = 0;
  return function update(fen, orientation) {
    const t = ++token;
    bar.show(engineOn());
    if (!engineOn()) { onResult(null); return; }
    bar.set(null, orientation);
    onResult(null);
    app.getEngine().evaluate(fen, 14, () => t !== token).then(
      (r) => { if (r && t === token) { bar.set(r, orientation); onResult(r); } },
      (e) => { if (t === token) { bar.el.title = 'Engine problem: ' + e.message; onResult({ error: e.message }); } },
    );
  };
}

/** "Engine: on/off" switch, remembered on this device. */
export function engineToggle(btn, onChange) {
  const paint = () => { btn.textContent = 'Engine: ' + (engineOn() ? 'on' : 'off'); btn.classList.toggle('on', engineOn()); };
  paint();
  btn.onclick = () => { store.set('engineOn', !engineOn()); paint(); onChange(); };
}
