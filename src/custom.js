import { Chess } from 'chess.js';
import { Board } from './board.js';
import { store } from './store.js';
import { grade } from './srs.js';
import { fenKey, fmtMoves, parseText, DEFAULT_TEXT } from './repertoire.js';
import { analyzePosition, fmtEval, verdict } from './engine.js';
import { syncGames } from './games.js';
import { h, pct, moveList, iconButton } from './ui.js';

/** One exercise per position where you left your book. Worst and most frequent first. */
export function buildPuzzles(rep, openings, limit = 30) {
  const byPos = new Map();
  for (const d of rep.me) {
    const o = openings.find((x) => x.id === d.openingId);
    if (!o) continue;
    const c = new Chess();
    try { d.path.forEach((s) => c.move(s)); } catch { continue; }
    const node = o.nodes.get(fenKey(c.fen()));
    if (!node || !node.moves.size || node.moves.has(d.played)) continue;
    const id = o.id + '|' + node.key;
    let p = byPos.get(id);
    if (!p) { p = { id, o, node, path: d.path, played: [], n: 0, w: 0, d: 0, l: 0 }; byPos.set(id, p); }
    p.played.push({ san: d.played, n: d.n, w: d.w, d: d.d, l: d.l });
    p.n += d.n; p.w += d.w; p.d += d.d; p.l += d.l;
  }
  const list = [...byPos.values()];
  const analysis = store.get('analysis', {});
  for (const p of list) {
    const an = analysis[p.id];
    p.priority = an
      ? p.played.reduce((a, x) => a + x.n * (0.2 + Math.min(an.played[x.san] ? an.played[x.san].loss : 100, 300) / 100), 0)
      : p.n * (1 + (2 * (p.l + p.d / 2)) / p.n);
  }
  // Positions the engine has checked are ranked by real cost; unchecked ones come after them.
  return list.sort((a, b) => (!!analysis[b.id] - !!analysis[a.id]) || b.priority - a.priority).slice(0, limit);
}

const rec = (x) => `${x.w}-${x.d}-${x.l}`;
const pawns = (cp) => (cp / 100).toFixed(1);
const LABEL = { fine: 'fine', inaccuracy: 'inaccuracy', mistake: 'mistake', blunder: 'blunder' };

/** Engine verdict for one position as short text, or '' when not analysed yet. */
function engineText(an, p) {
  if (!an) return '';
  const parts = p.played.map((x) => {
    const r = an.played[x.san];
    if (!r) return '';
    const v = verdict(r.loss);
    return `${x.san}: ${LABEL[v]}${r.loss > 30 ? ` (-${pawns(r.loss)})` : ''}`;
  }).filter(Boolean);
  const bookLoss = Math.min(...Object.values(an.book).map((b) => b.loss));
  if (Number.isFinite(bookLoss) && bookLoss > 50) parts.push(`book costs ${pawns(bookLoss)}${an.best ? `, engine prefers ${an.best}` : ''}`);
  return parts.join('; ');
}

/** Append the move you actually play to the opening's section of the repertoire text. */
function acceptMove(app, o, path, san) {
  const text = store.get('text') || DEFAULT_TEXT;
  const lines = text.split(/\r?\n/);
  const hi = lines.findIndex((l) => l.startsWith('#') && l.slice(1).split('|')[0].trim() === o.name);
  if (hi < 0) return 'Could not find the opening in the repertoire text.';
  let end = lines.length;
  for (let i = hi + 1; i < lines.length; i++) if (lines[i].startsWith('#')) { end = i; break; }
  while (end > hi + 1 && lines[end - 1].trim() === '') end--;
  const moves = [...path, san].map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + s).join(' ');
  lines.splice(end, 0, `My choice ${san} after ${fmtMoves(path) || 'the start'}: ${moves} {Added from your games. Stockfish rates it fine.}`);
  const next = lines.join('\n');
  const { errors } = parseText(next);
  if (errors.length) return errors[0];
  store.set('text', next);
  app.reload();
  return '';
}

