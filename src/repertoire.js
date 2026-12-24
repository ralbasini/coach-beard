import { Chess } from 'chess.js';
import DEFAULT_TEXT from './repertoire.txt?raw';

export { DEFAULT_TEXT };

export const fenKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "1. e4 c6 {text} 2. d4" -> [{san:'e4',comment:''}, {san:'c6',comment:'text'}, ...] */
export function tokenize(str) {
  const out = [];
  const re = /\{([^}]*)\}|(\d+\.+)|([^\s{}]+)/g;
  let m;
  while ((m = re.exec(str))) {
    if (m[1] !== undefined) {
      if (out.length) out[out.length - 1].comment = (out[out.length - 1].comment + ' ' + m[1].trim()).trim();
    } else if (m[3]) {
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(m[3])) continue;
      out.push({ san: m[3], comment: '' });
    }
  }
  return out;
}

export function parseText(text) {
  const openings = [];
  const errors = [];
  let cur = null;
  let lastLine = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('//')) return;
    if (line.startsWith('#')) {
      const [name, col] = line.slice(1).split('|').map((s) => s.trim());
      if (col !== 'w' && col !== 'b') {
        errors.push(`Line ${i + 1}: header must look like "# Name | w" or "# Name | b"`);
        cur = null;
        return;
      }
      cur = { id: slug(name), name, color: col, lines: [], links: [], tips: [], posTips: new Map(), ideas: new Map() };
      openings.push(cur);
      lastLine = null;
      return;
    }
    if (line.startsWith('@')) {
      const [title, url] = line.slice(1).split('|').map((s) => s.trim());
      if (!cur) errors.push(`Line ${i + 1}: a "@ Title | url" link must come after an opening header`);
      else if (!/^https?:\/\//.test(url || '')) errors.push(`Line ${i + 1}: link needs a URL, as in "@ Title | https://..."`);
      else cur.links.push({ title, url });
      return;
    }
    if (line.startsWith('~')) {
      if (!cur) { errors.push(`Line ${i + 1}: an idea must come after an opening header`); return; }
      const parts = line.slice(1).split('|').map((x) => x.trim());
      if (parts.length !== 3 || !parts[0] || !parts[2]) { errors.push(`Line ${i + 1}: ideas look like "~ Title | moves (empty for the whole opening) | text"`); return; }
      const c = new Chess();
      for (const { san } of tokenize(parts[1])) {
        try { c.move(san); } catch { errors.push(`Line ${i + 1}: illegal move "${san}" in an idea`); return; }
      }
      const k = fenKey(c.fen());
      cur.ideas.set(k, [...(cur.ideas.get(k) || []), { title: parts[0], text: parts[2] }]);
      return;
    }
    if (line.startsWith('!')) {
      if (!cur) { errors.push(`Line ${i + 1}: a tip must come after an opening header`); return; }
      if (!line.startsWith('!@')) { cur.tips.push(line.slice(1).trim()); return; }
      const bar = line.indexOf('|');
      if (bar < 0) { errors.push(`Line ${i + 1}: position tips look like "!@ 1. e4 e5 | text"`); return; }
      const c = new Chess();
      let bad = false;
      for (const { san } of tokenize(line.slice(2, bar))) {
        try { c.move(san); } catch { errors.push(`Line ${i + 1}: illegal move "${san}" in a position tip`); bad = true; break; }
      }
      if (!bad) {
        const k = fenKey(c.fen());
        cur.posTips.set(k, [...(cur.posTips.get(k) || []), line.slice(bar + 1).trim()]);
      }
      return;
    }
    if (line.startsWith('>')) {
      if (lastLine) lastLine.summary = (lastLine.summary + ' ' + line.slice(1).trim()).trim();
      else errors.push(`Line ${i + 1}: a "> summary" must follow a line`);
      return;
    }
    if (!cur) {
      errors.push(`Line ${i + 1}: line found before any "# Opening | w/b" header`);
      return;
    }
    const idx = line.indexOf(':');
    if (idx < 1) {
      errors.push(`Line ${i + 1}: expected "Name: moves"`);
      return;
    }
    lastLine = { name: line.slice(0, idx).trim(), moves: tokenize(line.slice(idx + 1)), summary: '', src: i + 1 };
    cur.lines.push(lastLine);
  });
  for (const o of openings) buildGraph(o, errors);
  return { openings, errors };
}

function buildGraph(opening, errors) {
  const nodes = new Map();
  const mk = (chess) => {
    const key = fenKey(chess.fen());
    let n = nodes.get(key);
    if (!n) {
      n = { key, fen: chess.fen(), turn: chess.turn(), moves: new Map(), ply: chess.history().length, path: chess.history() };
      nodes.set(key, n);
    }
    return n;
  };
  const start = new Chess();
  opening.root = mk(start);
  for (const line of opening.lines) {
    const c = new Chess();
    let node = mk(c);
    for (const { san, comment } of line.moves) {
      let mv;
      try {
        mv = c.move(san);
      } catch {
        errors.push(`${opening.name} / "${line.name}" (line ${line.src}): illegal move "${san}" after ${c.history().join(' ') || 'the start'}`);
        break;
      }
      const next = mk(c);
      let e = node.moves.get(mv.san);
      if (!e) {
        e = { san: mv.san, from: mv.from, to: mv.to, next: next.key, lines: new Set(), comments: new Set() };
        node.moves.set(mv.san, e);
      }
      e.lines.add(line.name);
      if (comment) e.comments.add(comment);
      node = next;
    }
  }
  opening.nodes = nodes;
  opening.userNodes = [...nodes.values()].filter((n) => n.turn === opening.color && n.moves.size > 0).length;
}

export function loadRepertoire(customText) {
  if (customText) {
    const r = parseText(customText);
    if (!r.errors.length) return { ...r, custom: true };
  }
  return { ...parseText(DEFAULT_TEXT), custom: false };
}

/** Position keys visited by a list of moves, starting with the start position. */
export function visitedKeys(sans) {
  const c = new Chess();
  const out = [fenKey(c.fen())];
  for (const s of sans) {
    try { c.move(s); } catch { break; }
    out.push(fenKey(c.fen()));
  }
  return out;
}

/** The ideas that apply along a path, from the whole opening down to the most specific variation. */
export function ideasFor(opening, keys) {
  const out = [];
  for (const k of keys) for (const idea of opening.ideas.get(k) || []) out.push(idea);
  return out;
}

/** [ 'e4','c6','d4' ] -> "1.e4 c6 2.d4" */
export function fmtMoves(sans) {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ');
}
