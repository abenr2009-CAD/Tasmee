// Follows a reciter through the expected words, given what the recogniser heard.
import { distance } from './quran.js';

const limit = len => 0.2 * len;
const close = (a, b) => a === b || distance(a, b) < limit(Math.max(a.length, b.length));

const PREAMBLES = ['اعوذ بالله من الشيطان الرجيم', 'بسم الله الرحمن الرحيم'].map(p => p.split(' '));

/**
 * words: [{plain, forms}], start: index of the next expected word, heard: normalised tokens.
 * Returns { pos, marks: [{i, state: 'ok'|'wrong'|'skip', heard}], stray: [unmatched tokens at the end] }
 */
export function follow(words, start, heard, final) {
  let p = start, i = 0;
  const marks = [], N = words.length;

  // Does the speech at token i say word p? One word may be heard as several tokens, or two as one.
  const at = (p, i) => {
    if (p >= N || i >= heard.length) return null;
    let best = null;
    const max = Math.min(words[p].opener ? 6 : 3, heard.length - i);
    for (let h = 1, said = ''; h <= max; h++) {
      said += heard[i + h - 1];
      for (const form of words[p].forms) if (close(said, form)) {
        const d = distance(said, form);
        // If the last token alone fits as well, the tokens before it were extra words, not part of this one.
        if (h > 1 && !words[p].opener && distance(heard[i + h - 1], form) <= d) continue;
        if (!best || d < best.d) best = { h, e: 1, d };
      }
    }
    if (!best && p + 1 < N) {
      const both = words[p].plain + words[p + 1].plain;
      // If it fits the second word alone as well, the first word was dropped.
      if (close(heard[i], both) && distance(heard[i], both) < distance(heard[i], words[p + 1].plain)) best = { h: 1, e: 2, d: 0 };
    }
    return best;
  };

  // Going back a few words to regain the thread is normal in recitation, not a mistake.
  const repeatAt = i => {
    for (let q = p - 1; q >= Math.max(0, p - 30); q--) {
      const m = at(q, i);
      if (!m) continue;
      const end = i + m.h;
      if (end >= heard.length || q + m.e >= p || at(q + m.e, end)) return m.h;
    }
    return 0;
  };

  // After a mismatch, find the nearest place where speech and text agree again.
  const resync = () => {
    for (let total = 1; total <= 7; total++) for (let s = 0; s <= Math.min(4, total); s++) {
      const j = total - s;
      if (j > 3) continue;
      const m = at(p + s, i + j);
      if (!m) continue;
      const np = p + s + m.e, ni = i + j + m.h, long = words[p + s].plain.length >= 4;
      const confirmed = np >= N ? words[p + s].plain.length >= 3 : at(np, ni);
      const likely = long && ((s === 1 && j === 1) || (final && s <= 1 && j <= 2 && ni >= heard.length));
      if (confirmed || likely || (s === 0 && long)) return { s, j };
    }
    return null;
  };

  if (p === 0 || words[p]?.first) for (const phrase of PREAMBLES) {
    if (words[p].plain === phrase[0]) continue;
    let k = 0;
    while (k < phrase.length && heard[i + k] && close(heard[i + k], phrase[k])) k++;
    if (k >= 2 || (k && i + k === heard.length)) i += k;
  }

  const stray = [];
  while (i < heard.length && p < N) {
    const m = at(p, i);
    if (m) {
      for (let e = 0; e < m.e; e++) marks.push({ i: p + e, state: 'ok' });
      p += m.e; i += m.h; stray.length = 0;
      continue;
    }
    const back = repeatAt(i);
    if (back) { i += back; continue; }
    const r = resync();
    if (r) {
      for (let s = 0; s < r.s; s++) {
        marks.push(s < r.j ? { i: p + s, state: 'wrong', heard: heard[i + s] } : { i: p + s, state: 'skip' });
      }
      p += r.s; i += r.j;
      continue;
    }
    stray.push(heard[i++]);
  }
  return { pos: p, marks, stray };
}

// Of several guesses the recogniser offers, keep the one that fits the text best.
export function bestFollow(words, start, guesses, final) {
  const score = r => r.marks.reduce((t, m) => t + (m.state === 'ok' ? 1 : -1), 0) - r.stray.length * 0.5;
  return guesses.map(g => follow(words, start, g, final)).reduce((a, b) => (score(b) > score(a) ? b : a));
}
