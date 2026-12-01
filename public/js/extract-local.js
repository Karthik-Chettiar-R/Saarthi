// Deterministic, offline extractor. Works on the number-normalised transcript.
// It only fills a field when the transcript clearly contains it; anything not
// spoken stays null. It also cross-checks the LLM's answer (see extract.js).

import { normalizeNumbers } from './numbers.js';
import { matchNames } from './fuzzy.js';

export const FIELDS = ['woman', 'monthsPregnant', 'bp', 'weightKg', 'symptoms', 'ifaGiven', 'nextVisit'];

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alt = list => list.slice().sort((a, b) => b.length - a.length).map(esc).join('|');
// \b does not work for Devanagari, so use explicit boundaries.
const B = '(?:^|[\\s,.;:!?।])';
const E = '(?=$|[\\s,.;:!?।])';

function findWord(text, words) {
  const re = new RegExp(`${B}(${alt(words)})${E}`, 'i');
  const m = re.exec(text);
  return m ? { index: m.index + m[0].indexOf(m[1]), word: m[1] } : null;
}

function isNegated(text, endIdx, lex) {
  const after = text.slice(endIdx, endIdx + 22);
  const before = text.slice(Math.max(0, endIdx - 40), endIdx);
  const neg = new RegExp(`${B}(${alt(lex.negation)})${E}`, 'i');
  return neg.test(' ' + after) || /(?:^|\s)(koi|कोई|no)\s+\S*\s*$/i.test(before) && neg.test(' ' + after);
}

export function nextDateFromDay(day, month, today) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let d;
  if (month) {
    d = new Date(t.getFullYear(), month - 1, day);
    if (d < t) d = new Date(t.getFullYear() + 1, month - 1, day);
  } else {
    d = new Date(t.getFullYear(), t.getMonth(), day);
    if (d <= t) d = new Date(t.getFullYear(), t.getMonth() + 1, day);
  }
  if (d.getDate() !== day) return null; // e.g. 31st of a 30-day month
  return toISO(d);
}
export const toISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function field(value, confidence, evidence) {
  return { value, confidence: +confidence.toFixed(2), evidence: evidence || null, source: 'local' };
}

