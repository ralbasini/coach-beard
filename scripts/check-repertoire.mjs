// Validates src/repertoire.txt: every move legal, every header valid.
import fs from 'node:fs';

// Load parseText without Vite's "?raw" import so this runs in plain node.
const src = fs.readFileSync(new URL('../src/repertoire.js', import.meta.url), 'utf8')
  .replace(/import DEFAULT_TEXT[^\n]*\n/, 'const DEFAULT_TEXT = "";\n');
const tmp = new URL('./_repertoire.generated.mjs', import.meta.url);
fs.writeFileSync(tmp, src);
const { parseText } = await import(tmp.href);
fs.unlinkSync(tmp);
const text = fs.readFileSync(new URL('../src/repertoire.txt', import.meta.url), 'utf8');
const { openings, errors } = parseText(text);
for (const o of openings) {
  const nl = o.lines.length;
  console.log(`${o.name.padEnd(14)} ${o.color}  ${String(nl).padStart(2)} lines  ${String(o.nodes.size).padStart(3)} positions  ${o.userNodes} of yours`);
}
if (errors.length) { console.error('\nERRORS:\n' + errors.join('\n')); process.exit(1); }
console.log('\nAll lines legal.');
