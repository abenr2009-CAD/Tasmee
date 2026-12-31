// Progress lives in this browser only.
const KEY = 'tasmee-progress-v1';
const blank = () => ({ sessions: [], ayahs: {}, tests: [] });
let data;
try { data = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { data = blank(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ } };

export const progress = () => data;
export const day = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA');

// perAyah: [{key: '2:255', total, bad}]
export function addSession(session, perAyah) {
  data.sessions.unshift({ at: Date.now(), ...session });
  data.sessions.length = Math.min(data.sessions.length, 500);
  for (const { key, total, bad } of perAyah) {
    const old = data.ayahs[key] || { times: 0, weak: 0 };
    // Weakness halves with each later recitation, so practised ayahs leave the list.
    data.ayahs[key] = { times: old.times + 1, weak: old.weak / 2 + bad / total, at: Date.now() };
  }
  save();
}
export function addTest(test) { data.tests.unshift({ at: Date.now(), ...test }); data.tests.length = Math.min(data.tests.length, 500); save(); }
export function addMiss(key) {
  const old = data.ayahs[key] || { times: 0, weak: 0 };
  data.ayahs[key] = { ...old, weak: old.weak + 0.3, at: Date.now() };
  save();
}
export function clearAll() { data = blank(); save(); }

export function streak() {
  const days = new Set([...data.sessions, ...data.tests].map(s => day(s.at)));
  const d = new Date(); d.setHours(12, 0, 0, 0);
  if (!days.has(day(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(day(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export const weakest = (n = 8) => Object.entries(data.ayahs).filter(([, a]) => a.weak >= 0.05)
  .sort((a, b) => b[1].weak - a[1].weak).slice(0, n).map(([key, a]) => ({ key, ...a }));
