// Number-word normalisation for Hindi, Marathi and English (Latin or Devanagari
// script, mixed in one sentence). Converts "ek sau pachas", "डेढ़ सौ",
// "एकशे चाळीस", "one forty" and "१५०" into digits so the extractors can work on
// plain numbers. Also turns numbers back into spoken words for read-back.

const HI_DEV = `शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस
इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस
इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ
इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी
इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे`.split(/\s+/);

const MR_DEV = `शून्य एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस
एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तीस एकतीस बत्तीस तेहेतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस चाळीस
एक्केचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस पंचेचाळीस सेहेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास पन्नास एक्कावन्न बावन्न त्रेपन्न चोपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ साठ
एकसष्ट बासष्ट त्रेसष्ट चौसष्ट पासष्ट सहासष्ट सदुसष्ट अडुसष्ट एकोणसत्तर सत्तर एकाहत्तर बाहत्तर त्र्याहत्तर चौऱ्याहत्तर पंच्याहत्तर शहात्तर सत्त्याहत्तर अठ्ठ्याहत्तर एकोणऐंशी ऐंशी
एक्याऐंशी ब्याऐंशी त्र्याऐंशी चौऱ्याऐंशी पंच्याऐंशी शहाऐंशी सत्त्याऐंशी अठ्ठ्याऐंशी एकोणनव्वद नव्वद एक्याण्णव ब्याण्णव त्र्याण्णव चौऱ्याण्णव पंच्याण्णव शहाण्णव सत्त्याण्णव अठ्ठ्याण्णव नव्याण्णव`.split(/\s+/);

const HI_LAT = `shunya ek do teen char paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees
ikkis bais teis chaubis pachchis chhabbis sattais atthais untis tees ikattis battis taintis chauntis paintis chhattis saintis adtis untalis chalis
iktalis bayalis taintalis chavalis paintalis chhiyalis saintalis adtalis unchas pachas ikyavan bavan tirpan chauvan pachpan chhappan sattavan atthavan unsath saath
iksath basath tirsath chaunsath painsath chhiyasath sadsath adsath unhattar sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athattar unyasi assi
ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi nabbe ikyanve banve tiranve chauranve pachanve chhiyanve sattanve atthanve ninyanve`.split(/\s+/);

const MR_LAT = `shunya ek don teen char pach saha saat aath nau daha akra bara tera chauda pandhra sola satra athra ekonis vees
ekvis bavis tevis chovis panchvis savvis sattavis aththavis ekontis tees ektis battis tehetis chautis pastis chhattis sadtis adtis ekonchalis chalis
ekkechalis bechalis trechalis chavvechalis panchechalis sehechalis sattechalis aththechalis ekonpannas pannas ekkavanna bavanna trepanna chopanna panchavanna chhappanna sattavanna aththavanna ekonsath saath
eksashta basashta tresashta chausashta pasashta sahasashta sadusashta adusashta ekonsattar sattar ekahattar bahattar tryahattar chauryahattar panchyahattar shahattar sattyahattar aththyahattar ekonainshi ainshi
ekyainshi byainshi tryainshi chauryainshi panchyainshi shahainshi sattyainshi aththyainshi ekonnavvad navvad ekyannav byannav tryannav chauryannav panchyannav shahannav sattyannav aththyannav navyannav`.split(/\s+/);

const EN_UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Extra spellings people (and speech engines) actually produce.
const EXTRA = {
  // Hindi/Marathi Devanagari variants
  'पांच': 5, 'छः': 6, 'छे': 6, 'छ': 6, 'नो': 9, 'ग्यारा': 11, 'बारा': 12, 'पन्द्रह': 15, 'सोला': 16, 'अठारा': 18, 'उन्निस': 19,
  'पच्चिस': 25, 'चालिस': 40, 'पैंतालिस': 45, 'पचहत्तर': 75, 'अस्सी': 80, 'असी': 80, 'नब्बे': 90, 'नब्बें': 90, 'निन्नानवे': 99,
  'चौऱ्यांशी': 84, 'शंभर': 100,
  // Latin variants
  'shoonya': 0, 'sifar': 0, 'zero': 0, 'teen': 3, 'tin': 3, 'chaar': 4, 'panch': 5, 'paanch': 5, 'panc': 5, 'che': 6, 'chhe': 6, 'chha': 6, 'chhah': 6, 'chah': 6,
  'sat': 7, 'aat': 8, 'nao': 9, 'nau': 9, 'dus': 10, 'gyara': 11, 'bara': 12, 'barah': 12, 'tera': 13, 'chauda': 14, 'pandra': 15, 'pandrah': 15,
  'sola': 16, 'satra': 17, 'athara': 18, 'unis': 19, 'bis': 20, 'pachis': 25, 'pachchees': 25, 'tis': 30, 'chalees': 40, 'chaalis': 40,
  'pachaas': 50, 'pacchas': 50, 'pachass': 50, 'sath': 60, 'saath': 60, 'sattar': 70, 'satar': 70, 'assi': 80, 'asi': 80, 'nabbe': 90, 'nabe': 90,
  'navvad': 90, 'shambhar': 100,
};

