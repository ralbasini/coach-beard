import './style.css';
import { loadRepertoire } from './repertoire.js';
import { store } from './store.js';
import { Engine } from './engine.js';
import { mountDrill } from './drill.js';
import { mountExplore } from './explore.js';
import { mountGames } from './games.js';
import { mountCustom } from './custom.js';
import { mountEditor } from './editor.js';

const views = { drill: mountDrill, explore: mountExplore, custom: mountCustom, games: mountGames, edit: mountEditor };
const app = { rep: loadRepertoire(store.get('text')) };
let cleanup = () => {};
let current = location.hash.slice(1) in views ? location.hash.slice(1) : 'drill';

app.go = (tab, params) => {
  cleanup();
  current = tab;
  history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  cleanup = views[tab](document.getElementById('view'), app, params) || (() => {});
};
app.getEngine = () => (app.engine ||= new Engine());
app.reload = () => { app.rep = loadRepertoire(store.get('text')); };

document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => app.go(b.dataset.tab)));
app.go(current);
