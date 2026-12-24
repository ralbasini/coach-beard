import { Chess } from 'chess.js';
import { Board } from './board.js';
import { grade, progress, isDue, faced, isFocus, focusCount } from './srs.js';
import { store } from './store.js';
import { fenKey, visitedKeys, ideasFor } from './repertoire.js';
import { fmtEval, verdict } from './engine.js';
import { h, pct, moveList, linksBox, tipsBox, iconButton, createEvalBar, createLive, engineToggle } from './ui.js';

export function mountDrill(root, app) {
  const { openings } = app.rep;
  let selection = store.get('drillSel', 'all');
  if (!['all', 'w', 'b', 'weak'].includes(selection) && !openings.find((o) => o.id === selection)) selection = 'all';

  root.innerHTML = `
    <div class="layout">
      <div class="boardcol">
        <div class="bw"><div id="evalbar"></div><div id="board"></div></div>
        <div class="buttons under"><button id="eng" class="toggle"></button></div>
      </div>
      <aside class="panel">
        <label class="field">Train
          <select id="sel"></select>
        </label>
        <div class="status" id="status"></div>
        <div class="buttons">
          ${iconButton('back', 'back', 'Take back your last move (left arrow)')}
          <button id="hint">Hint</button>
          <button id="next" class="primary">Next line</button>
        </div>
        <div class="movelist" id="movelist"></div>
        <div class="theory" id="theory"></div>
        <div class="stats" id="stats"></div>
        <div id="links"></div>
      </aside>
    </div>`;
  const $ = (id) => root.querySelector('#' + id);
  const sel = $('sel');
  const opts = [
    ['all', 'Everything'],
    ['w', 'All White openings'],
    ['b', 'All Black openings'],
    ...(openings.some((o) => focusCount(o.id)) ? [['weak', 'My weak spots (from Custom)']] : []),
    ...openings.map((o) => [o.id, `${o.name} (${o.color === 'w' ? 'White' : 'Black'})`]),
  ];
  for (const [v, t] of opts) sel.append(new Option(t, v, false, v === selection));

  const board = new Board($('board'), { onMove });
  const bar = createEvalBar($('evalbar'));
  const live = createLive(app, bar);
  engineToggle($('eng'), () => live(st.chess.fen(), st.opening.color));
  const session = { done: 0, perfect: 0, mistakes: 0 };
  let run = 0;
  let st;

  const pool = () =>
    openings.filter((o) => o.userNodes > 0 && (selection === 'all' || selection === o.color || selection === o.id || (selection === 'weak' && focusCount(o.id) > 0)));

  function dueBelow(opening, key, memo, seen = new Set()) {
    if (memo.has(key)) return memo.get(key);
    if (seen.has(key)) return 0;
    seen.add(key);
    const n = opening.nodes.get(key);
    let c = n.turn === opening.color && n.moves.size && isDue(opening.id, key) ? 1 : 0;
    if (isFocus(opening.id, key)) c += 4;
    for (const e of n.moves.values()) c += dueBelow(opening, e.next, memo, seen);
    memo.set(key, c);
    return c;
  }

  const weighted = (items, w) => {
    const ws = items.map(w);
    let r = Math.random() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < items.length; i++) if ((r -= ws[i]) <= 0) return items[i];
    return items[items.length - 1];
  };

  function newRun() {
    run++;
    const ops = pool();
    if (!ops.length) return;
    const opening = weighted(ops, (o) => 1 + progress(o).due + 6 * focusCount(o.id));
    st = {
      opening, chess: new Chess(), node: opening.root, trail: [], memo: new Map(),
      mistakes: 0, notes: [], ideaShown: new Set(), placeholder: null, summary: null, failedHere: false, hintLevel: 0, done: false, last: null,
    };
    st.placeholder = h('p', 'muted', 'Notes about each move will show up here as you play.');
    $('theory').replaceChildren(st.placeholder);
    showIdeas();
    $('links').replaceChildren(tipsBox(opening), linksBox(opening));
    advance();
  }

  function advance() {
    const { opening, node, chess } = st;
    moveList($('movelist'), chess.history());
    board.set(chess, { orientation: opening.color, last: st.last, hint: null, interactive: false });
    live(chess.fen(), opening.color);
    renderStats();
    if (!node.moves.size) return finish();
    if (node.turn === opening.color && node.moves.size === 1 && chess.history().length < 2) {
      // Only one book move on the very first move: nothing to decide, so play it for you.
      status(`${opening.name}: forced opening move`, '');
      const id = run;
      setTimeout(() => id === run && play([...node.moves.values()][0]), 500);
    } else if (node.turn === opening.color) {
      board.interactive = true;
      st.failedHere = false;
      st.hintLevel = 0;
      st.wrongHere = 0;
      status(`${opening.name}: your move`, '');
    } else {
      status(`${opening.name}: opponent is thinking`, '');
      const id = run;
      setTimeout(() => id === run && opponentMove(), 450);
    }
  }

  function opponentMove() {
    const { opening, node } = st;
    const entries = [...node.moves.values()];
    const e = weighted(entries, (x) => (1 + 4 * dueBelow(opening, x.next, st.memo)) * (1 + Math.sqrt(faced(opening.id, node.key, x.san))));
    play(e);
  }

  function play(e) {
    if (st.why) { st.why.remove(); st.why = null; }
    const mv = st.chess.move(e.san);
    st.last = { from: mv.from, to: mv.to };
    st.trail.push({ e, ply: st.chess.history().length });
    st.node = st.opening.nodes.get(e.next);
    addNote(e);
    showIdeas();
    advance();
  }

  function addNote(e) {
    const ply = st.chess.history().length;
    const label = ply % 2 ? `${(ply + 1) / 2}.${e.san}` : `${ply / 2}...${e.san}`;
    const t = $('theory');
    if (st.placeholder) { st.placeholder.remove(); st.placeholder = null; }
    const mine = (ply % 2 === 1) === (st.opening.color === 'w');
    const item = h('div', 'note' + (mine ? ' mine' : ''));
    st.notes.push(item);
    item.append(h('b', '', label));
    if (e.comments.size) item.append(' ' + [...e.comments].join(' '));
    t.append(item);
    t.scrollTop = t.scrollHeight;
  }

  /** Show the idea of the opening, then of each variation, once, when you reach it. */
  function showIdeas() {
    for (const idea of ideasFor(st.opening, visitedKeys(st.chess.history()))) {
      if (st.ideaShown.has(idea.title)) continue;
      st.ideaShown.add(idea.title);
      if (st.placeholder) { st.placeholder.remove(); st.placeholder = null; }
      const c = h('div', 'ideacard');
      c.append(h('b', 'ideahead', 'The idea: ' + idea.title), h('p', '', idea.text));
      $('theory').append(c);
      $('theory').scrollTop = $('theory').scrollHeight;
    }
  }

  function status(text, cls) {
    const s = $('status');
    s.className = 'status ' + cls;
    s.textContent = text;
  }

  function onMove(from, to) {
    if (!st || st.done || st.node.turn !== st.opening.color) return;
    const e = [...st.node.moves.values()].find((x) => x.from === from && x.to === to);
    if (e) {
      if (!st.failedHere) grade(st.opening.id, st.node.key, true);
      board.flash('good');
      play(e);
      return;
    }
    miss();
    st.wrongHere++;
    board.flash('shake');
    status('Not in your book. Try again.', 'bad');
    explain(from, to);
    if (st.wrongHere >= 2 && st.hintLevel === 0) hint();
  }

  const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

  /** Ask Stockfish why a move outside the book is (or is not) bad. Never names the book move. */
  async function explain(from, to) {
    const { chess, opening, node } = st;
    const m = chess.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
    if (!m) return;
    const id = run, key = node.key;
    const stale = () => id !== run || !st || st.node.key !== key || st.done;
    if (st.why) st.why.remove();
    const card = h('div', 'note bad', `${m.san}: checking with Stockfish...`);
    st.why = card;
    $('theory').append(card);
    $('theory').scrollTop = $('theory').scrollHeight;
    try {
      const eng = app.getEngine();
      const pov = opening.color === 'w' ? 1 : -1;
      const after = new Chess(chess.fen());
      after.move(m.san);
      const w = await eng.evaluate(after.fen(), 14);
      let ref = -Infinity;
      for (const san of node.moves.keys()) {
        const c = new Chess(chess.fen());
        c.move(san);
        ref = Math.max(ref, pov * (await eng.evaluate(c.fen(), 14)).cp);
      }
      if (stale()) return;
      const loss = Math.max(0, ref - pov * w.cp);
      const kind = verdict(loss);
      let reply = '';
      if (w.best) {
        const r = new Chess(after.fen()).move(w.best);
        reply = ` Best reply: ${w.best}${r.captured ? `, winning your ${PIECE[r.captured]}` : ''}${w.best.endsWith('#') ? ', which is mate' : ''}.`;
        if (!r.captured && loss > 100) reply = ` Best reply: ${w.best}.`;
      }
      const pw = (loss / 100).toFixed(1);
      card.textContent =
        kind === 'fine'
          ? `${m.san} is not in your book, but Stockfish thinks it is fine (${fmtEval(w)}). It is just not the line you are drilling.`
          : kind === 'inaccuracy'
            ? `${m.san} is a small inaccuracy, about ${pw} pawns worse than your book.${reply}`
            : `${m.san} is a ${kind}: it costs about ${pw} pawns compared with your book.${reply}`;
    } catch {
      if (!stale()) card.textContent = `${m.san} is not in your book.`;
    }
  }

  function miss() {
    if (st.failedHere) return;
    st.failedHere = true;
    st.mistakes++;
    session.mistakes++;
    grade(st.opening.id, st.node.key, false);
  }

  function hint() {
    if (!st || st.done || st.node.turn !== st.opening.color) return;
    miss();
    const entries = [...st.node.moves.values()];
    const e = entries.find((x) => x.lines.size) || entries[0];
    if (st.hintLevel === 0) {
      board.hint = e.from;
      board.render();
      status(`Hint: move the piece on ${e.from}.`, 'warn');
      st.hintLevel = 1;
    } else {
      status(`Book: ${entries.map((x) => x.san).join(' or ')}`, 'warn');
      st.hintLevel = 2;
    }
  }

  function finish() {
    st.done = true;
    board.interactive = false;
    session.done++;
    if (!st.mistakes) session.perfect++;
    const lastE = st.trail.length ? st.trail[st.trail.length - 1].e : null;
    const names = lastE ? [...lastE.lines] : [];
    status(st.mistakes ? `Line finished with ${st.mistakes} mistake${st.mistakes > 1 ? 's' : ''}.` : 'Line finished with no mistakes.', st.mistakes ? 'warn' : 'good');
    const box = h('div', 'summary');
    box.append(h('h4', '', names.join(' / ') || 'End of book'));
    for (const n of names) {
      const l = st.opening.lines.find((x) => x.name === n);
      if (l && l.summary) box.append(h('p', '', l.summary));
    }
    st.summary = box;
    $('theory').append(box);
    $('theory').scrollTop = $('theory').scrollHeight;
    renderStats();
  }

  /** Take back to your previous decision point so you can replay from there. */
  function back() {
    if (!st || !st.trail.length) return;
    run++; // cancels a pending opponent move
    const { chess, opening } = st;
    do {
      chess.undo();
      st.trail.pop();
      const n = st.notes.pop();
      if (n) n.remove();
    } while (st.trail.length && chess.turn() !== opening.color);
    if (st.summary) { st.summary.remove(); st.summary = null; }
    if (!st.trail.length) {
      st.ideaShown.clear();
      st.placeholder = h('p', 'muted', 'Notes about each move will show up here as you play.');
      $('theory').replaceChildren(st.placeholder);
      showIdeas();
    }
    const hist = chess.history({ verbose: true });
    const lm = hist[hist.length - 1];
    st.last = lm ? { from: lm.from, to: lm.to } : null;
    st.node = opening.nodes.get(fenKey(chess.fen()));
    st.done = false;
    advance();
  }

  function renderStats() {
    const ops = pool();
    const tot = ops.reduce((a, o) => { const p = progress(o); a.due += p.due; a.learned += p.learned; a.total += p.total; return a; }, { due: 0, learned: 0, total: 0 });
    $('stats').innerHTML = `
      <div class="bar"><span style="width:${pct(tot.learned, tot.total)}%"></span></div>
      <div class="muted">${tot.learned} of ${tot.total} positions learned, ${tot.due} due</div>
      <div class="muted">This session: ${session.done} lines, ${session.perfect} perfect, ${session.mistakes} mistakes</div>`;
  }

  sel.onchange = () => { selection = sel.value; store.set('drillSel', selection); newRun(); };
  $('hint').onclick = hint;
  $('back').onclick = back;
  $('next').onclick = newRun;
  const key = (e) => {
    if (e.key === 'Enter' && st && st.done) newRun();
    else if (e.key === 'ArrowLeft') back();
  };
  document.addEventListener('keydown', key);
  newRun();
  return () => { run++; document.removeEventListener('keydown', key); };
}