const MULT = {
  'सौ': 100, 'sau': 100, 'so': 100, 'hundred': 100, 'शंभर': 100, 'शे': 100, 'she': 100, 'shambhar': 100,
  'हज़ार': 1000, 'हजार': 1000, 'hazaar': 1000, 'hazar': 1000, 'thousand': 1000,
};

// Fractional prefixes: sava = +1/4, sadhe = +1/2, paune = -1/4 (applied to what follows).
const FRAC_PREFIX = {
  'सवा': 0.25, 'sava': 0.25, 'sawa': 0.25, 'savva': 0.25,
  'साढ़े': 0.5, 'साढे': 0.5, 'साडे': 0.5, 'sadhe': 0.5, 'saadhe': 0.5, 'sade': 0.5, 'saade': 0.5,
  'पौने': -0.25, 'पावणे': -0.25, 'paune': -0.25, 'pone': -0.25, 'pavne': -0.25,
};
const FRAC_WORDS = { 'डेढ़': 1.5, 'डेढ': 1.5, 'dedh': 1.5, 'derh': 1.5, 'दीड': 1.5, 'deed': 1.5, 'did': 1.5, 'ढाई': 2.5, 'dhai': 2.5, 'adhai': 2.5, 'अडीच': 2.5, 'adich': 2.5 };

// Loose key for romanised words: speech engines and people spell these many ways.
export function looseLatin(w) {
  return w.toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a')
    .replace(/w/g, 'v').replace(/z/g, 'j')
    .replace(/(.)\1+/g, '$1')
    .replace(/([kgcjtdpbs])h/g, '$1');
}

const WORD = new Map();
function add(word, n) { if (word) { WORD.set(word, n); if (/^[a-z]+$/i.test(word)) WORD.set('~' + looseLatin(word), n); } }
HI_DEV.forEach((w, i) => add(w, i));
MR_DEV.forEach((w, i) => { if (!WORD.has(w)) add(w, i); });
HI_LAT.forEach((w, i) => add(w, i));
MR_LAT.forEach((w, i) => { if (!WORD.has(w)) add(w, i); });
EN_UNITS.forEach((w, i) => add(w, i));
Object.entries(EN_TENS).forEach(([w, n]) => add(w, n));
Object.entries(EXTRA).forEach(([w, n]) => add(w, n));
// Marathi hundreds are fused: एकशे (100), दोनशे (200), "एकशे चाळीस" = 140.
['एक', 'दोन', 'तीन'].forEach((w, i) => add(w + 'शे', (i + 1) * 100));
['ek', 'don', 'teen'].forEach((w, i) => add(w + 'she', (i + 1) * 100));
// Words that are also ordinary words: never treat as numbers.
const AMBIGUOUS_LATIN = new Set(['so', 'do', 'she', 'tin', 'sat', 'bis', 'tis', 'did', 'aat', 'char', 'ten', 'one', 'che', 'nao', 'nau', 'sath', 'tera', 'bara']);

const DEV_DIGITS = '०१२३४५६७८९';
export function devanagariDigitsToAscii(s) {
  return s.replace(/[०-९]/g, d => String(DEV_DIGITS.indexOf(d)));
}

const UNIT_WORDS = /^(mahin|mahine|mahina|month|months|kilo|kg|kilogram|tareekh|tarikh|tarik|tarkh|din|hafte|hafta|week|weeks|days|day|sau|so|by|baje|गोली|golia|goli|goliyan)/i;

function lookup(tok, prev, nextRaw) {
  if (/^\d+(\.\d+)?$/.test(tok)) return { n: parseFloat(tok), kind: 'num' };
  const low = tok.toLowerCase();
  if (AMBIGUOUS_LATIN.has(low) && !prev && low !== 'so' && low !== 'she') {
    const nextIsNum = nextRaw && nextRaw !== tok && lookup(nextRaw, true, null);
    if (!(nextIsNum || (nextRaw && UNIT_WORDS.test(nextRaw)))) return null;
  }
  if (low in MULT || tok in MULT) {
    // "so" / "she" only count as 100 right after another number word.
    if ((low === 'so' || low === 'she') && !prev) return null;
    return { n: MULT[low] ?? MULT[tok], kind: 'mult' };
  }
  if (low in FRAC_PREFIX || tok in FRAC_PREFIX) return { n: FRAC_PREFIX[low] ?? FRAC_PREFIX[tok], kind: 'fracp' };
  if (low in FRAC_WORDS || tok in FRAC_WORDS) return { n: FRAC_WORDS[low] ?? FRAC_WORDS[tok], kind: 'frac' };
  if (WORD.has(tok)) return { n: WORD.get(tok), kind: 'num' };
  if (/^[a-z]+$/i.test(tok)) {
    const k = '~' + looseLatin(tok);
    if (k.length > 2 && WORD.has(k)) return { n: WORD.get(k), kind: 'num' };
  }
  return null;
}

