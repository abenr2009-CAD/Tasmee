import { quran, wordsOf, isUnique, refOf } from './quran.js';
import { addTest, addMiss } from './store.js';
import { drawBackdrop } from './backdrop.js';
import { $, el, arabic } from './dom.js';

const LENGTH = 10;
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plainOf = a => a.plain.join(' ');
const nextOf = a => quran.surahs[a.surah - 1].ayahs[a.n];

// Collects distinct wrong answers, drawing from the nearest pool first.
function distractors(pools, keyOf, answerKey) {
  const seen = new Set([answerKey]), out = [];
  for (const pool of pools) for (const x of shuffle([...pool])) {
    if (out.length === 3) return out;
    if (!seen.has(keyOf(x))) { seen.add(keyOf(x)); out.push(x); }
  }
  return out;
}

const KINDS = {
  next: {
    title: 'What comes next?', about: 'See an ayah and choose the one that follows it.',
    make(scope) {
      const a = pick(scope.filter(x => nextOf(x) && isUnique(x))); if (!a) return null;
      const right = nextOf(a), near = quran.surahs[a.surah - 1].ayahs;
      const wrong = distractors([near.filter(x => Math.abs(x.n - a.n) < 12 && x !== a), near.filter(x => x !== a), scope, quran.ayahs], plainOf, plainOf(right));
      return { ayah: a, ask: 'Which ayah comes next?', prompt: [a.text], right: right.text, options: [right, ...wrong].map(x => x.text), miss: right };
    },
  },
  gap: {
    title: 'Missing word', about: 'Fill the gap in an ayah.',
    make(scope) {
      const a = pick(scope.filter(x => wordsOf(x).length >= 4)); if (!a) return null;
      const ws = wordsOf(a), long = ws.filter(w => w.plain.length >= 3 && !w.opener), w = pick(long.length ? long : ws);
      const pool = xs => xs.flatMap(wordsOf).filter(x => x.plain.length >= 3 && !x.opener);
      const near = quran.surahs[a.surah - 1].ayahs.filter(x => Math.abs(x.n - a.n) < 15);
      const wrong = distractors([pool(near), pool(shuffle([...scope]).slice(0, 40)), pool(quran.ayahs.slice(-60))], x => x.plain, w.plain);
      const k = ws.indexOf(w), text = xs => xs.map(x => x.show).join(' ');
      return { ayah: a, ask: 'Which word is missing?', prompt: [text(ws.slice(0, k)), null, text(ws.slice(k + 1))], right: w.show, options: [w, ...wrong].map(x => x.show), miss: a };
    },
  },
  surah: {
    title: 'Name the surah', about: 'Read an ayah and say where it is from.',
    make(scope) {
      const a = pick(scope.filter(x => isUnique(x) && x.plain.length >= 3)); if (!a) return null;
      const own = quran.surahs[a.surah - 1], inScope = [...new Set(scope.map(x => x.surah))].map(n => quran.surahs[n - 1]);
      const wrong = distractors([inScope, quran.surahs.filter(s => Math.abs(s.n - own.n) < 8), quran.surahs], s => s.n, own.n);
      return { ayah: a, ask: 'Which surah is this from?', prompt: [a.text], right: own.en, options: [own, ...wrong].map(s => s.en), latin: true, hideRef: true, miss: a };
    },
  },
};

// ---- what to be tested on: any mix of juz and surahs ----
const KEY = 'tasmee-scope-v1';
const scope = { juz: new Set([30]), surah: new Set() };
let rounds = 5;
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved) { scope.juz = new Set(saved.juz); scope.surah = new Set(saved.surah); rounds = saved.rounds || 5; }
} catch { /* first visit, or storage blocked */ }
const saveScope = () => { try { localStorage.setItem(KEY, JSON.stringify({ juz: [...scope.juz], surah: [...scope.surah], rounds })); } catch { /* storage blocked */ } };
const scopeAyahs = () => quran.ayahs.filter(a => scope.juz.has(a.juz) || scope.surah.has(a.surah));

function scopeName() {
  if (scope.juz.size === 30 || scope.surah.size === 114) return 'The whole Quran';
  const sorted = set => [...set].sort((x, y) => x - y);
  const names = [...(scope.juz.size ? [`Juz ${sorted(scope.juz).join(', ')}`] : []), ...sorted(scope.surah).map(n => quran.surahs[n - 1].en)];
  return names.length > 6 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : names.join(', ') || 'Nothing chosen yet';
}

