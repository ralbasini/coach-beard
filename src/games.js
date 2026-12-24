import { Chess } from 'chess.js';
import { store } from './store.js';
import { fmtMoves } from './repertoire.js';
import { h, pct } from './ui.js';

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

async function getJson(url) {
  const r = await fetch(url);
  if (r.status === 404) throw new Error('Player or month not found');
  if (r.status === 429) throw new Error('chess.com is rate limiting; wait a minute and retry');
  if (!r.ok) throw new Error('chess.com answered ' + r.status);
  return r.json();
}

export async function fetchGames(user, months, onProgress) {
  const base = 'https://api.chess.com/pub/player/' + encodeURIComponent(user.trim().toLowerCase());
  const { archives } = await getJson(base + '/games/archives');
  const picked = archives.slice(-months);
  const games = [];
  for (let i = 0; i < picked.length; i++) {
    onProgress(`Downloading ${picked[i].slice(-7)} (${i + 1} of ${picked.length})`);
    const j = await getJson(picked[i]);
    games.push(...j.games);
  }
  return games;
}

/** Walk every game through the book and measure where each side leaves it. */
export function analyze(user, games, openings) {
  const me = user.trim().toLowerCase();
  const faced = {};
  const dev = new Map();
  const perOpening = {};
  let total = 0, off = 0, inBook = 0;

  for (const g of games) {
    if (g.rules !== 'chess' || !g.pgn) continue;
    const isWhite = g.white.username.toLowerCase() === me;
    if (!isWhite && g.black.username.toLowerCase() !== me) continue;
    const mine = isWhite ? 'w' : 'b';
    const r = (isWhite ? g.white : g.black).result;
    const res = r === 'win' ? 'w' : DRAWS.has(r) ? 'd' : 'l';
    const c = new Chess();
    try { c.loadPgn(g.pgn); } catch { continue; }
    const sans = c.history();
    total++;

    const cands = openings.filter((o) => o.color === mine);
    let best = null;
    for (const o of cands) {
      let node = o.root, depth = 0;
      const pending = [];
      for (const san of sans) {
        const e = node.moves.get(san);
        if (!e) break;
        if (node.turn !== mine) pending.push([o.id, node.key, san]);
        node = o.nodes.get(e.next);
        depth++;
      }
      const firstMine = mine === 'w' ? 1 : 2;
      if (!best || depth > best.depth) best = { o, depth, node, pending };
      if (depth >= firstMine) for (const [oid, k, s] of pending) faced[oid + '|' + k + '|' + s] = (faced[oid + '|' + k + '|' + s] || 0) + 1;
    }
    const firstMine = mine === 'w' ? 1 : 2;
    if (!best || (best.depth < firstMine && best.node.turn === mine)) { off++; continue; }
    const { o, depth, node } = best;
    const po = (perOpening[o.id] ||= { name: o.name, w: 0, d: 0, l: 0 });
    po[res]++;
    if (depth >= sans.length) { inBook++; continue; }
    const ply = depth % 2 === 0 ? 'w' : 'b';
    const type = ply === mine ? 'me' : 'opp';
    const k = `${type}|${o.id}|${node.key}|${sans[depth]}`;
    let d = dev.get(k);
    if (!d) {
      d = { type, openingId: o.id, path: sans.slice(0, depth), played: sans[depth], book: [...node.moves.keys()], n: 0, w: 0, d: 0, l: 0 };
      dev.set(k, d);
    }
    d.n++; d[res]++;
  }
  const list = [...dev.values()].sort((a, b) => b.n - a.n);
  return { user, when: Date.now(), total, off, inBook, perOpening, me: list.filter((d) => d.type === 'me'), opp: list.filter((d) => d.type === 'opp'), faced };
}

/** Download, analyse and persist. Used by both My games and Custom. */
export async function syncGames(user, months, app, onProgress) {
  const games = await fetchGames(user, months, onProgress);
  onProgress(`Analyzing ${games.length} games...`);
  await new Promise((r) => setTimeout(r, 20));
  const rep = analyze(user, games, app.rep.openings);
  rep.months = months;
  store.set('faced', rep.faced);
  delete rep.faced;
  store.set('report', rep);
  return rep;
}

