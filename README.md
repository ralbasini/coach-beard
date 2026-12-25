# Coach Beard

An opening trainer for my own repertoire. It runs entirely in the browser (phone or desktop), so hosting costs nothing.

- **Train**: play your side against the book. The opponent's moves are chosen at random, weighted towards lines that are due and lines you actually face. Spaced repetition per position. Every move has a theory note.
- **Theory**: walk the repertoire tree, with the plan for each line.
- **Custom**: syncs your last 3 months of chess.com games and turns the places where you left your book into targeted exercises, plus a list of opponent moves you have no answer for.
- **My games**: pulls your public chess.com games (the API allows browser requests, no server needed), shows where you leave your book and which opponent moves you have no answer to.
- **Repertoire**: the whole repertoire is a text file you can edit in the app. Format is documented on the page.

## Repertoire

`src/repertoire.txt` is the starting point. It was built from an analysis of ~1,300 games. The theory comments are starter notes written from general opening knowledge: check them against a book or an engine and edit them.

## Engine analysis

Custom and Theory can run **Stockfish 19 (lite, single-threaded WebAssembly)** inside a Web Worker on your own device. It needs no server and no special headers, so it works on static hosting and on phones. Results are cached in `localStorage`. The engine files are copied from the `stockfish` npm package to `public/engine/` by `npm run dev` and `npm run build` (they are not committed).

Stockfish is licensed under the GPL-3.0. If the site is published, its source should be published too, which a public repository does.

## Develop

```
npm install
npm run dev      # local server
npm test         # checks that every line in the repertoire is legal
npm run build
```

## Hosting (free)

A Cloudflare Worker serves the build at `ralbasini.ch/coach-beard`, publicly (the rest of the site is behind a login). The workflow in `.github/workflows/deploy.yml` builds and deploys on every push to `main`, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

## Data and privacy

Progress, the repertoire edits and the synced games summary are stored in the browser's `localStorage` on each device. Use **Repertoire > Backup progress** to move progress between phone and desktop. Nothing is sent to any server other than chess.com's public API when you press Sync.

If automatic sync between devices is wanted later, a Cloudflare Worker with a KV namespace (free tier) can hold the same JSON blob. It is not needed for the app to work.
