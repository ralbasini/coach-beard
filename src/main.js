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

/** Land with the board at the top of the screen and the menus just above it, out of sight. */
function alignBoard() {
  const go = () => {
    const board = document.querySelector('#view .boardcol');
    if (board) board.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
  };
  requestAnimationFrame(go);
  setTimeout(go, 250); // once fonts and the board have settled
}

app.go = (tab, params) => {
  closeMenu();
  cleanup();
  current = tab;
  history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  cleanup = views[tab](document.getElementById('view'), app, params) || (() => {});
  alignBoard();
};
app.getEngine = () => (app.engine ||= new Engine());
app.reload = () => { app.rep = loadRepertoire(store.get('text')); };

document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => app.go(b.dataset.tab)));

/** Clicking Theory opens a list of your openings to choose from. */
let menu = null;
const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
function openMenu(anchor) {
  closeMenu();
  menu = document.createElement('div');
  menu.className = 'menu';
  menu.setAttribute('role', 'menu');
  for (const o of app.rep.openings) {
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitem');
    b.classList.toggle('on', o.id === app.currentOpening);
    b.innerHTML = `<i class="side ${o.color}"></i><span>${o.name}</span><small>${o.lines.length} lines</small>`;
    b.onclick = () => {
      closeMenu();
      if (current === 'explore' && app.pickOpening) app.pickOpening(o.id);
      else app.go('explore', { openingId: o.id });
    };
    menu.append(b);
  }
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.top = r.bottom + 6 + 'px';
  menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
}
const theoryTab = document.querySelector('nav button[data-tab="explore"]');
theoryTab.onclick = (e) => {
  e.stopPropagation();
  if (current !== 'explore') app.go('explore');
  if (menu) closeMenu(); else openMenu(theoryTab);
};
document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
window.addEventListener('resize', closeMenu);
app.go(current);
