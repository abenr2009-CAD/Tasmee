import { quran, wordsOf, tokens, arabicNumber, audioUrl, translation, refOf } from './quran.js';
import { bestFollow } from './matcher.js';
import { listen, speechSupported } from './speech.js';
import { addSession } from './store.js';
import { drawBackdrop } from './backdrop.js';
import { $, el, arabic, toast } from './dom.js';

let S = null;       // the passage on screen
let mic = null;
let mode = speechSupported ? 'listen' : 'self';
let showAll = false;
let audio = null;
let finishTimer;

const BAD = new Set(['fixed', 'wrong', 'skip', 'hint', 'left']);
const LABEL = { fixed: 'Corrected yourself', wrong: 'Wrong word', skip: 'Skipped', hint: 'Needed a hint', left: 'Not recited' };

/**
 * lead: how many opening ayahs are given (shown) rather than recited.
 * exam: { k, n, next(result), leave() } when this passage is one round of a test.
 */
export function openPassage(surah, from, to, lead = 0, exam = null) {
  stopMic(); stopAudio();
  clearTimeout(finishTimer);
  const s = quran.surahs[surah - 1];
  const ayahs = s.ayahs.slice(from - 1, to);
  const words = [];
  ayahs.forEach((a, ai) => wordsOf(a).forEach((w, wi) => words.push({ ...w, ayah: a, first: wi === 0, state: ai < lead ? 'given' : '' })));
  S = { surah: s, from, to, lead, ayahs, words, exam, pos: words.findIndex(w => w.state !== 'given'), started: 0, finished: false };
  S.begin = S.pos;
  showAll = false;
  drawBackdrop(new Set([surah]));
  $('#surah').value = surah; fillAyahSelects(from, to);
  draw();
}

function fillAyahSelects(from, to) {
  const n = quran.surahs[$('#surah').value - 1].ayahs.length;
  const opts = () => Array.from({ length: n }, (_, i) => el('option', { value: i + 1, textContent: i + 1 }));
  $('#from').replaceChildren(...opts()); $('#to').replaceChildren(...opts());
  $('#from').value = from; $('#to').value = to;
}

function draw() {
  const { surah, ayahs, words } = S;
  const page = $('#page');
  const flow = el('div', { className: 'flow quran', lang: 'ar', dir: 'rtl' });
  let wi = 0;
  for (const a of ayahs) {
    for (; wi < words.length && words[wi].ayah === a; wi++) {
      words[wi].node = el('span', { className: 'w', textContent: words[wi].show });
      flow.append(words[wi].node, ' ');
    }
    flow.append(el('button', { className: 'mark', type: 'button', textContent: arabicNumber(a.n), 'aria-label': `Ayah ${a.n}: listen and meaning`, onclick: () => openAyah(a) }), ' ');
  }
  page.replaceChildren(
    el('header', { className: 'surah-head' }, arabic(surah.name, 'surah-name'), el('p', { textContent: `${surah.en}, ayah ${S.from} to ${S.to}` })),
    S.from === 1 && surah.n !== 1 && surah.n !== 9 ? arabic(quran.ayahs[0].text, 'basmalah') : '',
    flow);
  $('#result').hidden = true;
  $('.setup').hidden = Boolean(S.exam);
  $('#exam').hidden = !S.exam;
  if (S.exam) $('#exam').replaceChildren(
    el('div', {}, el('strong', { textContent: `Recitation ${S.exam.k} of ${S.exam.n}` }), el('p', { textContent: 'The first ayah is given. Recite what follows.' })),
    el('button', { type: 'button', className: 'quiet', textContent: 'Leave test', onclick: () => { const { leave } = S.exam; openPassage(S.surah.n, S.from, S.to); leave(); } }));
  $('#heard').textContent = '';
  paint();
}

