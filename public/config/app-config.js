// App configuration. Values here are defaults; the hidden developer panel can
// override them per device (stored in localStorage under "saarthi.config").

export const DEFAULTS = {
  stt: {
    // 'webspeech' (browser, live, hi-IN / mr-IN) | 'sarvam' | 'whisper'
    // Sarvam and Whisper go through the server (/api/stt) so API keys never reach the phone.
    provider: 'webspeech',
    // Used to transcribe audio that was recorded while offline (Web Speech cannot
    // transcribe a saved recording). null = ask the worker to fill the form instead.
    offlineProvider: 'sarvam',
  },
  // 'auto' = LLM when online and configured on the server, cross-checked by the
  // local parser; falls back to the local parser offline. 'llm' | 'local' to force.
  extractor: 'auto',
  apiBase: '',                 // same origin by default
  maxRecordSeconds: 60,
  audio: {
    minSpeechRms: 0.012,       // below this the recording is "too quiet"
    minSnr: 2.2,               // speech-level / noise-floor ratio; below = "too noisy"
    silenceRmsFloor: 0.006,    // used for trimming leading / trailing silence
  },
  // Confidence at or above this shows a green tick; below shows amber.
  highConfidence: 0.8,
  failuresBeforeForm: 2,
};

export function loadConfig() {
  try {
    // The old 'bolo.config' key is still read once so an existing device keeps its settings.
    const o = JSON.parse(localStorage.getItem('saarthi.config') || localStorage.getItem('bolo.config') || '{}');
    return deepMerge(structuredClone(DEFAULTS), o);
  } catch { return structuredClone(DEFAULTS); }
}
export function saveConfigOverride(patch) {
  const cur = JSON.parse(localStorage.getItem('saarthi.config') || localStorage.getItem('bolo.config') || '{}');
  localStorage.setItem('saarthi.config', JSON.stringify(deepMerge(cur, patch)));
}
function deepMerge(a, b) {
  for (const [k, v] of Object.entries(b || {})) {
    a[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(a[k] || {}, v) : v;
  }
  return a;
}
