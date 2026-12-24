import { Chess } from 'chess.js';

const GLYPH = { k: '\u265A', q: '\u265B', r: '\u265C', b: '\u265D', n: '\u265E', p: '\u265F\uFE0E' };
const FILES = 'abcdefgh';

/**
 * Touch and mouse board. Drag a piece, or tap a piece and then tap the target square.
 * onMove(from, to) is called for any legal move; the caller decides what to do.
 */
export class Board {
  constructor(el, { onMove } = {}) {
    this.el = el;
    this.onMove = onMove || (() => {});
    this.chess = new Chess();
    this.orientation = 'w';
    this.interactive = true;
    this.selected = null;
    this.last = null;
    this.hint = null;
    this.el.classList.add('board');
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  set(chess, opts = {}) {
    this.chess = chess;
    Object.assign(this, opts);
    this.render();
  }

  squareAt(x, y) {
    const t = document.elementFromPoint(x, y);
    const s = t && t.closest && t.closest('.sq');
    return s && this.el.contains(s) ? s.dataset.sq : null;
  }

  down(e) {
    if (!this.interactive) return;
    const sq = this.squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (this.selected && this.selected !== sq && this.targets().includes(sq)) {
      this.try(this.selected, sq);
      return;
    }
    const p = this.chess.get(sq);
    if (!p || p.color !== this.chess.turn()) {
      this.selected = null;
      this.render();
      return;
    }
    e.preventDefault();
    const was = this.selected === sq;
    this.selected = sq;
    this.render();
    const ghost = document.createElement('div');
    ghost.className = `ghost piece ${p.color}`;
    ghost.textContent = GLYPH[p.type];
    const size = this.el.getBoundingClientRect().width / 8;
    ghost.style.width = ghost.style.height = ghost.style.fontSize = '';
    ghost.style.setProperty('--s', size + 'px');
    document.body.appendChild(ghost);
    let moved = false;
    const place = (ev) => {
      ghost.style.left = ev.clientX + 'px';
      ghost.style.top = ev.clientY + 'px';
    };
    place(e);
    const mv = (ev) => {
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 5) moved = true;
      if (moved) {
        this.el.querySelector(`[data-sq="${sq}"] .piece`)?.classList.add('lifted');
        place(ev);
      }
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      ghost.remove();
      const to = this.squareAt(ev.clientX, ev.clientY);
      if (moved && to && to !== sq && this.targets().includes(to)) this.try(sq, to);
      else if (!moved && was) { this.selected = null; this.render(); }
      else this.render();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  targets() {
    return this.selected ? this.chess.moves({ square: this.selected, verbose: true }).map((m) => m.to) : [];
  }

  try(from, to) {
    this.selected = null;
    this.onMove(from, to);
    this.render();
  }

  flash(cls) {
    this.el.classList.remove('shake', 'good');
    void this.el.offsetWidth;
    this.el.classList.add(cls);
  }

  /** Slide a ghost of the piece from `from` to `to` once, without playing the move. */
  preview(from, to) {
    this.clearPreview();
    const piece = this.chess.get(from);
    if (!piece) return;
    const moves = [{ from, to, piece }];
    if (piece.type === 'k' && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2) {
      const rank = from[1];
      const short = to[0] === 'g';
      moves.push({ from: (short ? 'h' : 'a') + rank, to: (short ? 'f' : 'd') + rank, piece: { type: 'r', color: piece.color } });
    }
    const flip = this.orientation === 'b';
    const pos = (d, sq) => {
      const f = FILES.indexOf(sq[0]);
      const r = +sq[1] - 1;
      d.style.left = (flip ? 7 - f : f) * 12.5 + '%';
      d.style.top = (flip ? r : 7 - r) * 12.5 + '%';
    };
    const items = moves.map((m) => {
      const d = document.createElement('div');
      d.className = 'pv';
      const s = document.createElement('span');
      s.className = `piece ${m.piece.color}`;
      s.textContent = GLYPH[m.piece.type];
      d.append(s);
      this.el.append(d);
      this.el.querySelector(`[data-sq="${m.from}"] .piece`)?.classList.add('lifted');
      return { d, m };
    });
    this.el.querySelector(`[data-sq="${to}"]`)?.classList.add('prev');
    const cycle = () => {
      for (const { d, m } of items) {
        d.style.transition = 'none';
        pos(d, m.from);
        void d.offsetWidth;
        d.style.transition = 'left .28s ease-out, top .28s ease-out';
        pos(d, m.to);
      }
    };
    cycle(); // plays once; the ghost then rests on the target square until the mouse leaves
  }

  clearPreview() {
    clearInterval(this.pvTimer);
    this.pvTimer = null;
    this.el.querySelectorAll('.pv').forEach((n) => n.remove());
    this.el.querySelectorAll('.lifted').forEach((n) => n.classList.remove('lifted'));
    this.el.querySelectorAll('.prev').forEach((n) => n.classList.remove('prev'));
  }

  render() {
    this.clearPreview();
    const flip = this.orientation === 'b';
    const targets = this.targets();
    const frag = document.createDocumentFragment();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const file = flip ? 7 - c : c;
        const rank = flip ? r : 7 - r;
        const sq = FILES[file] + (rank + 1);
        const d = document.createElement('div');
        d.className = 'sq ' + ((file + rank) % 2 ? 'light' : 'dark');
        d.dataset.sq = sq;
        if (this.selected === sq) d.classList.add('sel');
        if (this.last && (this.last.from === sq || this.last.to === sq)) d.classList.add('last');
        if (this.hint === sq) d.classList.add('hint');
        if (targets.includes(sq)) d.classList.add(this.chess.get(sq) ? 'cap' : 'dot');
        const p = this.chess.get(sq);
        if (p) {
          const s = document.createElement('span');
          s.className = `piece ${p.color}`;
          s.textContent = GLYPH[p.type];
          d.appendChild(s);
        }
        if (c === 0) d.insertAdjacentHTML('beforeend', `<i class="rk">${rank + 1}</i>`);
        if (r === 7) d.insertAdjacentHTML('beforeend', `<i class="fl">${FILES[file]}</i>`);
        frag.appendChild(d);
      }
    }
    this.el.replaceChildren(frag);
  }
}
