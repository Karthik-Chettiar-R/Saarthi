// FAKE DEMO DATA ONLY. No real people. Names, IDs and villages are invented.
// `visitOffsetDays` positions the scheduled visit relative to today so the
// "today's visits" list is always populated in a demo.

export const ROSTER = [
  { id: 'W01', name: 'Sunita Devi',   hi: 'सुनीता देवी',   mr: 'सुनीता देवी',   husband: 'Ramesh',  age: 24, village: 'Rampur',   rchId: 'DEMO-1001', months: 7, visitOffsetDays: 0, aliases: ['sunita', 'सुनीता'] },
  { id: 'W02', name: 'Sunita Jadhav', hi: 'सुनीता जाधव',  mr: 'सुनीता जाधव',  husband: 'Santosh', age: 27, village: 'Wadgaon',  rchId: 'DEMO-1002', months: 5, visitOffsetDays: 0, aliases: ['jadhav', 'जाधव'] },
  { id: 'W03', name: 'Pooja Yadav',   hi: 'पूजा यादव',     mr: 'पूजा यादव',     husband: 'Manoj',   age: 21, village: 'Rampur',   rchId: 'DEMO-1003', months: 4, visitOffsetDays: 0, aliases: ['puja', 'पूजा'] },
  { id: 'W04', name: 'Rekha Patil',   hi: 'रेखा पाटिल',    mr: 'रेखा पाटील',    husband: 'Vijay',   age: 29, village: 'Wadgaon',  rchId: 'DEMO-1004', months: 8, visitOffsetDays: 0, aliases: ['रेखा'] },
  { id: 'W05', name: 'Anita Kumari',  hi: 'अनीता कुमारी',  mr: 'अनिता कुमारी',  husband: 'Suresh',  age: 23, village: 'Sonpur',   rchId: 'DEMO-1005', months: 6, visitOffsetDays: 1, aliases: ['अनिता', 'अनीता'] },
  { id: 'W06', name: 'Savita Pawar',  hi: 'सविता पवार',    mr: 'सविता पवार',    husband: 'Ganesh',  age: 26, village: 'Wadgaon',  rchId: 'DEMO-1006', months: 3, visitOffsetDays: 2, aliases: ['सविता'] },
  { id: 'W07', name: 'Meena Sharma',  hi: 'मीना शर्मा',    mr: 'मीना शर्मा',    husband: 'Rakesh',  age: 30, village: 'Sonpur',   rchId: 'DEMO-1007', months: 9, visitOffsetDays: 3, aliases: ['मीना'] },
  { id: 'W08', name: 'Lakshmi Gaikwad', hi: 'लक्ष्मी गायकवाड़', mr: 'लक्ष्मी गायकवाड', husband: 'Prakash', age: 22, village: 'Rampur', rchId: 'DEMO-1008', months: 2, visitOffsetDays: 5, aliases: ['laxmi', 'लक्ष्मी'] },
];

export function displayName(w, lang) {
  if (!w) return '';
  return lang === 'en' ? w.name : (lang === 'mr' ? w.mr : w.hi);
}

export function byId(id) {
  return ROSTER.find(w => w.id === id) || null;
}

export function todaysVisits() {
  return ROSTER.filter(w => w.visitOffsetDays === 0);
}
