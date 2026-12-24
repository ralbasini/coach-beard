import { store } from './store.js';
import { fenKey } from './repertoire.js';

/**
 * Most played move in a position, from the Lichess masters database.
 * Free, no key, and it allows requests from the browser. Results are cached on the device.
 * Returns { san, games, share } or null when the position is rare or the request fails.
 */
export async function popularMove(fen, minGames = 10) {
  const key = fenKey(fen);
  const cache = store.get('popular', {});
  if (key in cache) return cache[key];
  const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=6&topGames=0&recentGames=0`;
  const r = await fetch(url);
  if (r.status === 429) throw new Error('The masters database is busy, try again in a minute');
  if (!r.ok) throw new Error('The masters database answered ' + r.status);
  const j = await r.json();
  const moves = (j.moves || []).map((m) => ({ san: m.san, n: m.white + m.draws + m.black })).sort((a, b) => b.n - a.n);
  const total = moves.reduce((a, m) => a + m.n, 0);
  const out = moves.length && total >= minGames ? { san: moves[0].san, games: moves[0].n, share: Math.round((100 * moves[0].n) / total) } : null;
  cache[key] = out;
  store.set('popular', cache);
  return out;
}

/** Every move played in a position, with its share, from the Lichess masters database (cached). Returns a Map san -> { n, share }. */
export async function moveStats(fen) {
  const key = fenKey(fen);
  const cache = store.get('mstats', {});
  if (!(key in cache)) {
    const r = await fetch(`https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=20&topGames=0&recentGames=0`);
    if (!r.ok) throw new Error('The masters database answered ' + r.status);
    const j = await r.json();
    const list = (j.moves || []).map((m) => ({ san: m.san, n: m.white + m.draws + m.black }));
    const total = list.reduce((a, m) => a + m.n, 0);
    cache[key] = list.map((m) => ({ ...m, share: total ? Math.round((100 * m.n) / total) : 0 }));
    store.set('mstats', cache);
  }
  return new Map(cache[key].map((m) => [m.san, m]));
}
