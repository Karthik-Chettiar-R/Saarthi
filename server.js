// Saarthi server: serves the PWA and holds the API keys so they never
// reach the phone.
//   GET  /api/config   which optional services are configured
//   POST /api/extract  transcript -> JSON fields (Gemini, JSON-only structured output)
//   POST /api/stt      WAV -> text (Sarvam or Whisper-compatible), audio not stored
//   POST /api/sync     receive saved visits (demo sink: data/synced-visits.json)
//
// Env: GEMINI_API_KEY (or LLM_ENABLED=1), GEMINI_MODEL, GEMINI_URL,
//      SARVAM_API_KEY, SARVAM_MODEL, WHISPER_API_KEY, WHISPER_URL, WHISPER_MODEL, PORT

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, 'public');
const DATA = path.join(here, 'data');
const PORT = +process.env.PORT || 8080;

// Keys usually live in .env next to this file; real environment vars win.
await loadDotEnv();
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_URL = (process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');

async function loadDotEnv() {
  const text = await fs.readFile(path.join(here, '.env'), 'utf8').catch(() => '');
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let val = m[2].trim();
    if (val.length > 1 && ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))) val = val.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

const lexicon = JSON.parse(await fs.readFile(path.join(PUBLIC, 'config/lexicon.json'), 'utf8'));
const SYMPTOM_CODES = Object.keys(lexicon.symptoms);
// Same fake roster the app uses (kept in sync by reading the module text).
const rosterSrc = await fs.readFile(path.join(PUBLIC, 'js/roster.js'), 'utf8');
const ROSTER = [...rosterSrc.matchAll(/id: '(\w+)', name: '([^']+)', hi: '([^']+)', mr: '([^']+)'/g)].map(m => ({ id: m[1], name: m[2], hi: m[3], mr: m[4] }));

// ------------------------------------------------------------------ LLM extraction
// The schema below is written in plain JSON-Schema; toGeminiSchema() converts it
// to the subset the Gemini API accepts (uppercase types, "nullable" instead of
// a null union, no additionalProperties).
const nul = t => ({ type: [t, 'null'] });
const conf = { type: 'string', enum: ['high', 'medium', 'low'] };
const ev = { ...nul('string'), description: 'Exact words copied from the transcript that support this value, or null.' };
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['woman', 'months_pregnant', 'bp', 'weight_kg', 'symptoms', 'ifa_given', 'next_visit'],
  properties: {
    woman: { type: 'object', additionalProperties: false, required: ['roster_id', 'spoken_name', 'evidence', 'confidence'],
      properties: { roster_id: nul('string'), spoken_name: nul('string'), evidence: ev, confidence: conf } },
    months_pregnant: { type: 'object', additionalProperties: false, required: ['value', 'evidence', 'confidence'],
      properties: { value: nul('number'), evidence: ev, confidence: conf } },
    bp: { type: 'object', additionalProperties: false, required: ['systolic', 'diastolic', 'evidence', 'confidence'],
      properties: { systolic: nul('integer'), diastolic: nul('integer'), evidence: ev, confidence: conf } },
    weight_kg: { type: 'object', additionalProperties: false, required: ['value', 'evidence', 'confidence'],
      properties: { value: nul('number'), evidence: ev, confidence: conf } },
    symptoms: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['code', 'evidence'],
      properties: { code: { type: 'string', enum: SYMPTOM_CODES }, evidence: { type: 'string' } } } },
    ifa_given: { type: 'object', additionalProperties: false, required: ['value', 'evidence', 'confidence'],
      properties: { value: nul('boolean'), evidence: ev, confidence: conf } },
    next_visit: { type: 'object', additionalProperties: false, required: ['date', 'evidence', 'confidence'],
      properties: { date: { ...nul('string'), description: 'YYYY-MM-DD' }, evidence: ev, confidence: conf } },
  },
};

const GEMINI_TYPES = { string: 'STRING', number: 'NUMBER', integer: 'INTEGER', boolean: 'BOOLEAN', array: 'ARRAY', object: 'OBJECT' };

// JSON-Schema -> Gemini responseSchema. Gemini rejects unknown keywords, so only
// the ones it understands are copied over.
function toGeminiSchema(node) {
  if (Array.isArray(node.type)) {
    const types = node.type.filter(t => t !== 'null');
    const out = toGeminiSchema({ ...node, type: types[0] });
    if (node.type.includes('null')) out.nullable = true;
    return out;
  }
  const out = { type: GEMINI_TYPES[node.type] || node.type?.toUpperCase() };
  if (node.description) out.description = node.description;
  if (node.enum) out.enum = node.enum;
  if (node.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries(node.properties)) out.properties[k] = toGeminiSchema(v);
  }
  if (node.items) out.items = toGeminiSchema(node.items);
  if (node.required) out.required = node.required;
  return out;
}

