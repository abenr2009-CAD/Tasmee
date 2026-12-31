import { load, quran, tokens, refOf } from './quran.js';
import { setupRecite, openPassage, stopMic, stopAudio, hear } from './recite.js';
import { setupQuiz } from './quiz.js';
import { setupBackdrop } from './backdrop.js';
import { listen, speechSupported } from './speech.js';
import { progress, streak, weakest, clearAll, day } from './store.js';
import { $, el, arabic, toast } from './dom.js';

const VIEWS = ['recite', 'test', 'find', 'progress'];
let finder = null;
function show(view) {
  stopMic(); stopAudio(); finder?.stop();
  for (const v of VIEWS) {
    $(`#${v}`).hidden = v !== view;
    const link = $(`nav [href="#${v}"]`);
    if (v === view) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  if (view === 'progress') drawProgress();
  scrollTo(0, 0);
}
const route = () => show(VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'recite');
function recite(...passage) {
  openPassage(...passage);
  if ($('#recite').hidden) location.hash = 'recite';
}

// ---- find an ayah from a few words ----
let index;
function search(text) {
  const q = tokens(text);
  if (!index) {
    index = new Map();
    const add = (k, id) => { if (!index.has(k)) index.set(k, new Set()); index.get(k).add(id); };
    quran.ayahs.forEach((a, id) => a.plain.forEach((t, i) => { add(t, id); if (i) add(`${a.plain[i - 1]} ${t}`, id); }));
  }
  const score = new Map();
  const keys = new Set(q.flatMap((t, i) => (i ? [t, `${q[i - 1]} ${t}`] : [t])));
  for (const k of keys) {
    const ids = index.get(k); if (!ids) continue;
    const rare = Math.log(quran.ayahs.length / ids.size) * (k.includes(' ') ? 1.5 : 1);
    for (const id of ids) score.set(id, (score.get(id) || 0) + rare);
  }
  // Among equal matches, the shorter ayah is the closer one.
  return [...score].sort((a, b) => b[1] - a[1] || quran.ayahs[a[0]].plain.length - quran.ayahs[b[0]].plain.length).slice(0, 8).map(([id]) => quran.ayahs[id]);
}
function drawFound(text) {
  const found = search(text);
  $('#found').replaceChildren(...(found.length ? found.map(a => el('li', {}, arabic(a.text),
    el('button', { type: 'button', textContent: `Recite ${refOf(a)}`, onclick: () => recite(a.surah, a.n, quran.surahs[a.surah - 1].ayahs.length) })))
    : text.trim() ? [el('li', { textContent: 'No ayah matched. Try a few more words, in Arabic.' })] : []));
}
function setupFind() {
  $('#query').oninput = e => drawFound(e.target.value);
  $('#say').hidden = !speechSupported;
  $('#say').onclick = () => {
    if (finder) return finder.stop();
    let kept = '';
    $('#say').textContent = 'Stop listening';
    finder = listen({
      onResult(guesses, final) { const text = `${kept} ${guesses[0]}`.trim(); if (final) kept = text; $('#query').value = text; drawFound(text); },
      onState(state, error) { if (state === 'off') { finder = null; $('#say').textContent = 'Say it'; if (error) toast(error); } },
    });
  };
}

// ---- progress ----
function drawProgress() {
  const { sessions, tests } = progress();
  const box = $('#stats');
  if (!sessions.length && !tests.length) {
    return box.replaceChildren(el('p', { textContent: 'Nothing here yet. Recite a passage or take a test, and your results will appear here.' }), el('button', { type: 'button', className: 'primary', textContent: 'Start with Al-Fatihah', onclick: () => recite(1, 1, 7) }));
  }
  const words = sessions.reduce((t, s) => t + s.words, 0), bad = sessions.reduce((t, s) => t + s.mistakes, 0);
  const today = sessions.filter(s => day(s.at) === day()).reduce((t, s) => t + s.words, 0);
  const stat = (n, label) => el('div', {}, el('dd', { textContent: n }), el('dt', { textContent: label }));
  const weak = weakest(), n = streak();
  const history = [...sessions.map(s => ({ at: s.at, what: `${quran.surahs[s.surah - 1].en} ${s.from} to ${s.to}`, score: `${s.accuracy}%${s.mode === 'self' ? ', self-checked' : ''}` })),
    ...tests.map(t => ({ at: t.at, what: t.title, score: `${t.right} of ${t.total}` }))].sort((a, b) => b.at - a.at).slice(0, 20);
  box.replaceChildren(
    el('dl', { className: 'stats' }, stat(n, n === 1 ? 'day in a row' : 'days in a row'), stat(today.toLocaleString(), 'words recited today'), stat(words.toLocaleString(), 'words in total'), stat(words ? `${Math.round(100 * (words - bad) / words)}%` : 'None yet', 'accuracy')),
    el('h2', { textContent: 'Needs review' }),
    weak.length ? el('ul', { className: 'list' }, ...weak.map(w => { const [s, a] = w.key.split(':').map(Number), ayah = quran.surahs[s - 1].ayahs[a - 1];
      return el('li', {}, el('span', { textContent: refOf(ayah) }), el('button', { type: 'button', textContent: 'Practise', onclick: () => recite(s, a, a) })); }))
      : el('p', { textContent: 'No weak ayahs right now.' }),
    el('h2', { textContent: 'History' }),
    el('ul', { className: 'list' }, ...history.map(h => el('li', {}, el('span', { textContent: h.what }), el('span', { className: 'muted', textContent: `${h.score}, ${new Date(h.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` })))),
    el('button', { type: 'button', className: 'quiet', textContent: 'Clear my progress', onclick: () => { if (confirm('Clear all progress on this device? This cannot be undone.')) { clearAll(); drawProgress(); } } }));
}

async function boot() {
  $('#loading').hidden = false; $('#failed').hidden = true;
  try { await load(); } catch (e) {
    console.error(e); quran.surahs.length = quran.ayahs.length = 0; quran.counts.clear();
    $('#loading').hidden = true; $('#failed').hidden = false; return;
  }
  $('#loading').hidden = true; $('nav').hidden = false;
  setupBackdrop(); setupRecite(); setupQuiz(recite); setupFind();
  openPassage(1, 1, 7);
  addEventListener('hashchange', route); route();
  // With ?debug, speech can be simulated from the console: tasmee.hear(['...'], true)
  if (new URLSearchParams(location.search).has('debug')) window.tasmee = { hear, openPassage, search, quran };
}
$('#retry').onclick = boot;
boot();
