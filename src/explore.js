import { Chess } from 'chess.js';
import { Board } from './board.js';
import { faced, getRec } from './srs.js';
import { fmtMoves, fenKey, visitedKeys, ideasFor } from './repertoire.js';
import { h, moveList, linksBox, tipsBox, iconButton, createEvalBar, createLive, engineToggle } from './ui.js';
import { fmtEval } from './engine.js';
import { popularMove, moveStats } from './popular.js';

export function mountExplore(root, app, params = {}) {
  const { openings } = app.rep;
  let opening = openings.find((o) => o.id === params.openingId) || openings[0];
  let path = params.path ? [...params.path] : [];
  let chess;
  let node;
  let redo = []; // moves taken back with Back, newest last to replay
  let keepRedo = false;
  let bestSan = null; // engine's best move for the current position
  const syncNext = () => { $('next').disabled = !redo.length && !bestSan; $('next').title = redo.length ? 'Next move' : 'Play the engine best move'; };
  let leftAt = -1; // index in path of the first move that is not in the book

  root.innerHTML = `
    <div class="layout">
      <div class="boardcol">
        <div class="bw"><div id="evalbar"></div><div id="board"></div></div>
        <div class="buttons">
          ${iconButton('back', 'back', 'Back one move')}
          ${iconButton('next', 'next', 'Next move')}
          ${iconButton('reset', 'start', 'Back to the start')}
          ${iconButton('flip', 'flip', 'Flip the board')}
          <button id="eng" class="toggle"></button>
        </div>
      </div>
      <aside class="panel">
        <label class="field">Play a variation
          <select id="var"><option value="">Choose a variation...</option></select>
        </label>
        <div class="movelist" id="movelist"></div>
        <div class="status" id="status"></div>
        <div id="moves" class="moves"></div>
        <div class="theory" id="theory"></div>
        <div id="tips"></div>
        <div id="links"></div>
      </aside>
    </div>`;
  const $ = (id) => root.querySelector('#' + id);
  // The opening is chosen from the Theory menu in the top bar; nothing repeats it on the page.
  app.currentOpening = opening.id;
  app.pickOpening = (id) => { if (id !== opening.id) pickOpening(id); };
  let orientation = opening.color;
  const board = new Board($('board'), { onMove });
  const bar = createEvalBar($('evalbar'));
  const live = createLive(app, bar, (r) => {
    // Gold border on the book move the engine likes best.
    const strip = (m) => m.replace(/[+#]/g, '');
    const best = r && !r.error && r.best ? strip(r.best) : null;
    bestSan = r && !r.error && r.best ? r.best : null;
    syncNext();
    document.querySelectorAll('#moves .mv').forEach((b) => b.classList.toggle('best', !!best && strip(b.textContent) === best));
  });
  engineToggle($('eng'), () => live(chess.fen(), orientation));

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
    if (!keepRedo) redo = [];
    keepRedo = false;
    bestSan = null;
    syncNext();
    const lastE = replay();
    live(chess.fen(), orientation);
    const hist = chess.history({ verbose: true });
    const lm = hist[hist.length - 1];
    board.set(chess, { orientation, last: lm ? { from: lm.from, to: lm.to } : null, interactive: true });
    moveList($('movelist'), path, { offFrom: node ? -1 : leftAt, onPick: (i) => { redo = path.slice(i + 1).reverse(); keepRedo = true; path = path.slice(0, i + 1); render(); } });
    $('status').className = 'status' + (!node ? ' warn' : '');
    $('status').textContent = msg || (!node
      ? `Out of book. Last book position: ${fmtMoves(path.slice(0, leftAt)) || 'the start'}. Keep playing freely, or press Back.`
      : node.moves.size ? (node.turn === opening.color ? 'Your options:' : '') : 'End of the book here.');
    $('tips').replaceChildren(tipsBox(opening));
    $('links').replaceChildren(linksBox(opening));
    const mv = $('moves');
    mv.replaceChildren();
    const t = $('theory');
    t.replaceChildren();
    // The main idea: the whole opening first, then the variation you are in, then the most specific line.
    const ideas = ideasFor(opening, visitedKeys(path));
    if (ideas.length) {
      const box = h('div', 'ideacard');
      box.append(h('b', 'ideahead', 'The main idea'));
      for (const idea of ideas.slice(-3)) {
        const row = h('div', 'ideaitem');
        row.append(h('strong', '', idea.title), h('p', '', idea.text));
        box.append(row);
      }
      t.append(box);
    }
    // Rule of thumb tied to exactly this position (also works for moves outside the book).
    for (const text of opening.posTips.get(fenKey(chess.fen())) || []) {
      const c = h('div', 'tipcard');
      c.append(h('b', '', 'Tip for this position'), h('p', '', text));
      t.append(c);
    }
    if (!node) return;
    for (const e of [...node.moves.values()].sort((a, b) => faced(opening.id, node.key, b.san) - faced(opening.id, node.key, a.san))) {
      // Same-size button with only the move; the variant name sits underneath, outside the button.
      const opt = h('div', 'opt');
      const b = h('button', 'mv', e.san);
      const f = faced(opening.id, node.key, e.san);
      b.onclick = () => { cancelVariant(); path.push(e.san); render(); };
      // Hover or keyboard focus shows the piece moving, without playing it.
      for (const [ev, fn] of [['mouseenter', () => board.preview(e.from, e.to)], ['focus', () => board.preview(e.from, e.to)], ['mouseleave', () => board.clearPreview()], ['blur', () => board.clearPreview()]]) b.addEventListener(ev, fn);
      const cap = h('div', 'cap', e.lines.size > 1 ? `${e.lines.size} lines` : [...e.lines][0]);
      if (f) cap.append(h('span', 'faced', `faced ${f}x`));
      opt.append(b, cap);
      opt.dataset.san = e.san;
      mv.append(opt);
    }
    // Lichess masters: list the options from most to least played.
    const fenNow = chess.fen();
    moveStats(fenNow).then((st) => {
      if (chess.fen() !== fenNow || $('moves') !== mv) return;
      const opts = [...mv.children];
      opts.sort((a, b) => (st.get(b.dataset.san)?.n || 0) - (st.get(a.dataset.san)?.n || 0));
      for (const o of opts) {
        const m = st.get(o.dataset.san);
        if (m && m.share) o.querySelector('.cap').append(h('span', 'faced', `${m.share}% played`));
        mv.append(o);
      }
    }).catch(() => {});
    if (lastE && lastE.comments.size) t.append(h('div', 'note mine', [...lastE.comments].join(' ')));
    // Show plans only once the position has narrowed down to a few lines (or the book ends here).
    const names = new Set();
    for (const e of node.moves.values()) e.lines.forEach((n) => names.add(n));
    if (!node.moves.size && lastE) lastE.lines.forEach((n) => names.add(n));
    if (names.size > 3) names.clear();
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
    cancelVariant();
    path.push(m.san);
    render();
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let vtoken = 0;
  const cancelVariant = () => { vtoken++; };

  function fillVariants() {
    const v = $('var');
    v.replaceChildren(new Option('Choose a variation...', ''));
    opening.lines.forEach((l, i) => v.append(new Option(l.name, String(i))));
  }

  /** Play a book line, then keep going with the most played master moves up to move 15. */
  async function playVariant(line) {
    const my = ++vtoken;
    clearTimeout(timer);
    path = [];
    orientation = opening.color;
    render();
    for (const m of line.moves) {
      if (my !== vtoken) return;
      path.push(m.san);
      render('Playing: ' + line.name);
      await sleep(420);
    }
    try {
      let extended = 0;
      while (path.length < 30) {
        if (my !== vtoken) return;
        const mv = await popularMove(chess.fen());
        if (my !== vtoken) return;
        if (!mv) break;
        path.push(mv.san);
        extended++;
        render(`Beyond the book: ${mv.san} is the most played master move (${mv.share}%, ${mv.games.toLocaleString()} games)`);
        await sleep(420);
      }
      if (my === vtoken) $('status').textContent = extended
        ? `Book line, then ${extended} of the most played master moves (yellow). Source: Lichess masters database.`
        : 'End of the book line. The masters database has too few games beyond this point.';
    } catch (e) {
      if (my === vtoken) $('status').textContent = 'Book line only. ' + e.message;
    }
    if (my === vtoken) {
      if (line.summary) { const b = h('div', 'summary'); b.append(h('h4', '', line.name), h('p', '', line.summary)); $('theory').replaceChildren(b); }
      $('var').value = '';
    }
  }

  /** The first moves that need no decision: your forced reply, or the usual first move of the opponent. */
  function introPath(o) {
    const out = [];
    let n = o.root;
    for (let ply = 0; ply < 2 && n.moves.size; ply++) {
      const entries = [...n.moves.values()];
      let e;
      if (entries.length === 1) e = entries[0];
      else if (ply === 0 && n.turn !== o.color) e = entries[0];
      else break;
      out.push(e.san);
      n = o.nodes.get(e.next);
    }
    return out;
  }
  let timer;
  function playIntro() {
    clearTimeout(timer);
    const seq = introPath(opening);
    path = [];
    orientation = opening.color;
    render();
    let i = 0;
    const step = () => {
      if (i >= seq.length) return;
      timer = setTimeout(() => { path.push(seq[i++]); render(); step(); }, 500);
    };
    step();
  }

  function pickOpening(id) {
    cancelVariant();
    opening = openings.find((o) => o.id === id);
    app.currentOpening = opening.id;
    fillVariants();
    playIntro();
  }
  $('var').onchange = () => { const i = $('var').value; if (i !== '') playVariant(opening.lines[+i]); };
  $('back').onclick = () => { cancelVariant(); const m = path.pop(); const rd = redo; if (m) rd.push(m); redo = rd; keepRedo = true; render(); };
  $('next').onclick = () => { cancelVariant(); const m = redo.length ? redo.pop() : bestSan; if (m) path.push(m); keepRedo = true; render(); };
  $('reset').onclick = () => { cancelVariant(); path = []; render(); };
  $('flip').onclick = () => { orientation = orientation === 'w' ? 'b' : 'w'; render(); };
  fillVariants();
  if (params.path) render(); else playIntro();
  return () => { cancelVariant(); clearTimeout(timer); app.pickOpening = null; };
}
