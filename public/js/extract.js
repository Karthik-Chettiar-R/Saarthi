// Field extraction orchestrator.
// 1. Local deterministic parser always runs (offline-safe).
// 2. If online and the server has an LLM configured, ask it for JSON-only output.
// 3. Every LLM value is checked against the transcript ("never invent"): a number
//    that was not spoken, or a quote that is not in the transcript, is dropped.
// 4. Agreement between the two raises confidence; disagreement lowers it.

import { extractLocal } from './extract-local.js';
import { normalizeNumbers } from './numbers.js';
import { matchNames } from './fuzzy.js';
import { byId } from './roster.js';

const loose = s => normalizeNumbers(String(s || '')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const inTranscript = (ev, raw) => !!ev && loose(raw).includes(loose(ev));
const spokenNumber = (n, raw) => new RegExp(`(^|\\D)${String(n).replace('.', '\\.')}(\\D|$)`).test(normalizeNumbers(raw));

export async function callLLM(raw, { lang, apiBase = '', today }) {
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`${apiBase}/api/extract`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ transcript: raw, lang, today }),
    });
    if (!res.ok) throw new Error(`extract ${res.status}`);
    return await res.json();
  } finally { clearTimeout(tm); }
}

// Validate the LLM's output against the transcript; returns fields in local shape.
export function validateLLM(llm, raw, log) {
  const out = {};
  const drop = (f, why) => log.push(`LLM ${f} dropped: ${why}`);
  const conf = c => (c === 'high' ? 0.9 : c === 'medium' ? 0.7 : 0.5);

  const w = llm.woman || {};
  if (w.roster_id && byId(w.roster_id)) {
    const score = matchNames(raw).find(c => c.woman.id === w.roster_id)?.score || 0;
    if (score >= 0.5) out.woman = { value: w.roster_id, confidence: Math.min(conf(w.confidence), score), evidence: w.evidence };
    else drop('woman', `${w.roster_id} not close to anything spoken`);
  }

  const m = llm.months_pregnant || {};
  if (m.value != null) {
    if (spokenNumber(m.value, raw) || inTranscript(m.evidence, raw) && /\p{L}/u.test(m.evidence)) out.monthsPregnant = { value: m.value, confidence: conf(m.confidence), evidence: m.evidence };
    else drop('monthsPregnant', `${m.value} not in transcript`);
  }

  const bp = llm.bp || {};
  if (bp.systolic != null && bp.diastolic != null) {
    if (spokenNumber(bp.systolic, raw) && spokenNumber(bp.diastolic, raw)) out.bp = { value: { systolic: bp.systolic, diastolic: bp.diastolic }, confidence: conf(bp.confidence), evidence: bp.evidence };
    else drop('bp', `${bp.systolic}/${bp.diastolic} not in transcript`);
  }

  const wt = llm.weight_kg || {};
  if (wt.value != null) {
    if (spokenNumber(wt.value, raw)) out.weightKg = { value: wt.value, confidence: conf(wt.confidence), evidence: wt.evidence };
    else drop('weightKg', `${wt.value} not in transcript`);
  }

  const syms = (llm.symptoms || []).filter(s => {
    const ok = inTranscript(s.evidence, raw);
    if (!ok) drop('symptom ' + s.code, 'quote not in transcript');
    return ok;
  });
  out.symptoms = { value: [...new Set(syms.map(s => s.code))], confidence: 0.8, evidence: syms.map(s => s.evidence).join(', ') || null };

  const ifa = llm.ifa_given || {};
  if (ifa.value != null) {
    if (inTranscript(ifa.evidence, raw)) out.ifaGiven = { value: ifa.value, confidence: conf(ifa.confidence), evidence: ifa.evidence };
    else drop('ifaGiven', 'quote not in transcript');
  }

  const nv = llm.next_visit || {};
  if (nv.date) {
    const day = +nv.date.split('-')[2];
    if (spokenNumber(day, raw) || inTranscript(nv.evidence, raw)) out.nextVisit = { value: nv.date, confidence: conf(nv.confidence), evidence: nv.evidence };
    else drop('nextVisit', `${nv.date} not supported by transcript`);
  }
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function merge(local, llmFields) {
  const keys = ['woman', 'monthsPregnant', 'bp', 'weightKg', 'ifaGiven', 'nextVisit'];
  const out = {};
  for (const k of keys) {
    const L = local[k] || { value: null, confidence: 0 }, M = llmFields?.[k];
    if (!llmFields) { out[k] = { ...L }; continue; }
    if (L.value == null && !M) out[k] = { value: null, confidence: 0, source: 'none' };
    else if (L.value != null && M && same(L.value, M.value)) out[k] = { ...L, confidence: Math.max(L.confidence, M.confidence, 0.9), source: 'both' };
    else if (L.value == null) out[k] = { ...M, confidence: Math.min(M.confidence, 0.75), source: 'llm' };
    else if (!M) out[k] = { ...L, confidence: Math.min(L.confidence, 0.75), source: 'local' };
    else out[k] = { ...M, confidence: 0.5, source: 'llm', alternative: L.value };
  }
  // Name candidates always come from the fuzzy matcher; keep the top two.
  const cands = [...(local.woman?.candidates || [])];
  if (out.woman.value && !cands.some(c => c.id === out.woman.value)) cands.unshift({ id: out.woman.value, score: out.woman.confidence });
  if (out.woman.value) cands.sort((a, b) => (b.id === out.woman.value) - (a.id === out.woman.value));
  out.woman.candidates = cands.slice(0, 2);

  // Symptoms: union of what both found (each one was verified against the transcript).
  const ls = local.symptoms?.value || [], ms = llmFields?.symptoms?.value || [];
  const neg = new Set(local.symptoms?.negated || []);
  const union = [...new Set([...ls, ...ms.filter(s => !neg.has(s))])];
  const agree = llmFields ? union.every(s => ls.includes(s) && ms.includes(s)) : true;
  out.symptoms = { value: union, confidence: agree ? (llmFields ? 0.9 : local.symptoms.confidence) : 0.6,
    evidence: [local.symptoms?.evidence, llmFields?.symptoms?.evidence].filter(Boolean).join(' | ') || null, source: llmFields ? 'both' : 'local',
    // Nothing said about symptoms at all: treat as missing and ask, don't assume "none".
    untouched: !union.length && !neg.size };
  return out;
}

export async function extractAll(raw, { lex, config, lang, online, llmAvailable }) {
  const log = [];
  const today = new Date();
  const local = extractLocal(raw, lex, today);
  let llmRaw = null, llmFields = null;
  const useLLM = config.extractor === 'llm' || (config.extractor === 'auto' && online && llmAvailable);
  if (useLLM) {
    try {
      llmRaw = await callLLM(raw, { lang, apiBase: config.apiBase, today: today.toISOString().slice(0, 10) });
      llmFields = validateLLM(llmRaw.fields, raw, log);
    } catch (e) { log.push('LLM unavailable, using local parser: ' + e.message); }
  }
  const fields = merge(local, llmFields);
  return { fields, debug: { normalized: local.normalized, local, llm: llmRaw, llmValidated: llmFields, log } };
}