function paint(live = new Map(), livePos = S.pos) {
  S.words.forEach((w, i) => {
    const st = w.state || (live.has(i) ? (live.get(i) === 'ok' ? 'ok' : 'pending') : '');
    const visible = st || showAll;
    const cls = `w ${visible ? '' : 'hidden'} ${st} ${i === livePos && !S.finished ? 'next' : ''}`.replace(/\s+/g, ' ').trim();
    if (w.node.className !== cls) {
      w.node.className = cls;
      w.node.ariaHidden = visible ? null : 'true';
      w.node.title = LABEL[st] ? LABEL[st] + (w.heard ? `, heard: ${w.heard}` : '') : '';
    }
  });
  if (mic || S.started) S.words[Math.min(livePos, S.words.length - 1)].node.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const total = S.words.length - S.begin, done = livePos - S.begin;
  $('#bar').style.width = `${100 * done / total}%`;
  $('#count').textContent = `${done} of ${total} words`;
  const self = mode === 'self';
  $('#mic').textContent = S.finished ? (!S.exam ? 'Recite again' : S.exam.k < S.exam.n ? 'Next recitation' : 'See result') : self ? 'Reveal next word' : mic ? 'Stop' : S.started ? 'Continue reciting' : 'Start reciting';
  $('#mic').classList.toggle('live', Boolean(mic));
  $('#hint').hidden = self || S.finished;
  $('#missed').hidden = !self || S.finished;
  $('#missed').disabled = S.pos <= S.begin;
  $('#end').hidden = S.finished || (S.pos <= S.begin && !S.exam);
  $('#end').textContent = S.exam ? "I can't continue" : 'Finish';
  $('#play').hidden = Boolean(S.exam) && !S.finished;
  $('#show').textContent = showAll ? 'Hide text' : 'Show text';
  $('#show').hidden = S.finished || Boolean(S.exam);
  for (const m of ['listen', 'self']) $(`#mode-${m}`).ariaPressed = String(mode === m);
}

const begin = () => { S.started ||= Date.now(); };

/** Takes what the recogniser heard. Interim results only preview; final ones count. */
export function hear(guesses, final) {
  if (!S || S.finished) return;
  begin();
  const lists = guesses.map(tokens).filter(t => t.length);
  if (!lists.length) return;
  const r = bestFollow(S.words, S.pos, lists, final);
  $('#heard').textContent = guesses[0].trim().split(/\s+/).slice(-8).join(' ');
  if (!final) {
    paint(new Map(r.marks.map(m => [m.i, m.state])), r.pos);
    if (r.pos >= S.words.length && !finishTimer) finishTimer = setTimeout(() => hear(guesses, true), 1500);
    return;
  }
  clearTimeout(finishTimer); finishTimer = 0;
  for (const m of r.marks) {
    const w = S.words[m.i];
    w.state = m.state === 'ok' && w.stumbled ? 'fixed' : m.state;
    if (m.heard) w.heard = m.heard;
  }
  S.pos = r.pos;
  if (r.stray.length && r.pos > S.begin && r.pos < S.words.length) {
    const w = S.words[r.pos];
    w.stumbled = true; w.heard = r.stray.join(' ');
    toast('That did not match the next word. Try again, or tap Hint.');
  }
  paint();
  if (S.pos >= S.words.length) finish();
}

function reveal(state) {
  begin();
  S.words[S.pos++].state = state;
  paint();
  if (S.pos >= S.words.length && mode !== 'self') finish();
}

