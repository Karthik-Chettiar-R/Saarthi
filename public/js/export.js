// Register export: CSV (opens in Excel with Devanagari intact), printable table,
// and sharing through the Android share sheet (WhatsApp shows up there).
// Data is never put in a URL.

import { byId, displayName } from './roster.js';
import { t, formatDate, getLang } from './i18n.js';

export const COLUMNS = [
  ['sno',        { hi: 'क्र.', mr: 'क्र.', en: 'S.No' }],
  ['visitDate',  { hi: 'विज़िट तारीख', mr: 'भेट तारीख', en: 'Visit date' }],
  ['rchId',      { hi: 'RCH आईडी', mr: 'RCH आयडी', en: 'RCH ID' }],
  ['name',       { hi: 'महिला का नाम', mr: 'महिलेचे नाव', en: 'Woman' }],
  ['husband',    { hi: 'पति का नाम', mr: 'पतीचे नाव', en: 'Husband' }],
  ['village',    { hi: 'गाँव', mr: 'गाव', en: 'Village' }],
  ['months',     { hi: 'गर्भ माह', mr: 'गर्भ महिना', en: 'Months pregnant' }],
  ['bp',         { hi: 'बीपी', mr: 'बीपी', en: 'BP (mmHg)' }],
  ['weight',     { hi: 'वज़न (किलो)', mr: 'वजन (किलो)', en: 'Weight (kg)' }],
  ['ifa',        { hi: 'IFA दी', mr: 'IFA दिली', en: 'IFA given' }],
  ['symptoms',   { hi: 'तकलीफ़', mr: 'त्रास', en: 'Symptoms' }],
  ['danger',     { hi: 'खतरे के लक्षण / रेफ़र', mr: 'धोक्याची लक्षणे / रेफर', en: 'Danger sign / referred' }],
  ['nextVisit',  { hi: 'अगली विज़िट', mr: 'पुढची भेट', en: 'Next visit' }],
  ['status',     { hi: 'स्थिति', mr: 'स्थिती', en: 'Sync status' }],
];

let RULES = null;
export const setRules = r => (RULES = r);
const ruleLabel = (id, lang) => RULES?.rules.find(r => r.id === id)?.label?.[lang] || id;

export function rows(visits, lex, lang = getLang()) {
  return visits.slice().reverse().map((v, i) => {
    const w = byId(v.womanId);
    return {
      sno: i + 1,
      visitDate: v.createdAt.slice(0, 10),
      rchId: w?.rchId || '',
      name: w ? displayName(w, lang) : '',
      husband: w?.husband || '',
      village: w?.village || '',
      months: v.monthsPregnant ?? '',
      bp: v.bpSystolic != null ? `${v.bpSystolic}/${v.bpDiastolic}` : '',
      weight: v.weightKg ?? '',
      ifa: v.ifaGiven == null ? '' : v.ifaGiven ? t('yes', {}, lang) : t('notGiven', {}, lang),
      symptoms: (v.symptoms || []).map(s => lex.symptoms[s]?.label[lang] || s).join('; '),
      danger: (v.danger || []).map(d => '⚠ ' + ruleLabel(d.id, lang)).join('; '),
      nextVisit: v.nextVisit || '',
      status: t(v.status === 'synced' ? 'synced' : v.status === 'awaiting_transcription' ? 'awaitingStt' : 'pendingSync', {}, lang),
    };
  });
}

const csvCell = v => {
  const s = String(v ?? '');
  // Guard against spreadsheet formula injection, then quote.
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCSV(visits, lex, lang = getLang()) {
  const head = COLUMNS.map(([, l]) => l[lang]);
  const body = rows(visits, lex, lang).map(r => COLUMNS.map(([k]) => csvCell(r[k])).join(','));
  return '﻿' + [head.map(csvCell).join(','), ...body].join('\r\n');
}

export function csvFile(visits, lex, lang) {
  const name = `saarthi-${new Date().toISOString().slice(0, 10)}.csv`;
  return new File([toCSV(visits, lex, lang)], name, { type: 'text/csv' });
}

export function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function share(visits, lex, lang) {
  const file = csvFile(visits, lex, lang);
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: t('appName') });
    return 'shared-file';
  }
  // Fallback: download the file so it can be attached in WhatsApp manually.
  download(file);
  return 'downloaded';
}

export function tableHTML(visits, lex, lang = getLang()) {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r = rows(visits, lex, lang);
  return `<table class="register"><thead><tr>${COLUMNS.map(([, l]) => `<th>${esc(l[lang])}</th>`).join('')}</tr></thead>
  <tbody>${r.map(row => `<tr class="${row.danger ? 'danger-row' : ''}">${COLUMNS.map(([k]) => `<td>${esc(k === 'nextVisit' || k === 'visitDate' ? (row[k] ? formatDate(row[k], lang) : '') : row[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
