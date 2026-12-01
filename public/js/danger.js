// Deterministic danger-sign rules, loaded from config/danger-rules.json.
// No LLM involved. Runs on confirmed field values only.

let RULES = null;

export async function loadRules() {
  if (RULES) return RULES;
  const res = await fetch('./config/danger-rules.json', { cache: 'no-cache' });
  RULES = await res.json();
  return RULES;
}

const OPS = {
  '>=': (a, b) => a >= b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '<': (a, b) => a < b, '==': (a, b) => a === b,
};

// record: { bpSystolic, bpDiastolic, weightKg, monthsPregnant, symptoms: [] }
export function evaluate(rules, record) {
  const syms = new Set(record.symptoms || []);
  const fired = [];
  for (const rule of rules.rules) {
    const reasons = [];
    for (const c of rule.when) {
      if (c.field) {
        const v = record[c.field];
        if (typeof v === 'number' && OPS[c.op]?.(v, c.value)) reasons.push(`${c.field} ${v} ${c.op} ${c.value}`);
      } else if (c.symptomsAny) {
        const hit = c.symptomsAny.filter(s => syms.has(s));
        if (hit.length) reasons.push(`symptom: ${hit.join(', ')}`);
      } else if (c.symptomsAll) {
        if (c.symptomsAll.every(s => syms.has(s))) reasons.push(`symptoms: ${c.symptomsAll.join(' + ')}`);
      }
    }
    if (reasons.length) fired.push({ id: rule.id, message: rule.message, reasons });
  }
  return fired;
}