// Evaluate one run of number tokens, e.g. [ek, sau, pachas] -> 150,
// [dedh, sau] -> 150, [one, forty] -> 140, [sadhe, saat] -> 7.5.
function evalRun(run) {
  let total = 0, cur = null, frac = 0;
  for (let i = 0; i < run.length; i++) {
    const t = run[i];
    if (t.kind === 'fracp') { frac = t.n; continue; }
    if (t.kind === 'frac') { cur = (cur ?? 0) + t.n; continue; }
    if (t.kind === 'mult') {
      const base = cur == null ? 1 : cur;
      total += (base + frac) * t.n; cur = null; frac = 0; continue;
    }
    // plain number
    if (cur == null) { cur = t.n; continue; }
    if (cur >= 100 && cur % 100 === 0 && t.n < 100) { cur += t.n; continue; }   // "एकशे चाळीस"
    if (cur >= 20 && cur % 10 === 0 && t.n < 10) { cur += t.n; continue; }       // "forty five"
    if (cur >= 1 && cur <= 9 && t.n >= 10 && t.n <= 99 && total === 0) {          // "one forty" -> 140
      cur = cur * 100 + t.n; continue;
    }
    return null; // ambiguous sequence like "do teen" ("2 or 3"): don't guess
  }
  if (cur != null) total += cur + frac;
  else if (frac && !total) return null;
  return total;
}

export function tokenize(text) {
  return devanagariDigitsToAscii(text)
    .replace(/(\d)\s*\/\s*(\d)/g, '$1 / $2')
    .replace(/[,.;:!?।]/g, m => ` ${m} `)
    .split(/\s+/).filter(Boolean);
}

// Replace number words with digits. Returns the normalised string.
export function normalizeNumbers(text) {
  const toks = tokenize(text);
  const out = [];
  for (let i = 0; i < toks.length;) {
    const run = [];
    let j = i;
    while (j < toks.length) {
      const hit = lookup(toks[j], run.length > 0, toks[j + 1]);
      if (!hit) break;
      // A bare digit token followed by "sau" is fine; two separate digit tokens are not one number.
      if (run.length && hit.kind === 'num' && run[run.length - 1].kind === 'num' && /^\d/.test(toks[j]) && /^\d/.test(toks[j - 1])) break;
      run.push(hit); j++;
    }
    if (run.length) {
      const loneLatinMult = run.length === 1 && run[0].kind === 'mult' && /^(so|she)$/i.test(toks[i]);
      const v = loneLatinMult ? null : evalRun(run);
      if (v != null) { out.push(String(v)); i = j; continue; }
      // Could not evaluate safely: keep original words.
      out.push(...toks.slice(i, j)); i = j; continue;
    }
    out.push(toks[i]); i++;
  }
  return out.join(' ').replace(/\s+([,.;:!?।])/g, '$1');
}

// ---- Numbers back to words (for text-to-speech read-back) ----

const HI_WORDS = HI_DEV, MR_WORDS = MR_DEV;
function enWords(n) {
  if (n < 20) return EN_UNITS[n];
  const tens = Object.entries(EN_TENS).find(([w, v]) => v === Math.floor(n / 10) * 10 && w !== 'fourty')[0];
  return n % 10 ? `${tens} ${EN_UNITS[n % 10]}` : tens;
}

export function numberToWords(n, lang) {
  n = Math.round(n);
  if (n < 0 || n > 999) return String(n);
  const small = lang === 'mr' ? MR_WORDS : lang === 'en' ? null : HI_WORDS;
  const under100 = x => small ? small[x] : enWords(x);
  if (n < 100) return under100(n);
  const h = Math.floor(n / 100), r = n % 100;
  let head;
  if (lang === 'mr') head = (h === 1 ? 'एकशे' : under100(h) + 'शे');
  else if (lang === 'en') head = `${EN_UNITS[h]} hundred`;
  else head = `${HI_WORDS[h]} सौ`;
  return r ? `${head} ${under100(r)}` : head;
}

export function digitsSpoken(n, lang) {
  const words = lang === 'mr' ? MR_WORDS : lang === 'en' ? EN_UNITS : HI_WORDS;
  return String(Math.round(n)).split('').map(d => words[+d]).join(', ');
}
