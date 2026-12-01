// Text-to-speech via the browser (hi-IN, mr-IN, en-IN). Many low-end Android
// phones have no Marathi voice; Marathi Devanagari read by a Hindi voice is still
// understandable, so fall back to hi-IN.

import { LANGS } from './i18n.js';

let voices = [];
function refresh() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) { refresh(); speechSynthesis.onvoiceschanged = refresh; }

function pickVoice(tag) {
  const base = tag.split('-')[0];
  return voices.find(v => v.lang === tag) || voices.find(v => v.lang.replace('_', '-') === tag)
      || voices.find(v => v.lang.startsWith(base)) || null;
}

export let muted = false;
export function setMuted(m) { muted = m; if (m) stop(); }
export const ttsAvailable = () => !!window.speechSynthesis;

export function stop() { try { speechSynthesis.cancel(); } catch {} }

export function speak(text, lang) {
  return new Promise(resolve => {
    if (!window.speechSynthesis || muted || !text) return resolve();
    stop();
    const tag = LANGS[lang]?.tts || 'hi-IN';
    const u = new SpeechSynthesisUtterance(text);
    let voice = pickVoice(tag);
    if (!voice && lang === 'mr') voice = pickVoice('hi-IN');
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = tag;
    u.rate = 0.9;
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
    // Chrome on Android sometimes never fires onend; guard with a length-based timeout.
    const guard = setTimeout(finish, 1500 + text.length * 110);
    u.onend = finish; u.onerror = finish;
    speechSynthesis.speak(u);
  });
}
