import { store } from './store.js';

const DAY = 864e5;
const INTERVALS = [0, 1, 3, 7, 16, 40]; // days per box

const id = (oid, key) => oid + '|' + key;
export const getRec = (oid, key) => store.get('srs', {})[id(oid, key)];
export const isDue = (oid, key) => {
  const r = getRec(oid, key);
  return !r || r.due <= Date.now();
};

export function grade(oid, key, ok) {
  const all = store.get('srs', {});
  const r = all[id(oid, key)] || { box: 0, due: 0, seen: 0, wrong: 0 };
  r.seen++;
  if (ok) {
    r.box = Math.min(5, r.box + 1);
    r.due = Date.now() + INTERVALS[r.box] * DAY;
  } else {
    r.box = 0;
    r.due = 0;
    r.wrong++;
  }
  all[id(oid, key)] = r;
  store.set('srs', all);
}

/** How many of your positions in this opening are due / learned. */
export function progress(opening) {
  let due = 0, learned = 0, total = 0;
  for (const n of opening.nodes.values()) {
    if (n.turn !== opening.color || !n.moves.size) continue;
    total++;
    if (isDue(opening.id, n.key)) due++;
    const r = getRec(opening.id, n.key);
    if (r && r.box >= 3) learned++;
  }
  return { due, learned, total };
}

export function resetProgress() { store.set('srs', {}); }

/** Opponent-move frequencies from your own games: faced[openingId|nodeKey|san] = count */
export const faced = (oid, key, san) => store.get('faced', {})[oid + '|' + key + '|' + san] || 0;

/** "Weak spots" chosen by Custom training: focus[openingId] = [position keys]. */
export const getFocus = () => store.get('focus', {});
export const isFocus = (oid, key) => (getFocus()[oid] || []).includes(key);
export const focusCount = (oid) => (getFocus()[oid] || []).length;
