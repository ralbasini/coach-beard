import { Chess } from 'chess.js';
import { Board } from './board.js';
import { faced, getRec } from './srs.js';
import { fmtMoves } from './repertoire.js';
import { h, moveList, linksBox, iconButton } from './ui.js';
import { fmtEval } from './engine.js';

export function mountExplore(root, app, params = {}) {
  const { openings } = app.rep;
  let opening = openings.find((o) => o.id === params.openingId) || openings[0];
  let path = params.path ? [...params.path] : [];
  let chess;
  let node;
  let leftAt = -1; // index in path of the first move that is not in the book

  root.innerHTML = `
    <div class="layout">
      <div class="boardcol">
        <div id="board"></div>
        <div class="buttons">
          ${iconButton('back', 'back', 'Back one move')}
          ${iconButton('reset', 'start', 'Back to the start')}
          ${iconButton('flip', 'flip', 'Flip the board')}
        </div>
      </div>
      <aside class="panel">
        <label class="field">Opening
          <select id="sel"></select>
        </label>
        <div id="links"></div>
        <div class="status" id="status"></div>
        <div class="engine"><button id="ask" title="Run Stockfish on this position, on your device">Ask Stockfish</button><span id="ev" class="muted"></span></div>
        <div class="movelist" id="movelist"></div>
        <div id="moves" class="moves"></div>
        <div class="theory" id="theory"></div>
      </aside>
    </div>`;
  const $ = (id) => root.querySelector('#' + id);
  const sel = $('sel');
  for (const o of openings) sel.append(new Option(`${o.name} (${o.color === 'w' ? 'White' : 'Black'})`, o.id, false, o === opening));
  let orientation = opening.color;
  const board = new Board($('board'), { onMove });

  function replay() {
    chess = new Chess();
    node = opening.root;
    const ok = [];
    let lastE = null;
    leftAt = -1;
    for (const san of path) {
      try { chess.move(san); } catch { break; }
      ok.push(san);
      const e = node && node.moves.get(san);
      if (e) { node = opening.nodes.get(e.next); lastE = e; }
      else { if (node) leftAt = ok.length - 1; node = null; lastE = null; }
    }
    path = ok;
    return lastE;
  }

  function render(msg) {
    const lastE = replay();
    $('ev').textContent = '';
    const hist = chess.history({ verbose: true });
    const lm = hist[hist.length - 1];
    board.set(chess, { orientation, last: lm ? { from: lm.from, to: lm.to } : null, interactive: true });
    moveList($('movelist'), path, { offFrom: node ? -1 : leftAt, onPick: (i) => { path = path.slice(0, i + 1); render(); } });
    $('status').className = 'status' + (!node ? ' warn' : '');
    $('status').textContent = msg || (!node
      ? `Out of book. Last book position: ${fmtMoves(path.slice(0, leftAt)) || 'the start'}. Keep playing freely, or press Back.`
      : node.moves.size ? (node.turn === opening.color ? 'Your move. Book options:' : 'Opponent options:') : 'End of the book here.');
    $('links').replaceChildren(linksBox(opening));
    const mv = $('moves');
    mv.replaceChildren();
    const t = $('theory');
    t.replaceChildren();
    if (!node) return;
    for (const e of [...node.moves.values()].sort((a, b) => faced(opening.id, node.key, b.san) - faced(opening.id, node.key, a.san))) {
      const b = h('button', 'mv');
      const f = faced(opening.id, node.key, e.san);
      b.append(h('b', '', e.san));
      const small = h('small', '', [...e.lines][0] + (e.lines.size > 1 ? ` +${e.lines.size - 1}` : '') + (f ? `  \u00b7 faced ${f}x` : ''));
      b.append(small);
      b.onclick = () => { path.push(e.san); render(); };
      mv.append(b);
    }
    if (lastE && lastE.comments.size) t.append(h('div', 'note mine', [...lastE.comments].join(' ')));
    const names = new Set();
    for (const e of node.moves.values()) e.lines.forEach((n) => names.add(n));
    if (lastE) lastE.lines.forEach((n) => names.add(n));
    const shown = [...names].map((n) => opening.lines.find((l) => l.name === n)).filter((l) => l && l.summary);
    for (const l of shown.slice(0, 6)) {
      const box = h('div', 'summary');
      box.append(h('h4', '', l.name), h('p', '', l.summary));
      t.append(box);
    }
    if (userRec()) t.append(h('p', 'muted', userRec()));
  }

  function userRec() {
    if (!node || node.turn !== opening.color || !node.moves.size) return '';
    const r = getRec(opening.id, node.key);
    return r ? `Trained ${r.seen}x here, ${r.wrong} mistakes.` : 'Not trained yet in this position.';
  }

  function onMove(from, to) {
    const m = chess.moves({ verbose: true }).find((x) => x.from === from && x.to === to);
    if (!m) return;
    path.push(m.san);
    render();
  }

  sel.onchange = () => { opening = openings.find((o) => o.id === sel.value); path = []; orientation = opening.color; render(); };
  $('ask').onclick = async () => {
    const fen = chess.fen();
    $('ask').disabled = true;
    $('ev').textContent = 'thinking...';
    try {
      const r = await app.getEngine().evaluate(fen, 16);
      if (chess.fen() === fen) $('ev').textContent = `${fmtEval(r)} (White's view)${r.best ? `, best move ${r.best}` : ''}, depth ${r.depth}`;
    } catch (e) { $('ev').textContent = 'Engine problem: ' + e.message; }
    $('ask').disabled = false;
  };
  $('back').onclick = () => { path.pop(); render(); };
  $('reset').onclick = () => { path = []; render(); };
  $('flip').onclick = () => { orientation = orientation === 'w' ? 'b' : 'w'; render(); };
  render();
  return () => {};
}
