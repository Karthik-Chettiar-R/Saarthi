// Fuzzy name matching against the roster. Speech engines return names in
// Devanagari or Latin script with varying spellings ("Sunita ben", "सुनीता",
// "Suneeta"), so both sides are reduced to a rough phonetic Latin key.

import { ROSTER } from './roster.js';

const V = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri', 'ऑ': 'o' };
const M = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ॉ': 'o', 'ॅ': 'e' };
const C = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
};

export function translit(s) {
  let out = '';
  const chars = [...s.normalize('NFC')];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i], nx = chars[i + 1];
    if (C[ch]) {
      out += C[ch];
      if (nx === '्') { i++; continue; }            // virama: no inherent vowel
      if (nx && M[nx]) { out += M[nx]; i++; continue; }
      if (nx === '़') { i++; }
      // inherent 'a' (dropped at word end, as in speech)
      const after = chars[i + 1];
      if (after && /[ऀ-ॿ]/.test(after) && !/[ंँः]/.test(after)) out += 'a';
      continue;
    }
    if (V[ch]) { out += V[ch]; continue; }
    if (ch === 'ं' || ch === 'ँ') { out += 'n'; continue; }
    if (M[ch] || ch === '्' || ch === 'ः' || ch === '़') continue;
    out += ch;
  }
  return out;
}

// Phonetic key: collapse vowel length, aspiration and common swaps.
export function phoneticKey(s) {
  return translit(s).toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/aa/g, 'a')
    .replace(/x/g, 'ksh').replace(/ksh/g, 'kš').replace(/sh/g, 's').replace(/š/g, 's')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/ph/g, 'f')
    .replace(/([kgcjtdpb])h/g, '$1')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, ' ').trim();
}

function jaroWinkler(a, b) {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false), bm = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break; }
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) if (am[i]) { while (!bm[k]) k++; if (a[i] !== b[k]) t++; k++; }
  const j = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let p = 0; while (p < 4 && a[p] === b[p]) p++;
  return j + p * 0.1 * (1 - j);
}

// Returns roster candidates sorted by score: [{ woman, score, heard }]
export function matchNames(transcript) {
  const words = phoneticKey(transcript).split(' ').filter(w => w.length >= 3);
  const results = ROSTER.map(w => {
    const parts = phoneticKey(w.name).split(' ');
    const aliasKeys = (w.aliases || []).map(phoneticKey);
    let first = 0, last = 0, heard = '';
    for (const word of words) {
      const f = Math.max(jaroWinkler(word, parts[0]), ...aliasKeys.map(a => jaroWinkler(word, a)));
      if (f > first) { first = f; heard = word; }
      const l = parts[1] ? jaroWinkler(word, parts[1]) : 0;
      if (l > last) last = l;
    }
    // First name carries most weight; a matching surname breaks ties.
    const lastBonus = last >= 0.9 ? 0.12 : 0;
    const score = first >= 0.8 ? Math.min(1, first * 0.88 + lastBonus) : Math.max(first * 0.6, last >= 0.92 ? 0.7 : 0);
    return { woman: w, score: +score.toFixed(3), heard };
  });
  return results.sort((a, b) => b.score - a.score);
}
