export function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** "Videos" list for an opening. Opens in a new tab. */
export function linksBox(opening) {
  const box = h('div', 'links');
  if (!opening.links || !opening.links.length) return box;
  box.append(h('div', 'muted', 'Videos and reading'));
  for (const l of opening.links) {
    const a = h('a', '', l.title);
    a.href = l.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    box.append(a);
  }
  return box;
}

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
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
