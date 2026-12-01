import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeNumbers, numberToWords, digitsSpoken } from '../public/js/numbers.js';
import { extractLocal, fieldsMentioned, isYes } from '../public/js/extract-local.js';
import { validateLLM, merge } from '../public/js/extract.js';
import { evaluate } from '../public/js/danger.js';
import { matchNames } from '../public/js/fuzzy.js';

const lex = JSON.parse(fs.readFileSync(new URL('../public/config/lexicon.json', import.meta.url)));
const rules = JSON.parse(fs.readFileSync(new URL('../public/config/danger-rules.json', import.meta.url)));
const today = new Date(2026, 10, 28);
const SAMPLE = 'Sunita ben, saat mahina, BP 150 by 100, pairon mein soojan, IFA li hai, agli visit 15 tareekh';

test('number words in Hindi, Marathi, English and Devanagari digits', () => {
  assert.equal(normalizeNumbers('ek sau pachas by ek sau'), '150 by 100');
  assert.equal(normalizeNumbers('डेढ़ सौ बाय सौ'), '150 बाय 100');
  assert.equal(normalizeNumbers('एकशे चाळीस बाय नव्वद'), '140 बाय 90');
  assert.equal(normalizeNumbers('one forty by ninety'), '140 by 90');
  assert.equal(normalizeNumbers('वजन ५२ किलो'), 'वजन 52 किलो');
  assert.equal(normalizeNumbers('IFA de do'), 'IFA de do');          // "do" = give, not 2
  assert.equal(normalizeNumbers('do teen din'), 'do teen din');      // "2 or 3": don't guess
  assert.equal(numberToWords(150, 'hi'), 'एक सौ पचास');
  assert.equal(digitsSpoken(150, 'hi'), 'एक, पाँच, शून्य');
});

test('local extraction of the sample note', () => {
  const r = extractLocal(SAMPLE, lex, today);
  assert.deepEqual(r.bp.value, { systolic: 150, diastolic: 100 });
  assert.equal(r.monthsPregnant.value, 7);
  assert.deepEqual(r.symptoms.value, ['swelling']);
  assert.equal(r.ifaGiven.value, true);
  assert.equal(r.nextVisit.value, '2026-12-15');
  assert.equal(r.weightKg.value, null);                                // not spoken -> empty
  assert.deepEqual(r.woman.candidates.map(c => c.id), ['W01', 'W02']); // two Sunitas offered
});

test('negation: "khoon nahi aaya" is not bleeding', () => {
  const r = extractLocal('khoon nahi aaya, sar dard aur dhundhla dikh raha hai', lex, today);
  assert.ok(!r.symptoms.value.includes('bleeding'));
  assert.deepEqual(r.symptoms.value.sort(), ['blurred_vision', 'severe_headache']);
});

test('spoken correction touches only the mentioned field', () => {
  const text = 'BP galat hai, ek sau chalis by assi';
  assert.deepEqual(fieldsMentioned(text, lex), ['bp']);
  assert.deepEqual(extractLocal(text, lex, today, ['bp']).bp.value, { systolic: 140, diastolic: 80 });
});

test('yes / no in three languages', () => {
  assert.equal(isYes('haan', lex), true);
  assert.equal(isYes('होय', lex), true);
  assert.equal(isYes('नहीं', lex), false);
  assert.equal(isYes('सही नहीं है', lex), false);
  assert.equal(isYes('pata nahi kya', lex), false);
});

test('LLM values not present in the transcript are dropped (never invent)', () => {
  const llm = {
    woman: { roster_id: 'W01', spoken_name: 'Sunita', evidence: 'Sunita ben', confidence: 'high' },
    months_pregnant: { value: 7, evidence: 'saat mahina', confidence: 'high' },
    bp: { systolic: 150, diastolic: 100, evidence: 'BP 150 by 100', confidence: 'high' },
    weight_kg: { value: 55, evidence: null, confidence: 'low' },                     // invented
    symptoms: [{ code: 'swelling', evidence: 'pairon mein soojan' }, { code: 'fever', evidence: 'bukhar' }], // fever invented
    ifa_given: { value: true, evidence: 'IFA li hai', confidence: 'high' },
    next_visit: { date: '2026-12-15', evidence: 'agli visit 15 tareekh', confidence: 'high' },
  };
  const log = [];
  const v = validateLLM(llm, SAMPLE, log);
  assert.equal(v.weightKg, undefined);
  assert.deepEqual(v.symptoms.value, ['swelling']);
  assert.equal(log.length, 2);
  const merged = merge(extractLocal(SAMPLE, lex, today), v);
  assert.equal(merged.bp.source, 'both');
  assert.ok(merged.bp.confidence >= 0.9);
  assert.equal(merged.weightKg.value, null);
});

test('danger rules are deterministic', () => {
  assert.deepEqual(evaluate(rules, { bpSystolic: 150, bpDiastolic: 100, symptoms: [] }).map(r => r.id), ['high_bp']);
  assert.deepEqual(evaluate(rules, { bpSystolic: 120, bpDiastolic: 90, symptoms: [] }).map(r => r.id), ['high_bp']);
  assert.deepEqual(evaluate(rules, { bpSystolic: 139, bpDiastolic: 89, symptoms: [] }), []);
  assert.deepEqual(evaluate(rules, { symptoms: ['severe_headache'] }), []);
  assert.deepEqual(evaluate(rules, { symptoms: ['severe_headache', 'blurred_vision'] }).map(r => r.id), ['headache_blurred_vision']);
  assert.deepEqual(evaluate(rules, { symptoms: ['reduced_fetal_movement', 'bleeding'] }).map(r => r.id).sort(), ['bleeding', 'reduced_fetal_movement']);
});

test('fuzzy names across scripts', () => {
  assert.equal(matchNames('रेखा पाटील')[0].woman.id, 'W04');
  assert.equal(matchNames('laxmi gaikwad')[0].woman.id, 'W08');
  assert.equal(matchNames('Suneeta Jadhav')[0].woman.id, 'W02');
});
