import { loadConfig, saveConfigOverride } from '../config/app-config.js';
import { LANGS, t, getLang, setLang, formatDate } from './i18n.js';
import { ROSTER, byId, displayName, todaysVisits } from './roster.js';
import { speak, stop as stopSpeech, setMuted, muted } from './tts.js';
import { Recorder } from './recorder.js';
import { WebSpeechSession, listenOnce, transcribeBlob, webSpeechAvailable } from './stt.js';
import { extractAll } from './extract.js';
import { extractLocal, fieldsMentioned, isYes, nextDateFromDay, toISO } from './extract-local.js';
import { matchNames } from './fuzzy.js';
import { numberToWords, digitsSpoken } from './numbers.js';
import { loadRules, evaluate } from './danger.js';
import { putVisit, allVisits, getVisit, putAudio, newId, allAudio } from './db.js';
import { encryptBlob } from './vault.js';
import { syncNow } from './sync.js';
import { share, download, csvFile, tableHTML, setRules } from './export.js';

const ORDER = ['woman', 'monthsPregnant', 'bp', 'weightKg', 'symptoms', 'ifaGiven', 'nextVisit'];
const ICONS = { woman: '👩', monthsPregnant: '🤰', bp: '🩺', weightKg: '⚖️', symptoms: '🩹', ifaGiven: '💊', nextVisit: '📅' };
const SKIP = Symbol('skip');

const S = {
  config: loadConfig(), lex: null, rules: null, caps: { llm: false, stt: {} },
  failures: 0, preselect: null, flow: 0, review: null, last: {}, rec: null, ws: null,
};
window.saarthi = S; // handy for testing in the dev console
window.bolo = S;     // old console handle, kept so existing notes still work

const $ = sel => document.querySelector(sel);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = () => getLang();
const sttLang = () => LANGS[L()].stt;
const online = () => navigator.onLine;
const firstName = w => displayName(w, L()).split(' ')[0];

function html(el, markup) { el.innerHTML = markup; return el; }
function clearDock() { document.querySelectorAll('.dock').forEach(d => d.remove()); }
function newFlow() { S.flow++; listenOnce.cancel?.(); stopSpeech(); clearDock(); return S.flow; }

// ---------------------------------------------------------------- header
function renderLangs(target) {
  target.innerHTML = Object.entries(LANGS).map(([k, v]) => `<button data-lang="${k}" aria-pressed="${k === L()}">${v.label}</button>`).join('');
  target.onclick = e => {
    const b = e.target.closest('button[data-lang]'); if (!b) return;
    setLang(b.dataset.lang);
    renderLangs($('#langs')); renderLangs($('#startLangs'));
    document.querySelectorAll('[data-t]').forEach(n => (n.textContent = t(n.dataset.t)));
    if (!S.review) renderHome();
  };
}
function renderNet() {
  const n = $('#net');
  n.textContent = online() ? '● Online' : '● Offline';
  n.classList.toggle('off', !online());
}

// ---------------------------------------------------------------- home
async function renderHome({ greet = false } = {}) {
  newFlow();
  S.review = null;
  const visits = await allVisits();
  const today = toISO(new Date());
  const doneToday = new Set(visits.filter(v => v.createdAt.slice(0, 10) === today && v.womanId).map(v => v.womanId));
  const needsReview = visits.filter(v => v.status === 'needs_review');
  const queued = visits.filter(v => v.status === 'awaiting_transcription');
  const list = todaysVisits();

  html(app, `
    <p class="privacy">${esc(t('privacy'))}</p>
    <div class="mic-wrap">
      <button id="mic" class="mic" aria-label="${esc(t('tapToSpeak'))}">🎤</button>
      <div id="micLabel" class="mic-label">${esc(t('tapToSpeak'))}</div>
      <canvas id="wave" class="wave" hidden></canvas>
      <div id="timer" class="timer" hidden>0:00 / 1:00</div>
      <div id="live" class="live"></div>
    </div>
    ${needsReview.length ? `<h2>📝 ${esc(t('review'))}</h2>` + needsReview.map(v => `
      <button class="visit" data-review="${v.id}"><div class="avatar">📝</div>
        <div class="meta"><div class="name">${esc(new Date(v.createdAt).toLocaleString())}</div><div class="sub">${esc((v.rawTranscript || '').slice(0, 60))}…</div></div>
        <span class="chip">${esc(t('review'))}</span></button>`).join('') : ''}
    ${queued.length ? `<p class="privacy">🔒 ${queued.length} × ${esc(t('awaitingStt'))}</p>` : ''}
    <h2>📅 ${esc(t('todayVisits'))}</h2>
    ${list.map(w => `
      <button class="visit ${S.preselect === w.id ? 'sel' : ''}" data-woman="${w.id}">
        <div class="avatar">${esc(displayName(w, L())[0])}</div>
        <div class="meta"><div class="name">${esc(displayName(w, L()))}</div>
          <div class="sub">${w.months} ${esc(t('monthsUnit'))} · ${esc(w.village)}</div></div>
        ${doneToday.has(w.id) ? `<span class="tick">✓ ${esc(t('done'))}</span>` : ''}
      </button>`).join('')}
    <div class="row no-print" style="margin-top:14px"><button id="formBtn" class="btn ghost">⌨️ ${esc(t('useForm'))}</button></div>
  `);
  $('#mic').onclick = toggleRecording;
  $('#formBtn').onclick = () => startReview({ mode: 'form' });
  app.querySelectorAll('[data-woman]').forEach(b => (b.onclick = () => {
    S.preselect = S.preselect === b.dataset.woman ? null : b.dataset.woman;
    app.querySelectorAll('[data-woman]').forEach(x => x.classList.toggle('sel', x.dataset.woman === S.preselect));
    if (S.preselect) speak(displayName(byId(S.preselect), L()), L());
  }));
  app.querySelectorAll('[data-review]').forEach(b => (b.onclick = async () => {
    const v = await getVisit(b.dataset.review);
    await processTranscript(v.rawTranscript, { provider: v.sttProvider, visitId: v.id });
  }));
  if (greet) speak(t('greet'), L());
}