const SYSTEM = `You turn a spoken antenatal home-visit note from an ASHA community health worker in rural India into structured fields.
The note comes from speech recognition and may mix Hindi, Marathi and English, in Devanagari or Latin script, with recognition errors.
Number words may appear as words ("ek sau pachas", "डेढ़ सौ", "एकशे चाळीस") or digits; convert them to numbers.

Rules:
- Fill a field only when the note actually states it. If something was not said, use null (or an empty symptoms list). Never guess, infer from typical values, or fill defaults.
- Every non-null value needs "evidence": the exact words copied from the transcript that state it.
- woman: pick roster_id only if the spoken name plausibly refers to one roster entry (spelling and script may differ, and honorifics like "ben", "bai", "didi", "tai" may be attached). If two entries fit equally, choose the closer one and set confidence "low". If no entry fits, roster_id is null.
- bp: "150 by 100", "150/100" or "150 over 100" means systolic 150, diastolic 100.
- symptoms: include a code only if the note says the woman has it now. Negated mentions ("khoon nahi aaya", "no bleeding", "सूज नाही") are not symptoms.
- ifa_given: true if IFA / iron-folic acid tablets were given or are being taken, false if the note says they were not.
- next_visit.date: resolve to a calendar date using today's date. A bare day of month ("15 tareekh") means the next time that day comes, after today.
- confidence: "high" when the words are unambiguous, "medium" or "low" when recognition errors or ambiguity make you unsure.
- You are only transcribing what was said. Do not assess risk, diagnose, or add advice.`;

