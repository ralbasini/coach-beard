import { Chess } from 'chess.js';
import { store } from './store.js';
import { fenKey } from './repertoire.js';

/**
 * Stockfish (lite, single-threaded WebAssembly) running in a Web Worker.
 * Everything happens on the user's device; nothing is sent anywhere.
 */
export function browserSpawn(onLine) {
  const url = new URL('engine/stockfish-19-lite-single.js', document.baseURI).href;
  const w = new Worker(url);
  w.onmessage = (e) => onLine(typeof e.data === 'string' ? e.data : String(e.data));
  w.onerror = (e) => onLine('#error ' + (e.message || 'the engine failed to load'));
  return { send: (c) => w.postMessage(c), stop: () => w.terminate() };
}

const MATE = 10000;

export class Engine {
  constructor(spawn = browserSpawn) {
    this.spawn = spawn;
    this.listeners = new Set();
    this.chain = Promise.resolve();
    this.starting = null;
    this.proc = null;
  }

  start() {
    if (this.starting) return this.starting;
    this.starting = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The engine did not start')), 30000);
      const fail = (e) => { clearTimeout(timer); this.starting = null; reject(e); };
      const onLine = (l) => {
        if (l.startsWith('#error')) fail(new Error(l.slice(7)));
        else if (l === 'uciok') {
          // Defer: replying from inside the engine's own output callback is fragile.
          setTimeout(() => {
            this.proc.send('setoption name Hash value 32');
            this.proc.send('isready');
          }, 0);
        } else if (l === 'readyok') { clearTimeout(timer); resolve(); }
        else for (const f of [...this.listeners]) f(l);
      };
      try { this.proc = this.spawn(onLine); } catch (e) { return fail(e); }
      this.proc.send('uci');
    });
    return this.starting;
  }

  /** Evaluate a FEN. Scores are centipawns from White's point of view. Cached on the device. */
  evaluate(fen, depth = 14, stale = null) {
    const key = fenKey(fen) + '|' + depth;
    const cache = store.get('evals', {});
    if (cache[key]) return Promise.resolve(cache[key]);
    const run = async () => {
      if (stale && stale()) return null; // the user already moved on
      await this.start();
      const chess = new Chess(fen);
      if (chess.isGameOver()) {
        const r = { cp: chess.isCheckmate() ? (chess.turn() === 'w' ? -MATE : MATE) : 0, best: null, depth: 0 };
        return r;
      }
      const sign = chess.turn() === 'w' ? 1 : -1;
      const result = await new Promise((resolve) => {
        let last = null;
        const on = (l) => {
          if (l.startsWith('info') && / pv /.test(l) && !/ (lowerbound|upperbound) /.test(l)) {
            const m = /score (cp|mate) (-?\d+)/.exec(l);
            const pv = / pv (\S+)/.exec(l);
            const d = /depth (\d+)/.exec(l);
            if (m && pv) last = { kind: m[1], v: +m[2], pv: pv[1], depth: d ? +d[1] : 0 };
          } else if (l.startsWith('bestmove')) {
            this.listeners.delete(on);
            resolve(last);
          }
        };
        this.listeners.add(on);
        this.proc.send('position fen ' + fen);
        this.proc.send('go depth ' + depth);
      });
      if (!result) return { cp: 0, best: null, depth: 0 };
      const cpSide = result.kind === 'cp' ? result.v : result.v > 0 ? MATE - result.v : -MATE - result.v;
      let best = null;
      try { best = chess.move({ from: result.pv.slice(0, 2), to: result.pv.slice(2, 4), promotion: result.pv[4] }).san; } catch { /* ignore */ }
      return { cp: sign * cpSide, mate: result.kind === 'mate' ? sign * result.v : null, best, depth: result.depth };
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p.then((r) => {
      if (!r) return null;
      const c = store.get('evals', {});
      c[key] = r;
      store.set('evals', c);
      return r;
    });
  }

  stop() { if (this.proc) this.proc.stop(); this.starting = null; this.proc = null; this.listeners.clear(); }
}

/** "+0.35", "-1.2", "#3" */
export function fmtEval(r) {
  if (r.mate !== null && r.mate !== undefined) return (r.mate > 0 ? '+#' : '-#') + Math.abs(r.mate);
  const p = r.cp / 100;
  return (p > 0 ? '+' : '') + p.toFixed(2);
}

export const verdict = (lossCp) => (lossCp <= 30 ? 'fine' : lossCp <= 100 ? 'inaccuracy' : lossCp <= 250 ? 'mistake' : 'blunder');

/**
 * For one position where you left the book: how good is each move you played, each book move,
 * and the engine's own favourite? Loss is measured in centipawns from your side's point of view.
 */
export async function analyzePosition(engine, p, depth = 14) {
  const parent = new Chess();
  p.path.forEach((s) => parent.move(s));
  const pov = p.o.color === 'w' ? 1 : -1;
  const top = await engine.evaluate(parent.fen(), depth);
  const sans = new Set([...p.played.map((x) => x.san), ...p.node.moves.keys()]);
  if (top.best) sans.add(top.best);
  const scores = {};
  for (const san of sans) {
    const c = new Chess(parent.fen());
    try { c.move(san); } catch { continue; }
    scores[san] = pov * (await engine.evaluate(c.fen(), depth)).cp;
  }
  const ref = Math.max(...Object.values(scores));
  const loss = (san) => Math.max(0, ref - scores[san]);
  return {
    depth,
    best: top.best,
    ref,
    played: Object.fromEntries(p.played.filter((x) => x.san in scores).map((x) => [x.san, { cp: scores[x.san], loss: loss(x.san) }])),
    book: Object.fromEntries([...p.node.moves.keys()].filter((s) => s in scores).map((s) => [s, { cp: scores[s], loss: loss(s) }])),
  };
}