export function extractLocal(raw, lex, today = new Date(), only = null) {
  const text = normalizeNumbers(raw);
  const low = text.toLowerCase();
  const F = lex.fields;
  const out = { normalized: text };
  const want = f => !only || only.includes(f);

  // --- Next visit (done first so its numbers are not mistaken for other fields)
  let visitSpan = null;
  if (want('nextVisit')) {
    out.nextVisit = field(null, 0);
    const kw = findWord(low, F.nextVisit);
    const relRe = new RegExp(`(\\d{1,2})\\s*(${alt(Object.keys(F.dayUnit))})\\s*(?:${alt(F.after)})`, 'i');
    const rel = !kw && relRe.exec(low);
    const scope = kw ? low.slice(kw.index, kw.index + 60) : (only ? low : rel ? low.slice(rel.index, rel.index + rel[0].length) : '');
    if (scope) {
      const base = kw ? kw.index : 0;
      const months = alt(Object.keys(F.monthNames));
      const units = alt(Object.keys(F.dayUnit));
      let m;
      if ((m = new RegExp(`(\\d{1,2})\\s*(?:${alt(F.dayWord)})?\\s*(${months})${E}`, 'i').exec(scope))) {
        const iso = nextDateFromDay(+m[1], F.monthNames[m[2].toLowerCase()] || F.monthNames[m[2]], today);
        if (iso) out.nextVisit = field(iso, 0.9, m[0].trim());
      } else if ((m = new RegExp(`(\\d{1,2})\\s*(${units})\\s*(?:${alt(F.after)})`, 'i').exec(scope))) {
        const d = new Date(today); d.setDate(d.getDate() + (+m[1]) * (F.dayUnit[m[2].toLowerCase()] || F.dayUnit[m[2]]));
        out.nextVisit = field(toISO(d), 0.8, m[0].trim());
      } else if ((m = new RegExp(`(\\d{1,2})\\s*(${alt(F.dayWord)})?`, 'i').exec(scope)) && +m[1] >= 1 && +m[1] <= 31) {
        const iso = nextDateFromDay(+m[1], null, today);
        if (iso) out.nextVisit = field(iso, m[2] ? 0.85 : 0.6, m[0].trim());
      }
      if (out.nextVisit.value && rel) visitSpan = [rel.index, rel.index + rel[0].length];
      if (out.nextVisit.value && kw) visitSpan = [base, base + scope.indexOf(out.nextVisit.evidence) + out.nextVisit.evidence.length];
    }
  }
  // Text with the next-visit phrase blanked out, for the remaining fields.
  const rest = visitSpan ? low.slice(0, visitSpan[0]) + ' '.repeat(visitSpan[1] - visitSpan[0]) + low.slice(visitSpan[1]) : low;

  // --- Woman
  if (want('woman')) {
    const cands = matchNames(raw).slice(0, 2).filter(c => c.score >= 0.55);
    const top = cands[0];
    if (top) {
      const gap = top.score - (cands[1]?.score || 0);
      out.woman = { value: top.woman.id, confidence: +(gap >= 0.12 ? top.score : top.score * 0.7).toFixed(2), evidence: top.heard, source: 'local',
        candidates: cands.map(c => ({ id: c.woman.id, score: c.score })) };
    } else out.woman = { ...field(null, 0), candidates: [] };
  }

  // --- BP: "<bp word> 150 by 100", or a bare "150/100"
  if (want('bp')) {
    out.bp = field(null, 0);
    const join = alt(F.bpJoin);
    const pair = new RegExp(`(\\d{2,3})\\s*(?:${join})\\s*(\\d{2,3})`, 'ig');
    const kw = findWord(rest, F.bp);
    let m, best = null;
    while ((m = pair.exec(rest))) {
      const s = +m[1], d = +m[2];
      if (s < 60 || s > 260 || d < 30 || d > 160 || d >= s) continue;
      const near = kw && m.index - kw.index >= 0 && m.index - kw.index < 30;
      const c = near ? 0.9 : (kw || only ? 0.7 : 0.5);
      if (!best || c > best.c) best = { s, d, c, ev: m[0] };
    }
    if (best) out.bp = field({ systolic: best.s, diastolic: best.d }, best.c, best.ev);
  }

  // --- Weight
  if (want('weightKg')) {
    out.weightKg = field(null, 0);
    let m = new RegExp(`(?:${alt(F.weight.filter(w => !F.weightUnit.includes(w)))})\\s*(?:\\S+\\s+){0,2}?(\\d{2,3}(?:\\.\\d)?)\\s*(${alt(F.weightUnit)})?`, 'i').exec(rest)
         || new RegExp(`(\\d{2,3}(?:\\.\\d)?)\\s*(${alt(F.weightUnit)})${E}`, 'i').exec(rest)
         || (only ? /(\d{2,3}(?:\.\d)?)/.exec(rest) : null);
    if (m && +m[1] >= 25 && +m[1] <= 150) out.weightKg = field(+m[1], m[2] ? 0.9 : 0.7, m[0].trim());
  }

  // --- Months pregnant
  if (want('monthsPregnant')) {
    out.monthsPregnant = field(null, 0);
    const mw = alt(F.months);
    let m = new RegExp(`(\\d{1,2}(?:\\.5)?)\\s*(?:वां|वाँ|va|th)?\\s*(${mw})`, 'i').exec(rest);
    if (m && +m[1] >= 1 && +m[1] <= 10) {
      const after = rest.slice(m.index + m[0].length, m.index + m[0].length + 12);
      if (!new RegExp(`^\\s*(${alt(F.after)})`, 'i').test(after)) out.monthsPregnant = field(+m[1], 0.9, m[0].trim());
    } else {
      const ords = F.monthsOrdinal;
      m = new RegExp(`(${alt(Object.keys(ords))})\\s*(${mw})`, 'i').exec(rest);
      if (m) out.monthsPregnant = field(ords[m[1].toLowerCase()] || ords[m[1]], 0.8, m[0]);
      else if (only && (m = /(\d{1,2})/.exec(rest)) && +m[1] <= 10) out.monthsPregnant = field(+m[1], 0.7, m[0]);
    }
  }

  // --- Symptoms (with simple negation: "khoon nahi aaya" is NOT bleeding)
  if (want('symptoms')) {
    const found = [], negated = [];
    for (const [code, def] of Object.entries(lex.symptoms)) {
      const re = new RegExp(`(${alt(def.words)})`, 'ig');
      let m, hit = null;
      while ((m = re.exec(rest))) {
        const neg = isNegated(rest, m.index + m[0].length, lex);
        if (!neg) { hit = m[0]; break; }
        negated.push(code);
      }
      if (hit) found.push({ code, evidence: hit });
    }
    out.symptoms = { value: found.map(f => f.code), confidence: found.length ? 0.85 : 0.5, evidence: found.map(f => f.evidence).join(', ') || null,
      negated: [...new Set(negated)].filter(c => !found.some(f => f.code === c)), source: 'local' };
  }

  // --- IFA
  if (want('ifaGiven')) {
    out.ifaGiven = field(null, 0);
    const kw = findWord(rest, F.ifa);
    if (kw) {
      const win = rest.slice(kw.index, kw.index + kw.word.length + 25).split(/[,.;।]/)[0];
      const neg = new RegExp(`${B}(${alt(lex.negation)})${E}`, 'i').test(win.slice(kw.word.length));
      const yes = new RegExp(`${B}(${alt(F.ifaYes)})${E}`, 'i').test(win.slice(kw.word.length));
      if (neg) out.ifaGiven = field(false, 0.85, win.trim());
      else if (yes) out.ifaGiven = field(true, 0.9, win.trim());
      else out.ifaGiven = field(true, 0.55, win.trim());
    } else if (only) {
      if (new RegExp(`${B}(${alt(lex.no)})${E}`, 'i').test(' ' + rest)) out.ifaGiven = field(false, 0.8, rest);
      else if (new RegExp(`${B}(${alt(lex.yes.concat(F.ifaYes))})${E}`, 'i').test(' ' + rest)) out.ifaGiven = field(true, 0.8, rest);
    }
  }
  return out;
}