async function extract({ transcript, today }) {
  if (!GEMINI_KEY) throw Object.assign(new Error('LLM not configured'), { status: 503 });
  const roster = ROSTER.map(w => `${w.id}: ${w.name} / ${w.hi} / ${w.mr}`).join('\n');
  const url = `${GEMINI_URL}/models/${encodeURIComponent(MODEL)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: `Today: ${today}\n\nRoster:\n${roster}\n\nTranscript:\n<transcript>\n${transcript}\n</transcript>` }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: toGeminiSchema(SCHEMA),
      temperature: 0.2,
      maxOutputTokens: 4096,
    },
  };
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Object.assign(new Error(`gemini ${r.status}: ${(await r.text()).slice(0, 300)}`), { status: 502 });
  const j = await r.json();
  const cand = j.candidates?.[0];
  if (!cand) {
    const why = j.promptFeedback?.blockReason || 'no candidates';
    throw Object.assign(new Error(`gemini: ${why}`), { status: 502 });
  }
  const finish = cand.finishReason;
  if (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY'].includes(finish)) throw Object.assign(new Error('refused'), { status: 422 });
  if (finish === 'MAX_TOKENS') throw Object.assign(new Error('truncated'), { status: 502 });
  const text = (cand.content?.parts || []).map(p => p.text || '').join('').trim();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Some responses still come back wrapped in a code fence.
    const fenced = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    try { parsed = JSON.parse(fenced); }
    catch { throw Object.assign(new Error('gemini returned invalid JSON'), { status: 502 }); }
  }
  const u = j.usageMetadata || {};
  return {
    fields: normalizeFields(parsed),
    model: j.modelVersion || MODEL,
    usage: { input_tokens: u.promptTokenCount ?? null, output_tokens: u.candidatesTokenCount ?? null },
  };
}

// Gemini may leave a nullable field out entirely; the client expects the keys.
function normalizeFields(f) {
  const obj = f && typeof f === 'object' ? f : {};
  const sub = (o, keys) => {
    const src = o && typeof o === 'object' ? o : {};
    const out = {};
    for (const k of keys) out[k] = src[k] === undefined ? null : src[k];
    return out;
  };
  return {
    woman: sub(obj.woman, ['roster_id', 'spoken_name', 'evidence', 'confidence']),
    months_pregnant: sub(obj.months_pregnant, ['value', 'evidence', 'confidence']),
    bp: sub(obj.bp, ['systolic', 'diastolic', 'evidence', 'confidence']),
    weight_kg: sub(obj.weight_kg, ['value', 'evidence', 'confidence']),
    symptoms: Array.isArray(obj.symptoms) ? obj.symptoms : [],
    ifa_given: sub(obj.ifa_given, ['value', 'evidence', 'confidence']),
    next_visit: sub(obj.next_visit, ['date', 'evidence', 'confidence']),
  };
}

// ------------------------------------------------------------------ speech-to-text proxies
async function sttSarvam(file, lang) {
  const fd = new FormData();
  fd.append('file', file, 'visit.wav');
  fd.append('model', process.env.SARVAM_MODEL || 'saarika:v2.5');
  fd.append('language_code', lang || 'hi-IN');
  const r = await fetch(process.env.SARVAM_URL || 'https://api.sarvam.ai/speech-to-text', {
    method: 'POST', headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, body: fd,
  });
  if (!r.ok) throw Object.assign(new Error(`sarvam ${r.status}: ${await r.text()}`), { status: 502 });
  const j = await r.json();
  return { text: j.transcript || '', confidence: null };
}

async function sttWhisper(file, lang) {
  const fd = new FormData();
  fd.append('file', file, 'visit.wav');
  fd.append('model', process.env.WHISPER_MODEL || 'whisper-1');
  fd.append('language', (lang || 'hi-IN').split('-')[0]);
  const r = await fetch(process.env.WHISPER_URL || 'https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { authorization: `Bearer ${process.env.WHISPER_API_KEY}` }, body: fd,
  });
  if (!r.ok) throw Object.assign(new Error(`whisper ${r.status}: ${await r.text()}`), { status: 502 });
  const j = await r.json();
  return { text: j.text || '', confidence: null };
}

// ------------------------------------------------------------------ http
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

async function readJSON(req, limit = 1_000_000) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('too large'), { status: 413 }); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function handleApi(req, res, url) {
  if (url.pathname === '/api/config' && req.method === 'GET') {
    return send(res, 200, { llm: !!GEMINI_KEY, model: GEMINI_KEY ? MODEL : null, stt: { sarvam: !!process.env.SARVAM_API_KEY, whisper: !!process.env.WHISPER_API_KEY } });
  }
  if (url.pathname === '/api/extract' && req.method === 'POST') {
    if (!GEMINI_KEY) return send(res, 503, { error: 'LLM not configured' });
    const { transcript, today } = await readJSON(req);
    if (!transcript || typeof transcript !== 'string' || transcript.length > 4000) return send(res, 400, { error: 'bad transcript' });
    const day = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
    return send(res, 200, await extract({ transcript, today: day }));
  }
  if (url.pathname === '/api/stt' && req.method === 'POST') {
    // Parsed in memory and forwarded; the audio is never written to disk.
    const form = await new Request('http://local', { method: 'POST', headers: req.headers, body: req, duplex: 'half' }).formData();
    const file = form.get('file'), provider = form.get('provider'), lang = form.get('lang');
    if (!file || file.size > 5_000_000) return send(res, 400, { error: 'missing or too large audio' });
    if (provider === 'sarvam' && process.env.SARVAM_API_KEY) return send(res, 200, await sttSarvam(file, lang));
    if (provider === 'whisper' && process.env.WHISPER_API_KEY) return send(res, 200, await sttWhisper(file, lang));
    return send(res, 503, { error: `${provider} not configured` });
  }
  if (url.pathname === '/api/sync' && req.method === 'POST') {
    const { visits = [] } = await readJSON(req);
    await fs.mkdir(DATA, { recursive: true });
    const file = path.join(DATA, 'synced-visits.json');
    const existing = JSON.parse(await fs.readFile(file, 'utf8').catch(() => '[]'));
    const byId = new Map(existing.map(v => [v.id, v]));
    for (const v of visits) if (v && typeof v.id === 'string') byId.set(v.id, { ...v, receivedAt: new Date().toISOString() });
    await fs.writeFile(file, JSON.stringify([...byId.values()], null, 2));
    return send(res, 200, { accepted: visits.map(v => v.id) });
  }
  send(res, 404, { error: 'not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (!p || p.endsWith(path.sep)) p += 'index.html';
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden', 'text/plain');
    const body = await fs.readFile(file).catch(() => null);
    if (!body) return send(res, 404, 'not found', 'text/plain');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch (e) {
    const status = e.status && e.status < 600 ? e.status : 500;
    console.error(req.method, url.pathname, e.message);
    send(res, status, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`Saarthi on http://localhost:${PORT}`);
  console.log(`  LLM extraction: ${GEMINI_KEY ? MODEL : 'off (local parser only)'}`);
  console.log(`  Server STT: sarvam=${!!process.env.SARVAM_API_KEY} whisper=${!!process.env.WHISPER_API_KEY}`);
});
