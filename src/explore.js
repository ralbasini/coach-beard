import { Chess } from 'chess.js';
import { Board } from './board.js';
import { faced, getRec } from './srs.js';
import { fmtMoves } from './repertoire.js';
import { h } from './ui.js';

export function mountExplore(root, app, params = {}) {
  const { openings } = app.rep;
  let opening = openings.find((o) => o.id === params.openingId) || openings[0];
  let path = params.path ? [...params.path] : [];
  let chess;
  let node;

  root.innerHTML = `
    <div class="layout">
      <div class="boardcol">
        <div class="mvline" id="mvline">&nbsp;</div>
        <div id="board"></div>
        <div class="buttons">
          <button id="back">Back</button>
          <button id="reset">Start</button>
          <button id="flip">Flip</button>
        </div>
      </div>
      <aside class="panel">
        <label class="field">Opening
          <select id="sel"></select>
        </label>
        <div class="status" id="status"></div>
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
    for (const san of path) {
      const e = node.moves.get(san);
      if (!e) break;
      chess.move(san);
      node = opening.nodes.get(e.next);
      ok.push(san);
      lastE = e;
    }
    path = ok;
    return lastE;
  }

  function render(msg) {
    const lastE = replay();
    const hist = chess.history({ verbose: true });
    const lm = hist[hist.length - 1];
    board.set(chess, { orientation, last: lm ? { from: lm.from, to: lm.to } : null, interactive: true });
    $('mvline').textContent = path.length ? fmtMoves(path) : 'Start position';
    const turnMine = node.turn === opening.color;
    $('status').className = 'status';
    $('status').textContent = msg || (node.moves.size ? (turnMine ? 'Your move. Book options:' : 'Opponent options:') : 'End of the book here.');
    const mv = $('moves');
    mv.replaceChildren();
    for (const e of [...node.moves.values()].sort((a, b) => faced(opening.id, node.key, b.san) - faced(opening.id, node.key, a.san))) {
      const b = h('button', 'mv');
      const f = faced(opening.id, node.key, e.san);
      b.append(h('b', '', e.san));
      const small = h('small', '', [...e.lines][0] + (e.lines.size > 1 ? ` +${e.lines.size - 1}` : '') + (f ? `  \u00b7 faced ${f}x` : ''));
      b.append(small);
      b.onclick = () => { path.push(e.san); render(); };
      mv.append(b);
    }
    const t = $('theory');
    t.replaceChildren();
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
    if (node.turn !== opening.color || !node.moves.size) return '';
    const r = getRec(opening.id, node.key);
    return r ? `Drilled ${r.seen}x here, ${r.wrong} mistakes.` : 'Not drilled yet in this position.';
  }

  function onMove(from, to) {
    const e = [...node.moves.values()].find((x) => x.from === from && x.to === to);
    if (e) { path.push(e.san); render(); }
    else { board.flash('shake'); render('That move is not in the book here.'); }
  }

  sel.onchange = () => { opening = openings.find((o) => o.id === sel.value); path = []; orientation = opening.color; render(); };
  $('back').onclick = () => { path.pop(); render(); };
  $('reset').onclick = () => { path = []; render(); };
  $('flip').onclick = () => { orientation = orientation === 'w' ? 'b' : 'w'; render(); };
  render();
  return () => {};
}
