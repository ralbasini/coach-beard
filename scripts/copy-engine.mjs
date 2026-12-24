// Copies the Stockfish lite single-threaded build into public/engine so Vite serves it as static files.
import fs from 'node:fs';
const from = new URL('../node_modules/stockfish/bin/', import.meta.url);
const to = new URL('../public/engine/', import.meta.url);
fs.mkdirSync(to, { recursive: true });
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) fs.copyFileSync(new URL(f, from), new URL(f, to));
console.log('Stockfish engine copied to public/engine');
