// Loads the Quran text and pairs every Uthmani word with its everyday spelling,
// because speech recognition returns everyday spelling.
const API = 'https://api.alquran.cloud/v1';
const CACHE = 'tasmee-text-v1';

export const quran = { surahs: [], ayahs: [], counts: new Map() };

export function norm(s) {
  return s
    .replace(/\u0670/g, 'ا')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^ابتثجحخدذرزسشصضطظعغفقكلمنهوي\s]/g, '');
}
export const tokens = s => norm(s).split(/\s+/).filter(Boolean);

async function getJson(url) {
  // The iPhone app carries the Quran text inside it, so that part works offline.
  if (window.tasmeeNative && url.startsWith(`${API}/quran/`)) return (await fetch(`quran/${url.split('/').pop()}.json`)).json();
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* private windows may refuse */ }
  const hit = cache && await cache.match(url);
  if (hit) return hit.json();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The text service answered ${res.status}`);
  const copy = res.clone();
  const json = await res.json();
  if (cache) await cache.put(url, copy).catch(() => {});
  return json;
}

export async function load() {
  const [uth, simple] = await Promise.all(
    ['quran-uthmani', 'quran-simple-clean'].map(e => getJson(`${API}/quran/${e}`)));
  uth.data.surahs.forEach((s, si) => {
    const surah = { n: s.number, name: s.name, en: s.englishName, meaning: s.englishNameTranslation, ayahs: [] };
    s.ayahs.forEach((a, ai) => {
      let u = a.text.replace(/\uFEFF/g, '').trim().split(/\s+/);
      let c = simple.data.surahs[si].ayahs[ai].text.replace(/\uFEFF/g, '').trim().split(/\s+/);
      // The service puts the basmalah inside the first ayah; it is only an ayah in Al-Fatihah.
      if (ai === 0 && s.number !== 1 && s.number !== 9) { u = u.slice(4); c = c.slice(4); }
      const ayah = {
        id: a.number, surah: s.number, n: a.numberInSurah, juz: a.juz, page: a.page,
        text: u.join(' '), plain: tokens(c.join(' ')),
      };
      surah.ayahs.push(ayah);
      quran.ayahs.push(ayah);
      const key = ayah.plain.join(' ');
      quran.counts.set(key, (quran.counts.get(key) || 0) + 1);
    });
    quran.surahs.push(surah);
  });
}

export const isUnique = ayah => quran.counts.get(ayah.plain.join(' ')) === 1;
export const audioUrl = ayah => `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${ayah.id}.mp3`;
export async function translation(ayah) {
  const json = await getJson(`${API}/surah/${ayah.surah}/en.sahih`);
  return json.data.ayahs[ayah.n - 1].text;
}
export const refOf = a => `${quran.surahs[a.surah - 1].en} ${a.surah}:${a.n}`;
export const arabicNumber = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

// ---- spelling distance -------------------------------------------------
// Sounds a recogniser commonly confuses cost less; other letters cost a full point,
// so real slips such as عليم / حليم are still caught.
const CONFUSABLE = ['سص', 'تط', 'دض', 'ذظ', 'زظ', 'ذز', 'حه', 'كق', 'ضظ', 'ثس'];
const pairs = new Set(CONFUSABLE.flatMap(p => [p, p[1] + p[0]]));
const gap = (ch, i) => ('اوي'.includes(ch) ? (i === 0 && ch === 'و' ? 1.5 : 0.5) : 1);

export function distance(a, b) {
  let prev = [0];
  for (let j = 0; j < b.length; j++) prev.push(prev[j] + gap(b[j], j));
  for (let i = 0; i < a.length; i++) {
    const row = [prev[0] + gap(a[i], i)];
    for (let j = 0; j < b.length; j++) {
      const sub = a[i] === b[j] ? 0 : pairs.has(a[i] + b[j]) ? 0.4 : 1;
      row.push(Math.min(prev[j] + sub, prev[j + 1] + gap(a[i], i), row[j] + gap(b[j], j)));
    }
    prev = row;
  }
  return prev[b.length];
}

// ---- opening letters (الم, يس ...), which are recited by letter name -----
const LETTER = { ا: 'الف', ل: 'لام', م: 'ميم', ص: 'صاد', ر: 'را', ك: 'كاف', ه: 'ها', ي: 'يا', ع: 'عين', ط: 'طا', س: 'سين', ح: 'حا', ق: 'قاف', ن: 'نون' };
const OPENERS = new Set([2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38, 40, 41, 42, 43, 44, 45, 46, 50, 68]);
const isOpener = (a, wi) => wi === 0 && ((a.n === 1 && OPENERS.has(a.surah)) || (a.surah === 42 && a.n === 2));

// Splits an ayah into display words, each with the plain spelling(s) that count as saying it.
export function wordsOf(ayah) {
  if (ayah.words) return ayah.words;
  const shown = [];
  let prefix = '';
  for (const t of ayah.text.split(/\s+/)) {
    if (norm(t)) { shown.push(prefix + t); prefix = ''; }
    else if (shown.length && t !== '۞') shown[shown.length - 1] += ' ' + t; // pause and sajdah signs
    else prefix += t + ' ';
  }
  const U = shown.map(norm), C = ayah.plain, n = U.length, m = C.length;
  // Shortest-path pairing: one shown word to 1-3 plain words, or two shown words to one.
  const best = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
  const from = Array.from({ length: n + 1 }, () => Array(m + 1));
  best[0][0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (best[i][j] === Infinity) continue;
    for (const [di, dj] of [[1, 1], [1, 2], [1, 3], [2, 1]]) {
      if (i + di > n || j + dj > m) continue;
      const cost = best[i][j] + distance(U.slice(i, i + di).join(''), C.slice(j, j + dj).join('')) + (di + dj - 2) * 0.1;
      if (cost < best[i + di][j + dj]) { best[i + di][j + dj] = cost; from[i + di][j + dj] = [di, dj]; }
    }
  }
  if (best[n][m] === Infinity) throw new Error(`Cannot pair words of ${ayah.surah}:${ayah.n}`);
  const out = [];
  for (let i = n, j = m; i > 0;) {
    const [di, dj] = from[i][j];
    out.unshift({ show: shown.slice(i - di, i).join(' '), plain: C.slice(j - dj, j).join('') });
    i -= di; j -= dj;
  }
  out.forEach((w, wi) => {
    w.forms = [w.plain];
    if (isOpener(ayah, wi)) { w.forms.push([...w.plain].map(l => LETTER[l]).join('')); w.opener = true; }
  });
  return (ayah.words = out);
}
