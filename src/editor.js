import { DEFAULT_TEXT, parseText } from './repertoire.js';
import { store } from './store.js';
import { resetProgress } from './srs.js';

export function mountEditor(root, app) {
  root.innerHTML = `
    <div class="page">
      <h2>Repertoire</h2>
      <p class="muted">One line per variation: <code>Name: 1. e4 c6 {theory comment} 2. d4 d5</code>. Add <code>&gt; plan summary</code> on the next line. Headers look like <code># Caro-Kann | b</code> (b = you play Black). Transpositions merge automatically.</p>
      <textarea id="text" spellcheck="false"></textarea>
      <div id="msg" class="status"></div>
      <div class="buttons">
        <button id="save" class="primary">Save and check</button>
        <button id="defaults">Restore default</button>
        <button id="export">Backup progress</button>
        <button id="import">Restore backup</button>
        <button id="wipe" class="danger">Reset progress</button>
      </div>
      <input type="file" id="file" accept="application/json" hidden />
    </div>`;
  const $ = (id) => root.querySelector('#' + id);
  $('text').value = store.get('text') || DEFAULT_TEXT;
  const msg = (t, c) => { $('msg').textContent = t; $('msg').className = 'status ' + c; };

  $('save').onclick = () => {
    const { errors } = parseText($('text').value);
    if (errors.length) return msg(errors.slice(0, 8).join('\n'), 'bad');
    store.set('text', $('text').value === DEFAULT_TEXT ? '' : $('text').value);
    app.reload();
    msg('Saved. Every line is legal.', 'good');
  };
  $('defaults').onclick = () => {
    if (!confirm('Replace your repertoire with the default one?')) return;
    $('text').value = DEFAULT_TEXT;
    store.set('text', '');
    app.reload();
    msg('Default restored.', 'good');
  };
  $('export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([store.exportAll()], { type: 'application/json' }));
    a.download = 'coach-beard-backup.json';
    a.click();
  };
  $('import').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    try { store.importAll(await e.target.files[0].text()); location.reload(); }
    catch (err) { msg('Could not read the backup: ' + err.message, 'bad'); }
  };
  $('wipe').onclick = () => { if (confirm('Erase all training progress on this device?')) { resetProgress(); msg('Progress reset.', 'good'); } };
  return () => {};
}