// For spoken corrections: which fields does this utterance talk about?
export function fieldsMentioned(raw, lex) {
  const low = normalizeNumbers(raw).toLowerCase(), F = lex.fields, hits = [];
  if (findWord(low, F.bp) || /\d{2,3}\s*(by|बाय|\/|over)\s*\d{2,3}/i.test(low)) hits.push('bp');
  if (findWord(low, F.weight.filter(w => !F.weightUnit.includes(w))) || new RegExp(`\\d\\s*(${alt(F.weightUnit)})`, 'i').test(low)) hits.push('weightKg');
  if (findWord(low, F.months) && !findWord(low, F.nextVisit)) hits.push('monthsPregnant');
  if (findWord(low, F.nextVisit) || new RegExp(`(${alt(F.dayWord.filter(w => w.length > 2))})`, 'i').test(low)) hits.push('nextVisit');
  if (findWord(low, F.ifa)) hits.push('ifaGiven');
  if (Object.values(lex.symptoms).some(d => new RegExp(alt(d.words), 'i').test(low))) hits.push('symptoms');
  return hits;
}

export function isYes(raw, lex) {
  const t = ' ' + raw.toLowerCase().trim() + ' ';
  const yes = new RegExp(`${B}(${alt(lex.yes)})${E}`, 'i').test(t);
  const no = new RegExp(`${B}(${alt(lex.no)})${E}`, 'i').test(t);
  if (yes && !no) return true;
  if (no && !yes) return false;
  if (yes && no) return /sahi nahi|सही नहीं|नहीं|नाही|nahi|no/i.test(t) ? false : null;
  return null;
}
