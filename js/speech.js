// Thin wrapper over the browser's speech recognition, kept listening through pauses.
const Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
export const speechSupported = Boolean(Engine);

const MESSAGES = {
  'not-allowed': window.tasmeeNative
    ? 'Tasmee needs the microphone and speech recognition. Turn both on in Settings > Apps > Tasmee.'
    : 'The microphone is blocked. Allow it in your browser settings for this site, then try again.',
  'service-not-allowed': 'This browser does not allow speech recognition. Open the app in Chrome or Edge.',
  'audio-capture': 'No microphone was found. Connect one and try again.',
  network: 'Speech recognition could not be reached. Check your internet connection, or use Self-check.',
  'language-not-supported': 'Arabic speech recognition is not available here. Use Self-check, or try Chrome or Edge on a computer.',
};

/** onResult(guesses: string[], final: boolean); onState('on'|'off', errorMessage?) */
export function listen({ onResult, onState }) {
  const rec = new Engine();
  rec.lang = 'ar-SA'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 4;
  let wanted = true, error = '', quick = 0, startedAt = 0;
  rec.onstart = () => { startedAt = Date.now(); onState('on'); };
  rec.onresult = e => {
    let live = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) onResult([...r].map(a => a.transcript), true);
      else live += ' ' + r[0].transcript;
    }
    if (live.trim()) onResult([live], false);
  };
  rec.onerror = e => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    error = MESSAGES[e.error] || `Speech recognition stopped (${e.error}). Try again.`;
    wanted = false;
  };
  rec.onend = () => {
    quick = Date.now() - startedAt < 1000 ? quick + 1 : 0;
    if (wanted && quick > 4) { wanted = false; error = 'Speech recognition keeps stopping. Open the app in Chrome or Edge, or use Self-check.'; }
    if (wanted) setTimeout(() => { if (wanted) try { rec.start(); } catch { /* already running */ } else onState('off'); }, 150);
    else onState('off', error);
  };
  rec.start();
  return { stop() { wanted = false; rec.stop(); } };
}