export function mountCustom(root, app) {
  root.innerHTML = `
    <div class="page wide">
      <h2>Custom training</h2>
      <p class="muted">Downloads your recent chess.com games, finds every position where you left your repertoire, and turns those into exercises, worst and most frequent first.</p>
      <div class="form">
        <label class="field">chess.com username
          <input id="user" autocomplete="off" autocapitalize="off" placeholder="username" />
        </label>
        <label class="field">Months
          <select id="months"><option>1</option><option selected>3</option><option>6</option><option>12</option></select>
        </label>
        <button id="go" class="primary">Analyze my games</button>
      </div>
      <div id="msg" class="status"></div>
      <div id="plan"></div>
    </div>`;
  const $ = (id) => root.querySelector('#' + id);
  $('user').value = store.get('user', '');
  const savedMonths = store.get('customMonths', '3');
  $('months').value = savedMonths;

  function plan(rep) {
    const el = $('plan');
    el.replaceChildren();
    const puzzles = buildPuzzles(rep, app.rep.openings);
    store.set('focus', puzzles.reduce((a, p) => ((a[p.o.id] ||= []).push(p.node.key), a), {}));

    const cards = h('div', 'cards');
    const card = (t, v) => { const c = h('div', 'card'); c.append(h('b', '', v), h('span', '', t)); cards.append(c); };
    card('games analyzed', rep.total);
    card('positions to fix', puzzles.length);
    card('times you left your book', rep.me.reduce((a, d) => a + d.n, 0));
    card('opponent moves not covered', rep.opp.length);
    el.append(cards);

    el.append(h('h3', '', 'Your exercises'));
    if (!puzzles.length) {
      el.append(h('p', 'muted', 'No deviations found. Your games stay inside the book.'));
    } else {
      const analysis = store.get('analysis', {});
      const top = h('table');
      top.innerHTML = '<tr><th>Position</th><th>You played</th><th>Book</th><th>Score</th><th>Stockfish</th></tr>';
      for (const p of puzzles.slice(0, 10)) {
        const tr = h('tr');
        const an = analysis[p.id];
        const pl = p.played.map((x) => `${x.san} (${x.n}x)`).join(', ');
        tr.innerHTML = `<td>${fmtMoves(p.path) || 'start'}</td><td>${pl}</td><td><b>${[...p.node.moves.keys()].join(', ')}</b></td><td>${rec(p)}</td>`;
        const td = h('td', 'engcell', engineText(an, p) || 'not checked');
        if (an) for (const x of p.played) {
          const r = an.played[x.san];
          if (r && verdict(r.loss) === 'fine') {
            const b = h('button', 'small', `Keep ${x.san}`);
            b.title = 'Add this move to your repertoire and drop it from the exercises';
            b.onclick = () => { const err = acceptMove(app, p.o, p.path, x.san); if (err) $('msg').textContent = err; else plan(store.get('report')); };
            td.append(' ', b);
          }
        }
        tr.append(td);
        top.append(tr);
      }
      el.append(top);
      const eng = h('div', 'buttons');
      const checkBtn = h('button', '', Object.keys(analysis).length ? 'Re-check with Stockfish' : 'Check with Stockfish');
      checkBtn.title = 'Runs the Stockfish engine on your device. About a second per position.';
      const prog = h('span', 'muted', '');
      checkBtn.onclick = () => runEngine(puzzles, checkBtn, prog);
      eng.append(checkBtn, prog);
      el.append(eng);
      const row = h('div', 'buttons');
      const start = h('button', 'primary', `Start ${puzzles.length} exercises`);
      start.onclick = () => session(puzzles, rep);
      const weak = h('button', '', 'Train these lines in full');
      weak.title = 'Opens Train, favouring the lines that lead to these positions';
      weak.onclick = () => { store.set('drillSel', 'weak'); app.go('drill'); };
      row.append(start, weak);
      el.append(row);
    }

    el.append(h('h3', '', 'Moves you have no answer to'));
    el.append(h('p', 'muted', 'Your opponents played these and your book stops. Open the position in Theory, play your answer, then add it in the Repertoire tab.'));
    if (!rep.opp.length) el.append(h('p', 'muted', 'Nothing found.'));
    else {
      const t = h('table');
      t.innerHTML = '<tr><th>Position</th><th>Opponent played</th><th>Games</th><th>Score</th><th></th></tr>';
      for (const d of rep.opp.slice(0, 12)) {
        const tr = h('tr');
        tr.innerHTML = `<td>${fmtMoves(d.path) || 'start'}</td><td><b>${d.played}</b></td><td>${d.n}</td><td>${rec(d)}</td>`;
        const td = h('td');
        const b = h('button', 'small', 'Theory');
        b.onclick = () => app.go('explore', { openingId: d.openingId, path: [...d.path, d.played] });
        td.append(b);
        tr.append(td);
        t.append(tr);
      }
      el.append(t);
    }
  }

  function session(puzzles, rep) {
    let queue = [...puzzles];
    let missed = [];
    let idx = 0;
    let solvedFirst = 0;
    let p, chess, failed, wrong, done;

    root.innerHTML = `
      <div class="layout">
        <div class="boardcol"><div id="board"></div>
          <div class="buttons">${iconButton('quit', 'back', 'Back to the plan')}</div>
        </div>
        <aside class="panel">
          <div class="muted" id="count"></div>
          <div class="status" id="status"></div>
          <div class="summary" id="mistake"></div>
          <div class="movelist" id="movelist"></div>
          <div class="theory" id="theory"></div>
          <div class="buttons"><button id="hint">Hint</button><button id="next" class="primary">Next</button></div>
        </aside>
      </div>`;
    const board = new Board($('board'), { onMove });
    $('quit').onclick = () => mountCustom(root, app);

    function load() {
      if (idx >= queue.length) return finish();
      p = queue[idx];
      chess = new Chess();
      p.path.forEach((s) => chess.move(s));
      failed = false; wrong = 0; done = false;
      const hist = chess.history({ verbose: true });
      const lm = hist[hist.length - 1];
      board.set(chess, { orientation: p.o.color, last: lm ? { from: lm.from, to: lm.to } : null, hint: null, interactive: true });
      moveList($('movelist'), chess.history());
      $('count').textContent = `${p.o.name}: exercise ${idx + 1} of ${queue.length}`;
      $('status').className = 'status';
      $('status').textContent = 'Find the book move.';
      const m = $('mistake');
      m.replaceChildren(h('h4', '', 'Your mistake'));
      const an = store.get('analysis', {})[p.id];
      for (const x of p.played) {
        const r = an && an.played[x.san];
        const eng = r ? ` Stockfish: ${verdict(r.loss)}${r.loss > 30 ? `, ${pawns(r.loss)} pawns worse than the best move` : ''}.` : '';
        m.append(h('p', '', `You played ${x.san} here in ${x.n} game${x.n > 1 ? 's' : ''}, scoring ${rec(x)} (wins-draws-losses).${eng}`));
      }
      $('theory').replaceChildren();
      $('next').disabled = true;
      $('hint').disabled = false;
    }

    function onMove(from, to) {
      if (done) return;
      const e = [...p.node.moves.values()].find((x) => x.from === from && x.to === to);
      if (e) {
        done = true;
        board.interactive = false;
        if (!failed) { solvedFirst++; } else missed.push(p);
        grade(p.o.id, p.node.key, !failed);
        board.flash('good');
        const mv = chess.move(e.san);
        board.set(chess, { last: { from: mv.from, to: mv.to }, hint: null, interactive: false });
        moveList($('movelist'), chess.history());
        $('status').className = 'status good';
        $('status').textContent = `Correct: ${e.san}`;
        const t = $('theory');
        t.replaceChildren();
        if (e.comments.size) t.append(h('div', 'note mine', [...e.comments].join(' ')));
        for (const n of e.lines) {
          const l = p.o.lines.find((x) => x.name === n);
          if (l && l.summary) { const b = h('div', 'summary'); b.append(h('h4', '', l.name), h('p', '', l.summary)); t.append(b); }
        }
        $('next').disabled = false;
        $('hint').disabled = true;
        return;
      }
      failed = true;
      wrong++;
      board.flash('shake');
      $('status').className = 'status bad';
      $('status').textContent = 'Not the book move. Try again.';
      if (wrong >= 2) hint();
    }

    function hint() {
      if (done) return;
      failed = true;
      const e = [...p.node.moves.values()][0];
      board.hint = e.from;
      board.render();
      $('status').className = 'status warn';
      $('status').textContent = `Book: ${[...p.node.moves.keys()].join(' or ')}`;
    }

    function finish() {
      const total = puzzles.length;
      root.innerHTML = `<div class="page"><h2>Session finished</h2>
        <div class="cards"><div class="card"><b>${solvedFirst}</b><span>right first time</span></div>
        <div class="card"><b>${missed.length}</b><span>to practise again</span></div></div>
        <p class="muted">${pct(solvedFirst, total)}% first try. Missed positions come back sooner in Train.</p>
        <div class="buttons"></div></div>`;
      const row = root.querySelector('.buttons');
      if (missed.length) {
        const again = h('button', 'primary', `Retry the ${missed.length} you missed`);
        again.onclick = () => { const q = missed; missed = []; session(q, rep); };
        row.append(again);
      }
      const tr = h('button', '', 'Train these lines in full');
      tr.onclick = () => { store.set('drillSel', 'weak'); app.go('drill'); };
      const back = h('button', '', 'Back to the plan');
      back.onclick = () => mountCustom(root, app);
      row.append(tr, back);
    }

    $('hint').onclick = hint;
    $('next').onclick = () => { idx++; load(); };
    load();
  }

  let cancelled = false;
  async function runEngine(puzzles, btn, prog) {
    btn.disabled = true;
    const analysis = store.get('analysis', {});
    let i = 0;
    try {
      for (const p of puzzles) {
        if (cancelled) return;
        prog.textContent = `Stockfish is thinking... ${i} of ${puzzles.length}`;
        if (!analysis[p.id] || analysis[p.id].depth < 14 || !p.played.every((x) => analysis[p.id].played[x.san])) {
          analysis[p.id] = await analyzePosition(app.getEngine(), p, 14);
          store.set('analysis', analysis);
        }
        i++;
      }
      plan(store.get('report'));
    } catch (e) {
      prog.textContent = 'Engine problem: ' + e.message;
      btn.disabled = false;
    }
  }

  $('go').onclick = async () => {
    const user = $('user').value.trim();
    if (!user) return;
    store.set('user', user);
    store.set('customMonths', $('months').value);
    $('go').disabled = true;
    const msg = $('msg');
    msg.className = 'status';
    try {
      const rep = await syncGames(user, +$('months').value, app, (t) => (msg.textContent = t));
      msg.className = 'status good';
      msg.textContent = `Analyzed ${rep.total} games from the last ${rep.months} month${rep.months > 1 ? 's' : ''}.`;
      plan(rep);
    } catch (e) {
      msg.className = 'status bad';
      msg.textContent = 'Could not sync: ' + e.message;
    } finally {
      $('go').disabled = false;
    }
  };

  const saved = store.get('report');
  if (saved) {
    $('msg').textContent = `Last analysis: ${new Date(saved.when).toLocaleString()} for ${saved.user}, ${saved.months || '?'} month(s).`;
    plan(saved);
  }
  return () => { cancelled = true; };
}