// Places for the recitation test. Each has a following ayah that is also in the selection.
function places(ayahs) {
  const ids = new Set(ayahs.map(a => a.id));
  const able = ayahs.filter(a => nextOf(a) && ids.has(nextOf(a).id)), clear = able.filter(isUnique);
  return { list: clear.length ? clear : able, ids };
}
// One random place from each equal stretch of the selection, so the rounds cover all of it.
function spread(list, n) {
  return shuffle(Array.from({ length: n }, (_, i) => {
    const lo = Math.floor(i * list.length / n), hi = Math.floor((i + 1) * list.length / n);
    return list[lo + Math.floor(Math.random() * (hi - lo))];
  }));
}

export function setupQuiz(openPassage) {
  const box = (kind, n, label) => el('label', { className: 'pick' }, el('input', { type: 'checkbox', checked: scope[kind].has(n), onchange: e => { scope[kind][e.target.checked ? 'add' : 'delete'](n); changed(); } }), el('span', { textContent: label }));
  function drawPicker() {
    $('#juz-list').replaceChildren(...Array.from({ length: 30 }, (_, i) => box('juz', i + 1, i + 1)));
    $('#surah-list').replaceChildren(...quran.surahs.map(s => box('surah', s.n, `${s.n}. ${s.en}`)));
    $('#surah-filter').value = '';
  }
  function changed() { saveScope(); menu(); }
  const setAll = on => { scope.juz = new Set(on ? Array.from({ length: 30 }, (_, i) => i + 1) : []); scope.surah.clear(); drawPicker(); changed(); };
  $('#scope-all').onclick = () => setAll(true);
  $('#scope-none').onclick = () => setAll(false);
  const plainName = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  $('#surah-filter').oninput = e => [...$('#surah-list').children].forEach((n, i) => { n.hidden = !plainName(`${i + 1}${quran.surahs[i].en}`).includes(plainName(e.target.value)); });

  function menu() {
    $('#picker').hidden = false;
    $('#scope-name').textContent = scopeName();
    const ayahs = scopeAyahs();
    if (!ayahs.length) return $('#quiz').replaceChildren(el('p', { textContent: 'Choose at least one juz or surah to start a test.' }));
    const most = Math.min(places(ayahs).list.length, 100);
    const count = el('input', { type: 'number', id: 'rounds', min: 1, max: most, value: Math.min(rounds, most), inputMode: 'numeric' });
    $('#quiz').replaceChildren(el('div', { className: 'tests' },
      el('form', { className: 'test main', noValidate: true, onsubmit: e => {
        e.preventDefault();
        rounds = Math.min(most, Math.max(1, Math.round(+count.value) || 1)); saveScope();
        exam(rounds);
      } },
        el('strong', { textContent: 'Continue the recitation' }),
        el('span', { textContent: 'You are given one ayah from a random place. Recite the ayahs that follow from memory, as you would for a teacher.' }),
        el('div', { className: 'row' }, el('label', { htmlFor: 'rounds', textContent: 'How many times?' }), count, el('span', { textContent: `Up to ${most}, spread across your selection` }), el('button', { type: 'submit', textContent: 'Start test' }))),
      ...Object.values(KINDS).map(k => el('button', { type: 'button', className: 'test', onclick: () => start(k) }, el('strong', { textContent: k.title }), el('span', { textContent: k.about })))));
  }

  function exam(n) {
    const { list, ids } = places(scopeAyahs()), chosen = spread(list, n), results = [];
    const go = k => {
      const a = chosen[k];
      let to = a.n + 1;
      while (to < a.n + 3 && ids.has(quran.surahs[a.surah - 1].ayahs[to]?.id)) to++;
      openPassage(a.surah, a.n, to, 1, {
        k: k + 1, n,
        next(result) { results.push(result); k + 1 < n ? go(k + 1) : examDone(results); },
        leave() { menu(); location.hash = 'test'; },
      });
    };
    go(0);
  }

  function examDone(results) {
    const clean = results.filter(r => !r.bad).length;
    const average = Math.round(results.reduce((t, r) => t + r.accuracy, 0) / results.length);
    addTest({ title: 'Continue the recitation', right: clean, total: results.length });
    const last = results.at(-1); openPassage(last.ayah.surah, last.ayah.n, last.to); // leaves test mode on the Recite screen
    $('#picker').hidden = true;
    $('#quiz').replaceChildren(
      el('p', { className: 'score', textContent: `${average}%` }),
      el('p', { textContent: `${clean} of ${results.length} recited with no mistakes` }),
      el('ul', { className: 'list' }, ...results.map(r => el('li', {},
        el('span', { textContent: `${refOf(r.ayah)} to ${r.to}` }),
        el('span', { className: 'muted', textContent: r.bad ? `${r.accuracy}%, ${r.bad} to review` : 'No mistakes' }),
        r.bad ? el('button', { type: 'button', textContent: 'Practise', onclick: () => openPassage(r.ayah.surah, r.ayah.n, r.to) }) : ''))),
      el('div', { className: 'row' }, el('button', { type: 'button', className: 'primary', textContent: 'Take it again', onclick: () => exam(results.length) }), el('button', { type: 'button', textContent: 'All tests', onclick: menu })));
    location.hash = 'test';
  }

  function start(kind) {
    $('#picker').hidden = true;
    const scope = scopeAyahs(), qs = [], used = new Set();
    for (let tries = 0; qs.length < LENGTH && tries < 200; tries++) {
      const q = kind.make(scope);
      if (!q) break;
      const key = q.ayah.id + q.right;
      if (!used.has(key)) { used.add(key); q.options = shuffle(q.options); qs.push(q); }
    }
    if (!qs.length) return $('#quiz').replaceChildren(el('p', { textContent: 'This choice is too short for that test. Pick a larger part of the Quran.' }), el('button', { type: 'button', textContent: 'All tests', onclick: menu }));
    drawBackdrop(new Set(scope.map(a => a.surah)));
    ask(kind, qs, 0, []);
  }

  function ask(kind, qs, k, missed) {
    const q = qs[k], after = el('div', { className: 'after', 'aria-live': 'polite' });
    const buttons = q.options.map(o => el('button', { type: 'button', className: `option ${q.latin ? '' : 'quran'}`, lang: q.latin ? 'en' : 'ar', dir: q.latin ? 'ltr' : 'rtl', textContent: o, onclick: e => {
      const right = o === q.right;
      buttons.forEach(b => { b.disabled = true; if (b.textContent === q.right) b.classList.add('right'); });
      if (!right) { e.currentTarget.classList.add('chosen-wrong'); missed.push(q); addMiss(`${q.miss.surah}:${q.miss.n}`); }
      const go = el('button', { type: 'button', className: 'primary', textContent: k + 1 < qs.length ? 'Next question' : 'See result', onclick: () => (k + 1 < qs.length ? ask(kind, qs, k + 1, missed) : done(kind, qs, missed)) });
      after.replaceChildren(el('p', { textContent: `${right ? 'Correct.' : 'Not this one. The right answer is marked.'} ${refOf(q.ayah)}` }), go);
      go.focus();
    } }));
    const prompt = el('p', { className: 'prompt quran', lang: 'ar', dir: 'rtl' }, ...q.prompt.flatMap(t => t === null ? [' ', el('span', { className: 'gap', 'aria-label': 'missing word' }), ' '] : [t]));
    $('#quiz').replaceChildren(
      el('div', { className: 'quiz-top' }, el('span', { textContent: `Question ${k + 1} of ${qs.length}` }), el('button', { type: 'button', className: 'quiet', textContent: 'Leave test', onclick: menu })),
      el('h2', { textContent: q.ask }), q.hideRef ? '' : el('p', { className: 'muted', textContent: refOf(q.ayah) }),
      prompt, el('div', { className: `options ${q.latin || q.prompt.length > 1 ? 'two' : ''}` }, ...buttons), after);
  }

  function done(kind, qs, missed) {
    addTest({ title: kind.title, right: qs.length - missed.length, total: qs.length });
    $('#quiz').replaceChildren(
      el('p', { className: 'score', textContent: `${qs.length - missed.length} of ${qs.length}` }),
      missed.length ? el('h2', { textContent: 'Go over these' }) : el('p', { textContent: 'Every answer was right. Ma sha Allah.' }),
      el('ul', { className: 'list' }, ...missed.map(q => el('li', {}, arabic(q.miss.text), el('button', { type: 'button', textContent: `Recite ${refOf(q.miss)}`, onclick: () => openPassage(q.miss.surah, q.miss.n, q.miss.n) })))),
      el('div', { className: 'row' }, el('button', { type: 'button', className: 'primary', textContent: 'Take it again', onclick: () => start(kind) }), el('button', { type: 'button', textContent: 'All tests', onclick: menu })));
  }
  drawPicker();
  menu();
}
