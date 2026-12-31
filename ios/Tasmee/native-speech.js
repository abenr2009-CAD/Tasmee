// Gives the web app the browser speech recognition interface, backed by the iPhone's own (SpeechListener.swift).
(() => {
  let active = null;
  const post = text => window.webkit.messageHandlers.speech.postMessage(text);
  window.tasmeeNative = true;
  class NativeRecognition {
    start() { active = this; post('start'); }
    stop() { post('stop'); }
  }
  // Both names, so a built-in version that doesn't work inside apps is never picked.
  for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    Object.defineProperty(window, name, { value: NativeRecognition, configurable: true, writable: true });
  }
  window.tasmeeSpeechEvent = event => {
    const rec = active;
    if (!rec) return;
    if (event.type === 'start') rec.onstart?.();
    if (event.type === 'error') rec.onerror?.({ error: event.error });
    if (event.type === 'result') {
      const result = event.guesses.map(transcript => ({ transcript }));
      result.isFinal = event.final;
      rec.onresult?.({ resultIndex: 0, results: [result] });
    }
    if (event.type === 'end') { active = null; rec.onend?.(); }
  };
})();
