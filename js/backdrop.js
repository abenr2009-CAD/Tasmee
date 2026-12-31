// Faded mushaf pages drifting behind the app.
import { quran, arabicNumber } from './quran.js';
import { $, el } from './dom.js';

const COUNT = 12, KEY = 'tasmee-backdrop-paused';
let shownSurahs = null;

/** Draws pages, keeping surahs being tested off them so the background never gives an answer away. */
export function drawBackdrop(avoid = new Set()) {
  if (shownSurahs && ![...avoid].some(n => shownSurahs.has(n))) return;
  const pages = new Map();
  for (const a of quran.ayahs) { if (!pages.has(a.page)) pages.set(a.page, []); pages.get(a.page).push(a); }
  const all = [...pages.keys()].filter(p => p > 2 && p < 582);
  const free = all.filter(p => !pages.get(p).some(a => avoid.has(a.surah)));
  if (free.length < COUNT && shownSurahs) return; // nearly everything is being tested
  const pool = free.length >= COUNT ? free : all;
  const start = Math.floor(Math.random() * (pool.length - COUNT + 1));
  const chosen = pool.slice(start, start + COUNT);
  shownSurahs = new Set(chosen.flatMap(p => pages.get(p).map(a => a.surah)));
  const set = () => el('div', { className: 'leaves' }, ...chosen.map(p => el('div', { className: 'leaf quran', lang: 'ar', dir: 'rtl' },
    pages.get(p).map(a => `${a.text} ﴿${arabicNumber(a.n)}﴾`).join(' '))));
  $('#backdrop').replaceChildren(el('div', { className: 'drift' }, set(), set())); // two copies make the loop seamless
}

export function setupBackdrop() {
  let paused = false;
  try { paused = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }
  const b = $('#still');
  const apply = () => { $('#backdrop').classList.toggle('paused', paused); b.textContent = paused ? '▶' : '❚❚'; b.ariaLabel = b.title = paused ? 'Move the background' : 'Pause the background'; };
  b.onclick = () => { paused = !paused; try { localStorage.setItem(KEY, paused ? '1' : '0'); } catch { /* storage blocked */ } apply(); };
  b.hidden = false;
  apply(); drawBackdrop();
}