function finish() {
  if (S.finished) return;
  stopMic();
  S.finished = true;
  const reached = S.words.slice(S.begin, S.pos);
  // In a test, stopping early counts the rest of the passage as missed.
  if (S.exam) S.words.slice(S.pos).forEach(w => { w.state = 'left'; });
  const said = S.exam ? S.words.slice(S.begin) : reached;
  const bad = said.filter(w => BAD.has(w.state));
  const accuracy = Math.round(100 * (said.length - bad.length) / said.length);
  const perAyah = [...new Set(said.map(w => w.ayah))].map(a => {
    const ws = said.filter(w => w.ayah === a);
    return { key: `${a.surah}:${a.n}`, total: ws.length, bad: ws.filter(w => BAD.has(w.state)).length };
  });
  const last = said.at(-1).ayah.n, first = said[0].ayah.n;
  addSession({ surah: S.surah.n, from: first, to: last, words: reached.length, mistakes: reached.filter(w => BAD.has(w.state)).length, accuracy, mode }, perAyah);
  S.score = { ayah: S.ayahs[0], to: S.to, accuracy, bad: bad.length };
  $('#result').replaceChildren(
    el('p', { className: 'score', textContent: `${accuracy}%` }),
    el('p', { textContent: bad.length ? `${said.length} words, ${bad.length} to review` : `${said.length} words with no mistakes. Ma sha Allah.` }),
    el('ul', { className: 'mistakes' }, ...bad.slice(0, 40).map(w => el('li', {},
      arabic(w.show), el('span', { textContent: `${LABEL[w.state]}, ayah ${w.ayah.n}` }),
      w.heard ? el('span', { className: 'muted' }, 'Heard: ', el('bdi', { lang: 'ar', textContent: w.heard })) : ''))),
    bad.length > 40 ? el('p', { className: 'muted', textContent: `And ${bad.length - 40} more, marked on the page.` }) : '');
  $('#result').hidden = false;
  paint();
  $('#result').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function startMic() {
  stopAudio();
  begin(); showAll = false;
  mic = listen({
    onResult: hear,
    onState(state, error) {
      if (state === 'off') { mic = null; if (error) toast(error); if (S) paint(); }
    },
  });
  paint();
}
export function stopMic() { if (mic) { mic.stop(); mic = null; if (S) paint(); } }

export function stopAudio() { if (audio) { audio.pause(); audio = null; } document.querySelectorAll('.playing').forEach(n => n.classList.remove('playing')); $('#play').textContent = 'Listen'; }
function play(list) {
  stopMic(); stopAudio();
  const me = audio = new Audio();
  $('#play').textContent = 'Stop audio';
  const next = k => {
    if (audio !== me) return;
    document.querySelectorAll('.playing').forEach(n => n.classList.remove('playing'));
    if (k >= list.length) return stopAudio();
    S.words.filter(w => w.ayah === list[k]).forEach(w => w.node.classList.add('playing'));
    me.src = audioUrl(list[k]);
    me.onended = () => next(k + 1);
    me.play().catch(() => { if (audio === me) { stopAudio(); toast('The audio could not be played. Check your internet connection.'); } });
  };
  next(0);
}

async function openAyah(a) {
  if (S.exam && !S.finished) return toast('Audio and meanings open once you finish this recitation.');
  const d = $('#ayah'), meaning = el('p', { textContent: 'Loading meaning…' });
  const unseen = !showAll && S.words.some(w => w.ayah === a && !w.state);
  d.replaceChildren(
    el('h2', { textContent: refOf(a) }),
    unseen ? el('p', { className: 'muted', textContent: 'The Arabic stays hidden until you have recited it.' }) : arabic(a.text, 'dialog-text'),
    meaning,
    el('div', { className: 'row' },
      el('button', { type: 'button', textContent: 'Listen to this ayah', onclick: () => { d.close(); play([a]); } }),
      S.exam ? '' : el('button', { type: 'button', textContent: 'Recite from here', onclick: () => { d.close(); openPassage(a.surah, a.n, Math.max(a.n, S.to)); } }),
      el('button', { type: 'button', textContent: 'Close', onclick: () => d.close() })));
  d.showModal();
  try { meaning.textContent = await translation(a); meaning.after(el('p', { className: 'muted', textContent: 'Saheeh International' })); }
  catch { meaning.textContent = 'The meaning could not be loaded. Check your internet connection.'; }
}

export function setupRecite() {
  $('#surah').replaceChildren(...quran.surahs.map(s => el('option', { value: s.n, textContent: `${s.n}. ${s.en}` })));
  $('#surah').onchange = e => openPassage(+e.target.value, 1, quran.surahs[e.target.value - 1].ayahs.length);
  $('#from').onchange = () => openPassage(+$('#surah').value, +$('#from').value, Math.max(+$('#from').value, +$('#to').value));
  $('#to').onchange = () => openPassage(+$('#surah').value, Math.min(+$('#from').value, +$('#to').value), +$('#to').value);
  $('#mic').onclick = () => {
    if (S.finished && S.exam) return S.exam.next(S.score);
    if (S.finished) return openPassage(S.surah.n, S.from, S.to, S.lead);
    if (mode === 'self') { stopAudio(); return S.pos < S.words.length ? reveal('ok') : finish(); }
    mic ? stopMic() : startMic();
  };
  $('#hint').onclick = () => reveal('hint');
  $('#missed').onclick = () => { const w = S.words[S.pos - 1]; w.state = w.state === 'wrong' ? 'ok' : 'wrong'; paint(); };
  $('#end').onclick = finish;
  $('#show').onclick = () => { showAll = !showAll; paint(); };
  $('#play').onclick = () => (audio ? stopAudio() : play(S.ayahs));
  $('#mode-listen').onclick = () => {
    if (!speechSupported) return toast('This browser cannot listen. Open the app in Chrome or Edge, or stay on Self-check.');
    mode = 'listen'; paint();
  };
  $('#mode-self').onclick = () => { stopMic(); mode = 'self'; paint(); };
  addEventListener('keydown', e => {
    if ($('#recite').hidden || $('#ayah').open || e.target.closest('select, input, button, a') || e.ctrlKey || e.metaKey) return;
    if (e.code === 'Space') { e.preventDefault(); $('#mic').click(); }
    if (e.key.toLowerCase() === 'm' && !$('#missed').hidden && !$('#missed').disabled) $('#missed').click();
    if (e.key.toLowerCase() === 'h' && !$('#hint').hidden) $('#hint').click();
  });
}
