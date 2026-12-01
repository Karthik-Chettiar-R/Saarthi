// Pluggable speech-to-text.
//   webspeech : browser SpeechRecognition, live while recording (default)
//   sarvam    : server proxy -> Sarvam AI speech-to-text (recorded WAV)
//   whisper   : server proxy -> Whisper-compatible endpoint (recorded WAV)
// Every provider returns { text, confidence, provider } and keeps the raw text.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const webSpeechAvailable = () => !!SR;

// Live session used during the main recording. Android Chrome ends continuous
// recognition after a pause, so it is restarted until stop() is called.
export class WebSpeechSession {
  constructor(lang, onInterim) { this.lang = lang; this.onInterim = onInterim; this.finals = []; this.confs = []; this.error = null; }
  start() {
    if (!SR) { this.error = 'unsupported'; return; }
    this.active = true;
    this._spawn();
  }
  _spawn() {
    const r = this.rec = new SR();
    r.lang = this.lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) { this.finals.push(res[0].transcript.trim()); this.confs.push(res[0].confidence || 0); }
        else interim += res[0].transcript;
      }
      this.onInterim?.([...this.finals, interim].join(' ').trim());
    };
    r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') this.error = e.error; };
    r.onend = () => {
      if (this.active && !['not-allowed', 'service-not-allowed', 'network', 'audio-capture'].includes(this.error)) {
        try { this._spawn(); } catch {}
      } else this._resolveEnd?.();
    };
    try { r.start(); } catch (e) { this.error = String(e); }
  }
  // Resolves once the engine has flushed its last result.
  stop() {
    this.active = false;
    return new Promise(resolve => {
      const done = () => {
        const text = this.finals.join(' ').replace(/\s+/g, ' ').trim();
        const confidence = this.confs.length ? this.confs.reduce((a, b) => a + b, 0) / this.confs.length : 0;
        resolve({ text, confidence: +confidence.toFixed(2), provider: 'webspeech', error: this.error });
      };
      this._resolveEnd = done;
      try { this.rec?.stop(); } catch { done(); }
      setTimeout(done, 2500);
    });
  }
}

// Short listen for yes/no answers and single-field re-asks.
// Test hook: the developer panel can queue fake answers in window.saarthiFakeHeard
// (the old window.boloFakeHeard still works).
export function listenOnce(lang, { timeoutMs = 7000, onInterim } = {}) {
  const fake = window.saarthiFakeHeard?.length ? window.saarthiFakeHeard : window.boloFakeHeard;
  if (fake?.length) {
    const text = fake.shift();
    return new Promise(r => setTimeout(() => r({ text, alts: [text], error: null }), 200));
  }
  return new Promise(resolve => {
    if (!SR) return resolve({ text: '', error: 'unsupported' });
    const r = new SR();
    r.lang = lang; r.interimResults = !!onInterim; r.maxAlternatives = 3; r.continuous = false;
    let text = '', alts = [], err = null, finished = false;
    const finish = () => { if (!finished) { finished = true; clearTimeout(tm); resolve({ text, alts, error: err }); } };
    r.onresult = e => {
      const res = e.results[e.results.length - 1];
      if (res.isFinal) { text = res[0].transcript.trim(); alts = [...res].map(a => a.transcript); }
      else onInterim?.(res[0].transcript);
    };
    r.onerror = e => { err = e.error; };
    r.onend = finish;
    const tm = setTimeout(() => { try { r.stop(); } catch {} setTimeout(finish, 600); }, timeoutMs);
    try { r.start(); } catch (e) { err = String(e); finish(); }
    listenOnce.cancel = () => { try { r.abort(); } catch {} finish(); };
  });
}

// Server-side providers: send the trimmed 16 kHz WAV, get text back.
export async function transcribeBlob(wav, { provider, lang, apiBase = '' }) {
  const fd = new FormData();
  fd.append('file', wav, 'visit.wav');
  fd.append('provider', provider);
  fd.append('lang', lang);
  const res = await fetch(`${apiBase}/api/stt`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error(`stt ${res.status}: ${await res.text()}`);
  const j = await res.json();
  return { text: (j.text || '').trim(), confidence: j.confidence ?? 0.75, provider };
}