export function mountGames(root, app) {
  root.innerHTML = `
    <div class="page">
      <h2>Your games</h2>
      <p class="muted">Pulls your public games from chess.com, checks them against your repertoire, and then weights Train towards the lines you actually face. Nothing is stored anywhere except this device.</p>
      <div class="form">
        <label class="field">chess.com username
          <input id="user" autocomplete="off" autocapitalize="off" placeholder="username" />
        </label>
        <label class="field">Months
          <select id="months"><option>1</option><option>3</option><option selected>6</option><option>12</option><option>24</option></select>
        </label>
        <button id="go" class="primary">Sync games</button>
      </div>
      <div id="msg" class="status"></div>
      <div id="out"></div>
    </div>`;
  const $ = (id) => root.querySelector('#' + id);
  $('user').value = store.get('user', '');
  $('months').value = store.get('months', '6');

  function show(rep) {
    const out = $('out');
    out.replaceChildren();
    const sum = h('div', 'cards');
    const card = (t, v) => { const c = h('div', 'card'); c.append(h('b', '', v), h('span', '', t)); sum.append(c); };
    card('games checked', rep.total);
    card('in your repertoire', rep.total - rep.off);
    card('off-repertoire first move', rep.off);
    out.append(sum);

    const t = h('table');
    t.innerHTML = '<tr><th>Opening</th><th>Games</th><th>Score</th></tr>';
    for (const p of Object.values(rep.perOpening)) {
      const n = p.w + p.d + p.l;
      const r = h('tr');
      r.innerHTML = `<td>${p.name}</td><td>${n}</td><td>${p.w}W ${p.d}D ${p.l}L (${pct(p.w + p.d / 2, n)}%)</td>`;
      t.append(r);
    }
    out.append(h('h3', '', 'Results by opening'), t);

    const block = (title, note, rows) => {
      out.append(h('h3', '', title), h('p', 'muted', note));
      if (!rows.length) { out.append(h('p', 'muted', 'Nothing found.')); return; }
      const tb = h('table');
      tb.innerHTML = '<tr><th>Position</th><th>Move</th><th>Book</th><th>Games</th><th>Score</th><th></th></tr>';
      for (const d of rows.slice(0, 25)) {
        const tr = h('tr');
        const op = app.rep.openings.find((o) => o.id === d.openingId);
        const n = d.n;
        tr.innerHTML = `<td>${fmtMoves(d.path) || 'start'}</td><td><b>${d.played}</b></td><td>${d.book.join(', ')}</td><td>${n}</td><td>${d.w}W ${d.d}D ${d.l}L</td>`;
        const td = h('td');
        const b = h('button', 'small', 'Open');
        b.title = op ? op.name : '';
        b.onclick = () => app.go('explore', { openingId: d.openingId, path: d.path });
        td.append(b);
        tr.append(td);
        tb.append(tr);
      }
      out.append(tb);
    };
    block('Where you left your book', 'The first move in a game where you played something your repertoire does not contain. Decide whether to add it or to fix your habit.', rep.me);
    block('Opponent moves your book does not cover', 'Gaps in the repertoire. These are the lines you meet but have no answer prepared for.', rep.opp);
  }

  $('go').onclick = async () => {
    const user = $('user').value.trim();
    if (!user) return;
    store.set('user', user);
    store.set('months', $('months').value);
    $('go').disabled = true;
    const msg = $('msg');
    msg.className = 'status';
    try {
      const rep = await syncGames(user, +$('months').value, app, (t) => (msg.textContent = t));
      msg.className = 'status good';
      msg.textContent = `Done. ${rep.total} games analysed. Train now favours the lines you face most.`;
      show(rep);
    } catch (e) {
      msg.className = 'status bad';
      msg.textContent = 'Could not sync: ' + e.message;
    } finally {
      $('go').disabled = false;
    }
  };
  const saved = store.get('report');
  if (saved) {
    $('msg').textContent = `Last sync: ${new Date(saved.when).toLocaleString()} for ${saved.user}.`;
    show(saved);
  }
  return () => {};
}