// ---------------------------------------------------------------- recording
async function toggleRecording() {
  if (S.rec) return stopRecording();
  stopSpeech();
  const flow = S.flow;
  const mic = $('#mic'), wave = $('#wave'), timer = $('#timer'), live = $('#live');
  S.rec = new Recorder({
    canvas: wave, maxSeconds: S.config.maxRecordSeconds,
    onTick: s => { timer.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} / 1:00`; },
    onAutoStop: () => stopRecording(),
  });
  try {
    await S.rec.start();
  } catch (e) {
    S.rec = null;
    await speak(t('micBlocked'), L());
    return startReview({ mode: 'form' });
  }
  if (flow !== S.flow) return;
  mic.classList.add('rec'); mic.textContent = '■';
  $('#micLabel').textContent = t('tapToStop');
  wave.hidden = false; timer.hidden = false; live.textContent = t('listening');
  S.ws = null;
  if (S.config.stt.provider === 'webspeech' && webSpeechAvailable()) {
    S.ws = new WebSpeechSession(sttLang(), txt => (live.textContent = txt));
    S.ws.start();
  }
}

async function stopRecording() {
  const rec = S.rec; if (!rec) return;
  S.rec = null;
  html(app, `<div class="spinner"></div><p class="msg-big">${esc(t('processing'))}</p>`);
  const [res, ws] = await Promise.all([rec.stop(S.config.audio), S.ws ? S.ws.stop() : Promise.resolve(null)]);
  S.ws = null;
  let wav = res?.wav || null;
  S.last = { levels: res?.levels, durationSec: res?.durationSec, sttError: ws?.error };
  try {
    // 1. Audio level check before any processing.
    if (!wav || res.levels.verdict !== 'ok') {
      wav = null;
      return unclear(res?.levels?.verdict || 'empty', ws?.text);
    }
    let text = ws?.text || '', provider = ws ? 'webspeech' : S.config.stt.provider, confidence = ws?.confidence;
    // 2. Server STT (Sarvam / Whisper) if selected, or as a fallback when Web Speech produced nothing.
    const serverProvider = S.config.stt.provider !== 'webspeech' ? S.config.stt.provider : (!text && S.caps.stt[S.config.stt.offlineProvider] ? S.config.stt.offlineProvider : null);
    if (!text && serverProvider && online()) {
      try { ({ text, confidence } = await transcribeBlob(wav, { provider: serverProvider, lang: sttLang(), apiBase: S.config.apiBase })); provider = serverProvider; }
      catch (e) { S.last.sttError = e.message; }
    }
    // 3. Offline with no transcript: keep the audio encrypted until we are online.
    if (!text && !online()) {
      const visitId = newId();
      await putAudio({ id: newId(), visitId, lang: sttLang(), createdAt: new Date().toISOString(), enc: await encryptBlob(wav) });
      await putVisit({ id: visitId, createdAt: new Date().toISOString(), status: 'awaiting_transcription', lang: L() });
      wav = null;
      await speak(t('offlineSaved'), L());
      return renderHome();
    }
    wav = null; // audio is dropped as soon as we have (or failed to get) a transcript
    if (!text) return unclear('no_text');
    S.failures = 0;
    await processTranscript(text, { provider, confidence });
  } finally { wav = null; }
}

async function unclear(reason, partial) {
  newFlow();
  S.failures++;
  S.last.unclear = reason;
  if (S.failures >= S.config.failuresBeforeForm) {
    S.failures = 0;
    await speak(t('unclear'), L());
    return startReview({ mode: 'form' });
  }
  html(app, `
    <div class="done-ico">🔇</div>
    <p class="msg-big">${esc(t('unclear'))}</p>
    <div class="stack">
      <button id="again" class="btn primary huge">🎤 ${esc(t('retry'))}</button>
      <button id="form" class="btn ghost block">⌨️ ${esc(t('useForm'))}</button>
      ${partial ? `<button id="anyway" class="btn ghost block">➡️ ${esc(partial.slice(0, 40))}…</button>` : ''}
    </div>`);
  $('#again').onclick = async () => { await renderHome(); toggleRecording(); };
  $('#form').onclick = () => startReview({ mode: 'form' });
  if (partial) $('#anyway').onclick = () => processTranscript(partial, { provider: 'webspeech' });
  speak(t('unclear'), L());
}

// ---------------------------------------------------------------- extraction
async function processTranscript(text, { provider, confidence, visitId } = {}) {
  html(app, `<div class="spinner"></div><p class="msg-big">${esc(t('processing'))}</p>`);
  const { fields, debug } = await extractAll(text, { lex: S.lex, config: S.config, lang: L(), online: online(), llmAvailable: S.caps.llm });
  if (!fields.woman.value && S.preselect) fields.woman = { value: S.preselect, confidence: 0.7, source: 'preselected', candidates: [{ id: S.preselect, score: 0.7 }] };
  S.last = { ...S.last, transcript: text, provider, sttConfidence: confidence, ...debug, merged: fields };
  renderDev();
  startReview({ fields, transcript: text, provider, visitId });
}

// ---------------------------------------------------------------- review
function emptyFields() {
  const f = {};
  for (const k of ORDER) f[k] = { value: k === 'symptoms' ? [] : null, confidence: 0, source: 'none' };
  f.symptoms.untouched = true;
  f.woman.candidates = S.preselect ? [{ id: S.preselect, score: 0.7 }] : [];
  if (S.preselect) Object.assign(f.woman, { value: S.preselect, confidence: 0.7 });
  return f;
}

async function startReview({ fields, transcript = '', provider = 'form', visitId, mode = 'voice' } = {}) {
  const flow = newFlow();
  S.review = { fields: fields || emptyFields(), status: {}, transcript, provider, visitId, mode };
  ORDER.forEach(k => (S.review.status[k] = 'pending'));
  renderReview();
  if (mode === 'voice') {
    const sum = summarySentence();
    if (sum) await speak(sum, L());
  }
  if (flow === S.flow) runReview(flow);
}

function summarySentence() {
  const f = S.review.fields, parts = [];
  if (f.woman.value && !needsChoice(f.woman)) parts.push(displayName(byId(f.woman.value), L()));
  if (f.monthsPregnant.value) parts.push(t('rb_months', { n: monthsWords(f.monthsPregnant.value) }));
  if (f.bp.value) parts.push(t('rb_bp', { s: numberToWords(f.bp.value.systolic, L()), d: numberToWords(f.bp.value.diastolic, L()) }));
  return parts.join(', ');
}

function monthsWords(n) {
  const whole = Math.floor(n), half = n - whole >= 0.5;
  const w = numberToWords(whole, L());
  if (!half) return w;
  return L() === 'en' ? `${w} and a half` : (L() === 'mr' ? `साडे ${w}` : `साढ़े ${w}`);
}

function valueText(k, v) {
  if (v == null || (k === 'symptoms' && !v.length && S.review.fields.symptoms.untouched)) return null;
  switch (k) {
    case 'woman': return displayName(byId(v), L());
    case 'monthsPregnant': return `${v} ${t('monthsUnit')}`;
    case 'bp': return `${v.systolic} / ${v.diastolic}`;
    case 'weightKg': return `${v} ${t('kg')}`;
    case 'symptoms': return v.length ? v.map(s => `${S.lex.symptoms[s]?.icon || ''} ${S.lex.symptoms[s]?.label[L()] || s}`).join(', ') : t('none');
    case 'ifaGiven': return v ? `✓ ${t('given')}` : `✗ ${t('notGiven')}`;
    case 'nextVisit': return formatDate(v, L());
  }
}

// Spoken read-back. Numbers are said as a number and then digit by digit.
function readback(k, v) {
  const lang = L();
  switch (k) {
    case 'woman': return displayName(byId(v), lang);
    case 'monthsPregnant': return t('rb_months', { n: monthsWords(v) });
    case 'bp': return `${t('rb_bp', { s: numberToWords(v.systolic, lang), d: numberToWords(v.diastolic, lang) })}. ${t('rb_digits', { digits: `${digitsSpoken(v.systolic, lang)} ${lang === 'en' ? 'by' : 'बाय'} ${digitsSpoken(v.diastolic, lang)}` })}`;
    case 'weightKg': return `${t('rb_weight', { n: Number.isInteger(v) ? numberToWords(v, lang) : String(v) })}. ${t('rb_digits', { digits: String(v).split('').map(d => (d === '.' ? (lang === 'en' ? 'point' : 'दशमलव') : digitsSpoken(+d, lang))).join(', ') })}`;
    case 'symptoms': return v.length ? v.map(s => S.lex.symptoms[s]?.label[lang] || s).join(', ') : t('rb_noSymptoms');
    case 'ifaGiven': return t(v ? 'rb_ifaYes' : 'rb_ifaNo');
    case 'nextVisit': {
      const [, m, d] = v.split('-').map(Number);
      const base = t('rb_nextVisit', { date: `${numberToWords(d, lang)} ${formatDate(v, lang).split(' ').slice(1).join(' ')}` });
      return d >= 10 ? `${base}. ${t('rb_digits', { digits: digitsSpoken(d, lang) })}` : base;
    }
  }
}

function renderReview(active) {
  const R = S.review;
  html(app, `
    ${R.mode === 'voice' && webSpeechAvailable() ? `<button id="voiceFix" class="btn ghost block no-print">🎤 ${esc(t('speakChange'))}</button>` : ''}
    <div style="height:10px"></div>
    ${ORDER.map(k => {
      const f = R.fields[k], st = R.status[k], txt = valueText(k, f.value);
      const cls = st === 'confirmed' ? 'confirmed' : f.value == null ? '' : f.confidence >= S.config.highConfidence ? 'high' : 'low';
      const mark = st === 'confirmed' ? '✅' : st === 'empty' ? '➖' : f.value == null ? '❔' : f.confidence >= S.config.highConfidence ? '🟢' : '🟠';
      const alt = f.alternative != null ? `<div class="alt">? ${esc(valueText(k, f.alternative))}</div>` : '';
      return `<button class="fcard ${cls} ${active === k ? 'active' : ''}" data-edit="${k}" style="width:100%;text-align:left">
        <div class="ico">${ICONS[k]}</div>
        <div><div class="lbl">${esc(t('f_' + k))}</div><div class="val ${txt ? '' : 'empty'}">${esc(txt ?? t('notSpoken'))}</div>${alt}</div>
        <div class="st">${mark}</div></button>`;
    }).join('')}
  `);
  app.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => editAndContinue(b.dataset.edit)));
  const vf = $('#voiceFix'); if (vf) vf.onclick = voiceCorrection;
  if (active) app.querySelector(`[data-edit="${active}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

const isFinal = k => ['confirmed', 'empty'].includes(S.review.status[k]);

async function runReview(flow) {
  const R = S.review;
  while (flow === S.flow) {
    const k = ORDER.find(x => !isFinal(x));
    if (!k) return finish(flow);
    renderReview(k);
    const f = R.fields[k];
    if (k === 'woman' && needsChoice(f)) { await chooseWoman(flow); continue; }
    if (f.value == null || (k === 'symptoms' && f.untouched)) { await askMissing(k, flow); continue; }
    await confirmValue(k, flow);
  }
}

function needsChoice(f) {
  if (!f.value) return (f.candidates || []).length > 0;
  const c = f.candidates || [];
  return c.length === 2 && Math.abs(c[0].score - c[1].score) < 0.12;
}

// Generic ask: speaks, shows buttons, and listens once for a spoken answer.
function ask({ flow, question, speech, buttons, parse, listen = true }) {
  return new Promise(resolve => {
    clearDock();
    const dock = document.createElement('div');
    dock.className = 'dock';
    dock.innerHTML = `<div class="dock-inner"><div class="ask">
      <div class="q">${esc(question)}</div>
      <div class="${buttons.length > 2 ? 'stack' : 'row'}">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>
      <div class="listening" id="lst"></div></div></div>`;
    document.body.appendChild(dock);
    let settled = false;
    const done = v => { if (settled) return; settled = true; listenOnce.cancel?.(); stopSpeech(); dock.remove(); resolve(v); };
    dock.querySelectorAll('[data-i]').forEach(b => (b.onclick = () => done(buttons[+b.dataset.i].value)));
    const lst = dock.querySelector('#lst');
    const canListen = listen && S.review?.mode === 'voice' && webSpeechAvailable() && parse;
    (async () => {
      await speak(speech ?? question, L());
      for (let attempt = 0; attempt < 2 && canListen && !settled && flow === S.flow; attempt++) {
        lst.classList.add('on'); lst.textContent = t('listening');
        const r = await listenOnce(sttLang(), { timeoutMs: 6500, onInterim: x => (lst.textContent = x) });
        if (settled) return;
        lst.classList.remove('on'); lst.textContent = r.text || '';
        S.last.lastAnswer = r.text; renderDev();
        if (!r.text) continue;
        const v = parse(r.text);
        if (v !== undefined) return done(v);
      }
      if (!settled) { lst.classList.remove('on'); lst.textContent = ''; }
    })();
  });
}

// Spoken corrections: "BP galat hai, ek sau chalis by assi" updates only BP.
function applyCorrection(text, currentField) {
  let mentioned = fieldsMentioned(text, S.lex);
  if (!mentioned.length && currentField && /\d/.test(extractLocal(text, S.lex, new Date(), [currentField]).normalized)) mentioned = [currentField];
  if (!mentioned.length) return [];
  const ex = extractLocal(text, S.lex, new Date(), mentioned);
  const changed = [];
  for (const m of mentioned) {
    const v = ex[m]?.value;
    if (v == null || (m === 'symptoms' && !v.length)) continue;
    S.review.fields[m] = { value: v, confidence: 0.7, source: 'correction', evidence: ex[m].evidence };
    if (m === 'symptoms') S.review.fields.symptoms.untouched = false;
    S.review.status[m] = 'pending';
    changed.push(m);
  }
  S.last.corrections = [...(S.last.corrections || []), { text, changed }];
  renderDev();
  return changed;
}

function yesNoParser(k) {
  return text => {
    const yn = isYes(text, S.lex);
    if (yn === true) return 'yes';
    const changed = applyCorrection(text, yn === false ? k : null);
    if (changed.length) return 'corrected';
    if (yn === false) return 'no';
    return undefined;
  };
}

async function confirmValue(k, flow) {
  const f = S.review.fields[k];
  const speech = `${readback(k, f.value)}. ${t('isCorrect')}`;
  const ans = await ask({
    flow, question: `${valueText(k, f.value)} — ${t('isCorrect')}`, speech,
    buttons: [{ label: `✓ ${t('yes')}`, cls: 'yes', value: 'yes' }, { label: `✎ ${t('change')}`, cls: 'change', value: 'no' }],
    parse: yesNoParser(k),
  });
  if (flow !== S.flow) return;
  if (ans === 'yes') S.review.status[k] = 'confirmed';
  else if (ans === 'no') await editField(k, flow);
  // 'corrected' -> loop re-reads the corrected field(s)
}

async function askMissing(k, flow) {
  if (S.review.mode === 'form') return editField(k, flow);
  const ans = await ask({
    flow, question: t('q_' + k),
    buttons: [{ label: `⌨️ ${t('useForm')}`, cls: 'primary', value: 'form' }, { label: t('skip'), cls: 'ghost', value: 'skip' }],
    parse: text => {
      const ex = extractLocal(text, S.lex, new Date(), [k]);
      const v = ex[k]?.value;
      if (k === 'woman') { const c = matchNames(text)[0]; if (c && c.score >= 0.6) return { woman: c.woman.id }; return undefined; }
      if (v != null && !(k === 'symptoms' && !v.length)) return { value: v };
      if (k === 'symptoms' && isYes(text, S.lex) === false) return { value: [] };
      return applyCorrection(text, null).length ? 'corrected' : undefined;
    },
  });
  if (flow !== S.flow) return;
  if (ans === 'skip') S.review.status[k] = 'empty';
  else if (ans === 'form' || ans === undefined) await editField(k, flow);
  else if (ans?.woman) { S.review.fields.woman = { value: ans.woman, confidence: 0.7, candidates: [] , source: 'reask' }; }
  else if (ans?.value !== undefined) {
    S.review.fields[k] = { value: ans.value, confidence: 0.7, source: 'reask' };
    if (k === 'symptoms' && !ans.value.length) S.review.status[k] = 'confirmed'; // she said "no problems"
  }
}

async function chooseWoman(flow) {
  const c = S.review.fields.woman.candidates.slice(0, 2).map(x => byId(x.id));
  const names = c.map(w => displayName(w, L()));
  const ans = await ask({
    flow, question: t('whichWoman'),
    speech: c.length === 2 ? t('rb_choose', { a: names[0], b: names[1] }) : `${names[0]}. ${t('isCorrect')}`,
    buttons: [...c.map(w => ({ label: `👩 ${displayName(w, L())}`, cls: 'primary', value: w.id })), { label: t('notInList'), cls: 'ghost', value: 'other' }],
    parse: text => {
      if (c.length === 1) { const yn = isYes(text, S.lex); if (yn === true) return c[0].id; if (yn === false) return 'other'; }
      const scores = matchNames(text).filter(m => c.some(w => w.id === m.woman.id));
      if (scores[0] && scores[0].score >= 0.6 && scores[0].score - (scores[1]?.score || 0) > 0.05) return scores[0].woman.id;
      return undefined;
    },
  });
  if (flow !== S.flow) return;
  if (ans === 'other') return editField('woman', flow);
  // Choosing between the two names is itself the confirmation.
  S.review.fields.woman = { value: ans, confidence: 1, source: 'chosen', candidates: [] };
  S.review.status.woman = 'confirmed';
}

async function editAndContinue(k) {
  const flow = newFlow();
  await editField(k, flow);
  if (flow === S.flow) runReview(flow);
}

async function voiceCorrection() {
  const flow = newFlow();
  const ans = await ask({ flow, question: t('speakChange'), buttons: [{ label: t('back'), cls: 'ghost', value: 'back' }], parse: text => (applyCorrection(text, null).length ? 'corrected' : undefined) });
  if (flow === S.flow) { renderReview(); runReview(flow); }
}

// ---------------------------------------------------------------- manual editors
async function editField(k, flow) {
  const v = await editor(k, flow);
  if (flow !== S.flow) return;
  if (v === SKIP) { S.review.status[k] = 'empty'; S.review.fields[k].value = k === 'symptoms' ? [] : null; return; }
  if (v === undefined) return;
  if (k === 'woman') { S.review.fields.woman = { value: v, confidence: 1, source: 'manual', candidates: [] }; S.review.status.woman = 'confirmed'; return; }
  S.review.fields[k] = { value: v, confidence: 0.75, source: 'manual' };
  if (k === 'symptoms') S.review.fields.symptoms.untouched = false;
  // Typed numbers are read back and confirmed like spoken ones.
  if (['ifaGiven', 'symptoms'].includes(k)) S.review.status[k] = 'confirmed';
  else S.review.status[k] = 'pending';
}

function editor(k, flow) {
  return new Promise(resolve => {
    clearDock();
    const dock = document.createElement('div');
    dock.className = 'dock';
    document.body.appendChild(dock);
    let settled = false;
    const done = v => { if (settled) return; settled = true; listenOnce.cancel?.(); dock.remove(); resolve(v); };
    const mic = webSpeechAvailable() ? `<button class="btn primary block" id="fmic">🎤 ${esc(t('q_' + k))}</button><div class="listening" id="flst"></div>` : '';
    const foot = `<div class="row" style="margin-top:10px"><button class="btn ghost" id="fskip">${esc(t('skip'))}</button></div>`;
    let body = '';
    if (k === 'woman') {
      body = `<div class="grid2">${ROSTER.map(w => `<button class="opt" data-v="${w.id}"><span class="e">👩</span>${esc(displayName(w, L()))}</button>`).join('')}</div>`;
    } else if (k === 'monthsPregnant') {
      body = `<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-v="${n}">${n}</button>`).join('')}</div>`;
    } else if (k === 'ifaGiven') {
      body = `<div class="row"><button class="btn yes huge" data-v="true">💊 ${esc(t('given'))}</button><button class="btn change huge" data-v="false">✗ ${esc(t('notGiven'))}</button></div>`;
    } else if (k === 'symptoms') {
      const cur = new Set(S.review.fields.symptoms.value || []);
      body = `<div class="grid2">${Object.entries(S.lex.symptoms).map(([c, d]) => `<button class="opt" data-s="${c}" aria-pressed="${cur.has(c)}"><span class="e">${d.icon}</span>${esc(d.label[L()])}</button>`).join('')}</div>
        <div class="row" style="margin-top:10px"><button class="btn ghost" data-none>${esc(t('none'))}</button><button class="btn yes" data-ok>✓ ${esc(t('ok'))}</button></div>`;
    } else {
      body = numpadMarkup(k);
    }
    dock.innerHTML = `<div class="dock-inner"><div class="sheet"><h3>${ICONS[k]} ${esc(t('f_' + k))}</h3>${mic}<div style="height:10px"></div>${body}${foot}</div></div>`;
    dock.querySelector('#fskip').onclick = () => done(SKIP);

    // Single-field microphone.
    const fm = dock.querySelector('#fmic');
    let fails = 0;
    if (fm) fm.onclick = async () => {
      const lst = dock.querySelector('#flst');
      lst.classList.add('on'); lst.textContent = t('listening');
      const r = await listenOnce(sttLang(), { onInterim: x => (lst.textContent = x) });
      lst.classList.remove('on'); lst.textContent = r.text || '';
      if (settled) return;
      if (k === 'woman') { const c = matchNames(r.text || '')[0]; if (c?.score >= 0.6) { S.review.fields.woman.candidates = matchNames(r.text).slice(0, 2).map(m => ({ id: m.woman.id, score: m.score })); S.review.fields.woman.value = null; return done(undefined); } }
      else {
        const v = r.text ? extractLocal(r.text, S.lex, new Date(), [k])[k]?.value : null;
        if (v != null && !(k === 'symptoms' && !v.length)) { S.review.fields[k] = { value: v, confidence: 0.7, source: 'reask' }; S.review.status[k] = 'pending'; return done(undefined); }
      }
      if (++fails >= 2) { fm.disabled = true; fm.textContent = `⌨️ ${t('enterNumber')}`; }
      speak(t('unclear'), L());
    };
    speak(t('q_' + k), L());

    dock.querySelectorAll('[data-v]').forEach(b => (b.onclick = () => {
      const raw = b.dataset.v;
      done(k === 'ifaGiven' ? raw === 'true' : k === 'woman' ? raw : +raw);
    }));
    if (k === 'symptoms') {
      dock.querySelectorAll('[data-s]').forEach(b => (b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true')));
      dock.querySelector('[data-none]').onclick = () => done([]);
      dock.querySelector('[data-ok]').onclick = () => done([...dock.querySelectorAll('[data-s][aria-pressed="true"]')].map(b => b.dataset.s));
    }
    if (['bp', 'weightKg', 'nextVisit'].includes(k)) wireNumpad(dock, k, done);
  });
}

function numpadMarkup(k) {
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, k === 'weightKg' ? '.' : '', 0, '⌫'];
  const chips = k === 'nextVisit' ? `<div class="row" style="margin-top:8px">${[7, 14, 30].map(d => `<button class="btn ghost" data-plus="${d}">+${d}</button>`).join('')}</div>` : '';
  return `<div class="pad-display" id="pd"></div>${chips}
    <div class="pad">${keys.map(x => `<button data-k="${x}" ${x === '' ? 'disabled style="visibility:hidden"' : ''}>${x}</button>`).join('')}
    <button class="ok" data-k="ok" style="grid-column: span 3">✓ ${esc(t('ok'))}</button></div>`;
}

function wireNumpad(dock, k, done) {
  const pd = dock.querySelector('#pd');
  let buf = '', sys = null;
  const label = () => (k === 'bp' ? (sys == null ? t('systolic') : `${sys} / ${t('diastolic')}`) : k === 'weightKg' ? t('kg') : t('dayOfMonth'));
  const paint = () => {
    let extra = '';
    if (k === 'nextVisit' && buf) { const iso = nextDateFromDay(+buf, null, new Date()); extra = iso ? ` → ${formatDate(iso, L())}` : ' ✗'; }
    pd.innerHTML = k === 'bp' && sys != null
      ? `${sys} / ${esc(buf || '—')} <small>${esc(t('diastolic'))}</small>`
      : `${esc(buf || '—')}${esc(extra)} <small>${esc(label())}</small>`;
  };
  paint();
  dock.querySelectorAll('[data-plus]').forEach(b => (b.onclick = () => { const d = new Date(); d.setDate(d.getDate() + +b.dataset.plus); done(toISO(d)); }));
  dock.querySelectorAll('[data-k]').forEach(b => (b.onclick = () => {
    const key = b.dataset.k;
    if (key === '⌫') buf = buf.slice(0, -1);
    else if (key === 'ok') {
      if (!buf) return;
      const n = +buf;
      if (k === 'bp') {
        if (sys == null) { if (n < 60 || n > 260) return; sys = n; buf = ''; paint(); return; }
        if (n < 30 || n > 160 || n >= sys) return;
        return done({ systolic: sys, diastolic: n });
      }
      if (k === 'weightKg') { if (n < 25 || n > 150) return; return done(n); }
      if (k === 'nextVisit') { const iso = nextDateFromDay(n, null, new Date()); if (iso) done(iso); return; }
    } else if (buf.length < (k === 'nextVisit' ? 2 : 5)) buf += key;
    paint();
  }));
}

// ---------------------------------------------------------------- save, danger, done
async function finish(flow) {
  clearDock();
  const R = S.review, f = R.fields;
  const record = {
    id: R.visitId || newId(),
    createdAt: new Date().toISOString(),
    womanId: f.woman.value,
    monthsPregnant: f.monthsPregnant.value,
    bpSystolic: f.bp.value?.systolic ?? null,
    bpDiastolic: f.bp.value?.diastolic ?? null,
    weightKg: f.weightKg.value,
    symptoms: f.symptoms.value || [],
    ifaGiven: f.ifaGiven.value,
    nextVisit: f.nextVisit.value,
    rawTranscript: R.transcript,
    sttProvider: R.provider,
    lang: L(),
    confidence: Object.fromEntries(ORDER.map(k => [k, f[k].confidence])),
    status: 'pending_sync',
  };
  record.danger = evaluate(S.rules, record).map(d => ({ id: d.id, reasons: d.reasons }));
  record.debug = { local: S.last.local, llm: S.last.llm, log: S.last.log };
  await putVisit(record);
  S.last.danger = record.danger; renderDev();
  S.preselect = null;
  if (online()) syncNow(syncArgs());

  const w = byId(record.womanId), name = w ? firstName(w) : '';
  const fired = evaluate(S.rules, record);
  if (fired.length) await dangerScreen(fired, name, flow);
  if (flow !== S.flow) return;
  doneScreen(record, w);
}

function dangerScreen(fired, name, flow) {
  return new Promise(resolve => {
    const msgs = fired.map(d => (d.message[L()] || d.message.hi).replaceAll('{name}', name || ''));
    const el = document.createElement('div');
    el.className = 'danger'; el.setAttribute('role', 'alertdialog');
    el.innerHTML = `<div class="big">⚠️</div><div class="msg">${msgs.map(esc).join('<br><br>')}</div>
      <div class="note">${esc(t('referNote'))}</div>
      <button class="btn huge">✓ ${esc(t('understood'))}</button>`;
    document.body.appendChild(el);
    if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
    let repeat = true;
    (async () => { for (let i = 0; i < 2 && repeat && flow === S.flow; i++) await speak(msgs.join(' '), L()); })();
    el.querySelector('button').onclick = () => { repeat = false; stopSpeech(); el.remove(); resolve(); };
  });
}

async function doneScreen(record, w) {
  newFlow();
  S.review = null;
  const msg = record.nextVisit ? t('nextVisitSay', { date: formatDate(record.nextVisit, L()), name: w ? firstName(w) : '' }) : t('noNextVisit');
  html(app, `<div class="done-ico">✅</div>
    <p class="msg-big">${esc(t('saved'))} · ${esc(online() ? t('pendingSync') : t('offline'))}</p>
    ${record.nextVisit ? `<p class="msg-big">📅 ${esc(msg)}</p>` : ''}
    <button id="again" class="btn primary huge">🎤 ${esc(t('newVisit'))}</button>`);
  $('#again').onclick = () => renderHome();
  const spoken = record.nextVisit
    ? t('nextVisitSay', { date: `${numberToWords(+record.nextVisit.split('-')[2], L())} ${formatDate(record.nextVisit, L()).split(' ').slice(1).join(' ')}`, name: w ? firstName(w) : '' })
    : msg;
  speak(spoken, L());
}

// ---------------------------------------------------------------- register / export
async function renderRegister() {
  newFlow(); S.review = null;
  const visits = (await allVisits()).filter(v => v.womanId || v.status !== 'awaiting_transcription');
  html(app, `
    <div class="row no-print"><button id="back" class="btn ghost">← ${esc(t('back'))}</button></div>
    <h2>📋 ${esc(t('register'))} (${visits.length})</h2>
    <div class="table-wrap">${tableHTML(visits, S.lex)}</div>
    <div class="stack no-print" style="margin-top:14px">
      <button id="wa" class="btn yes block">🟢 ${esc(t('whatsapp'))}</button>
      <div class="row"><button id="csv" class="btn ghost">⬇️ ${esc(t('exportCsv'))}</button><button id="print" class="btn ghost">🖨️ ${esc(t('print'))}</button></div>
    </div>`);
  $('#back').onclick = () => renderHome();
  $('#csv').onclick = () => download(csvFile(visits, S.lex, L()));
  $('#print').onclick = () => window.print();
  $('#wa').onclick = async () => { try { await share(visits, S.lex, L()); } catch (e) { if (e.name !== 'AbortError') console.warn(e); } };
}

// ---------------------------------------------------------------- developer panel
function renderDev() {
  const d = $('#dev'); if (d.hidden) return;
  const J = o => esc(JSON.stringify(o, null, 2));
  const c = S.config;
  d.innerHTML = `
    <button id="devClose">✕ close</button>
    <h4>Settings</h4>
    STT provider <select id="sttP">${['webspeech', 'sarvam', 'whisper'].map(p => `<option ${c.stt.provider === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
    Offline-audio provider <select id="sttO">${['sarvam', 'whisper', ''].map(p => `<option value="${p}" ${(c.stt.offlineProvider || '') === p ? 'selected' : ''}>${p || 'none (form)'}</option>`).join('')}</select>
    Extractor <select id="extr">${['auto', 'llm', 'local'].map(p => `<option ${c.extractor === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
    <label><input type="checkbox" id="mute" ${muted ? 'checked' : ''}> mute TTS</label>
    <h4>Server capabilities</h4><pre>${J(S.caps)}</pre>
    <h4>Test without microphone</h4>
    <textarea id="testTx" rows="3">${esc(S.last.transcript || 'Sunita ben, saat mahina, BP 150 by 100, pairon mein soojan, IFA li hai, agli visit 15 tareekh')}</textarea>
    <button id="runTx">▶ Run pipeline</button><button id="syncBtn">⟳ Sync now</button><button id="wipe">🗑 Clear local data</button>
    <h4>Raw transcript (${esc(S.last.provider || '-')}, conf ${esc(S.last.sttConfidence ?? '-')})</h4><pre>${esc(S.last.transcript || '')}</pre>
    <h4>Number-normalised</h4><pre>${esc(S.last.normalized || '')}</pre>
    <h4>Audio levels</h4><pre>${J({ levels: S.last.levels, durationSec: S.last.durationSec, sttError: S.last.sttError, unclear: S.last.unclear })}</pre>
    <h4>Merged fields + confidence</h4><pre>${J(S.last.merged || {})}</pre>
    <h4>LLM JSON (raw)</h4><pre>${J(S.last.llm || null)}</pre>
    <h4>LLM after transcript validation</h4><pre>${J(S.last.llmValidated || null)}</pre>
    <h4>Local parser</h4><pre>${J(S.last.local || null)}</pre>
    <h4>Log</h4><pre>${J(S.last.log || [])}</pre>
    <h4>Last spoken answer / corrections</h4><pre>${J({ lastAnswer: S.last.lastAnswer, corrections: S.last.corrections })}</pre>
    <h4>Danger rules fired</h4><pre>${J(S.last.danger || [])}</pre>`;
  d.querySelector('#devClose').onclick = () => { d.hidden = true; };
  const set = (patch) => { saveConfigOverride(patch); S.config = loadConfig(); };
  d.querySelector('#sttP').onchange = e => set({ stt: { provider: e.target.value } });
  d.querySelector('#sttO').onchange = e => set({ stt: { offlineProvider: e.target.value || null } });
  d.querySelector('#extr').onchange = e => set({ extractor: e.target.value });
  d.querySelector('#mute').onchange = e => setMuted(e.target.checked);
  d.querySelector('#runTx').onclick = () => { d.hidden = true; S.last = {}; processTranscript(d.querySelector('#testTx').value, { provider: 'dev-panel' }); };
  d.querySelector('#syncBtn').onclick = () => syncNow(syncArgs());
  d.querySelector('#wipe').onclick = async () => { if (confirm('Delete all local visits and queued audio?')) { indexedDB.deleteDatabase('saarthi'); location.reload(); } };
}

function wireDevTrigger() {
  // Hidden: tap the title 5 times quickly, or long-press it.
  const title = $('#title');
  let taps = [], press;
  const open = () => { $('#dev').hidden = false; renderDev(); };
  title.addEventListener('click', () => { const n = Date.now(); taps = [...taps.filter(x => n - x < 2500), n]; if (taps.length >= 5) { taps = []; open(); } });
  title.addEventListener('pointerdown', () => { press = setTimeout(open, 1500); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => title.addEventListener(ev, () => clearTimeout(press)));
}

// ---------------------------------------------------------------- boot
const syncArgs = () => ({
  config: S.config, serverCaps: S.caps,
  onTranscribed: () => { if (!S.review) renderHome(); },
  onChange: () => { if (!S.review && !S.rec && app.querySelector('#mic')) renderHome(); },
});

async function boot() {
  setLang(L());
  [S.lex, S.rules] = await Promise.all([fetch('./config/lexicon.json').then(r => r.json()), loadRules()]);
  setRules(S.rules);
  try { S.caps = await (await fetch(`${S.config.apiBase}/api/config`)).json(); } catch { S.caps = { llm: false, stt: {} }; }
  renderLangs($('#langs')); renderLangs($('#startLangs'));
  document.querySelectorAll('[data-t]').forEach(n => (n.textContent = t(n.dataset.t)));
  renderNet();
  wireDevTrigger();
  $('#registerBtn').onclick = renderRegister;
  addEventListener('online', () => { renderNet(); syncNow(syncArgs()); });
  addEventListener('offline', renderNet);
  $('#startBtn').onclick = () => { $('#start').hidden = true; renderHome({ greet: true }); };
  await renderHome();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (online()) syncNow(syncArgs());
}
boot();
