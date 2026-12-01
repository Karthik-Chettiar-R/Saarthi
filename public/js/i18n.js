// UI and spoken strings. Hindi is the default. Spoken strings are in native
// script because hi-IN / mr-IN voices pronounce Devanagari far better than Latin.

export const LANGS = { hi: { label: 'हिंदी', tts: 'hi-IN', stt: 'hi-IN' }, mr: { label: 'मराठी', tts: 'mr-IN', stt: 'mr-IN' }, en: { label: 'English', tts: 'en-IN', stt: 'en-IN' } };

const S = {
  appName:        { hi: 'सार्थी', mr: 'सार्थी', en: 'Saarthi' },
  greet:          { hi: 'नमस्ते। विज़िट के बाद बोलना शुरू करें।', mr: 'नमस्कार. भेटीनंतर बोलायला सुरुवात करा.', en: 'Namaste. Start speaking after the visit.' },
  tapToSpeak:     { hi: 'दबाकर बोलें', mr: 'दाबा आणि बोला', en: 'Tap and speak' },
  tapToStop:      { hi: 'रोकने के लिए दबाएं', mr: 'थांबवण्यासाठी दाबा', en: 'Tap to stop' },
  todayVisits:    { hi: 'आज की विज़िट', mr: 'आजच्या भेटी', en: "Today's visits" },
  done:           { hi: 'हो गई', mr: 'झाली', en: 'Done' },
  privacy:        { hi: '🔒 आवाज़ लिखने के बाद तुरंत मिटा दी जाती है। लोकेशन नहीं ली जाती।', mr: '🔒 आवाज लिहून झाल्यावर लगेच पुसला जातो. लोकेशन घेतले जात नाही.', en: '🔒 Voice is deleted right after it is written down. No location is collected.' },
  listening:      { hi: 'सुन रहे हैं…', mr: 'ऐकत आहे…', en: 'Listening…' },
  processing:     { hi: 'समझ रहे हैं…', mr: 'समजून घेत आहे…', en: 'Understanding…' },
  unclear:        { hi: 'आवाज़ साफ़ नहीं आई, फ़ोन पास रखकर दोबारा बोलिए।', mr: 'आवाज स्पष्ट आला नाही, फोन जवळ धरून पुन्हा बोला.', en: 'The voice was not clear. Hold the phone closer and speak again.' },
  retry:          { hi: 'दोबारा बोलें', mr: 'पुन्हा बोला', en: 'Speak again' },
  useForm:        { hi: 'बटन से भरें', mr: 'बटणाने भरा', en: 'Fill with buttons' },
  isCorrect:      { hi: 'सही है?', mr: 'बरोबर आहे का?', en: 'Is this correct?' },
  yes:            { hi: 'हाँ', mr: 'हो', en: 'Yes' },
  change:         { hi: 'बदलो', mr: 'बदला', en: 'Change' },
  skip:           { hi: 'छोड़ें', mr: 'सोडा', en: 'Skip' },
  save:           { hi: 'सेव करें', mr: 'सेव्ह करा', en: 'Save' },
  speakChange:    { hi: 'बोलकर बदलें', mr: 'बोलून बदला', en: 'Correct by voice' },
  whichWoman:     { hi: 'कौन सी महिला?', mr: 'कोणत्या महिला?', en: 'Which woman?' },
  notInList:      { hi: 'सूची में नहीं', mr: 'यादीत नाही', en: 'Not in list' },
  review:         { hi: 'जाँच करें', mr: 'तपासा', en: 'Check' },
  saved:          { hi: 'सेव हो गया', mr: 'सेव्ह झाले', en: 'Saved' },
  pendingSync:    { hi: 'भेजना बाकी', mr: 'पाठवणे बाकी', en: 'Pending sync' },
  synced:         { hi: 'भेज दिया', mr: 'पाठवले', en: 'Synced' },
  awaitingStt:    { hi: 'नेटवर्क पर लिखा जाएगा', mr: 'नेटवर्क आल्यावर लिहिले जाईल', en: 'Will transcribe when online' },
  offline:        { hi: 'नेटवर्क नहीं है — फ़ोन पर सुरक्षित रखा है', mr: 'नेटवर्क नाही — फोनवर सुरक्षित ठेवले', en: 'Offline — kept safely on the phone' },
  offlineSaved:   { hi: 'नेटवर्क नहीं है। आवाज़ फ़ोन पर ताले में रखी है, नेटवर्क आने पर लिखी जाएगी।', mr: 'नेटवर्क नाही. आवाज फोनवर कुलूपबंद ठेवला आहे, नेटवर्क आल्यावर लिहिला जाईल.', en: 'No network. The voice is locked on the phone and will be written down when online.' },
  register:       { hi: 'रजिस्टर', mr: 'रजिस्टर', en: 'Register' },
  exportCsv:      { hi: 'CSV फ़ाइल', mr: 'CSV फाइल', en: 'CSV file' },
  print:          { hi: 'प्रिंट', mr: 'प्रिंट', en: 'Print' },
  whatsapp:       { hi: 'WhatsApp पर भेजें', mr: 'WhatsApp वर पाठवा', en: 'Share on WhatsApp' },
  back:           { hi: 'वापस', mr: 'मागे', en: 'Back' },
  home:           { hi: 'होम', mr: 'होम', en: 'Home' },
  referTitle:     { hi: 'रेफ़र करें', mr: 'रेफर करा', en: 'Refer' },
  referNote:      { hi: 'यह रेफ़र करने की सलाह है, बीमारी की पहचान नहीं।', mr: 'हा रेफर करण्याचा सल्ला आहे, निदान नाही.', en: 'This is a prompt to refer, not a diagnosis.' },
  understood:     { hi: 'समझ गई', mr: 'समजले', en: 'Understood' },
  nextVisitSay:   { hi: 'अगली विज़िट {date} को है। {name} को याद दिलाइए।', mr: 'पुढची भेट {date} रोजी आहे. {name} यांना आठवण करून द्या.', en: 'Next visit is on {date}. Please remind {name}.' },
  noNextVisit:    { hi: 'विज़िट सेव हो गई। धन्यवाद।', mr: 'भेट सेव्ह झाली. धन्यवाद.', en: 'Visit saved. Thank you.' },
  newVisit:       { hi: 'नई विज़िट', mr: 'नवीन भेट', en: 'New visit' },
  notSpoken:      { hi: 'नहीं बोला', mr: 'बोलले नाही', en: 'Not spoken' },
  ok:             { hi: 'ठीक', mr: 'ठीक', en: 'OK' },
  // field labels
  f_woman:        { hi: 'महिला', mr: 'महिला', en: 'Woman' },
  f_monthsPregnant:{ hi: 'महीने', mr: 'महिने', en: 'Months' },
  f_bp:           { hi: 'बीपी', mr: 'बीपी', en: 'BP' },
  f_weightKg:     { hi: 'वज़न', mr: 'वजन', en: 'Weight' },
  f_symptoms:     { hi: 'तकलीफ़', mr: 'त्रास', en: 'Symptoms' },
  f_ifaGiven:     { hi: 'आयरन गोली (IFA)', mr: 'लोह गोळी (IFA)', en: 'IFA tablets' },
  f_nextVisit:    { hi: 'अगली विज़िट', mr: 'पुढची भेट', en: 'Next visit' },
  // single-field questions
  q_woman:        { hi: 'किस महिला की विज़िट थी? नाम बोलिए।', mr: 'कोणत्या महिलेची भेट होती? नाव सांगा.', en: 'Whose visit was it? Say the name.' },
  q_monthsPregnant:{ hi: 'कितने महीने की गर्भवती है?', mr: 'किती महिन्यांची गर्भवती आहे?', en: 'How many months pregnant?' },
  q_bp:           { hi: 'बीपी कितना था?', mr: 'बीपी किती होता?', en: 'What was the BP?' },
  q_weightKg:     { hi: 'वज़न कितना था?', mr: 'वजन किती होते?', en: 'What was the weight?' },
  q_symptoms:     { hi: 'कोई तकलीफ़? जैसे सूजन, खून, सिरदर्द।', mr: 'काही त्रास? जसे सूज, रक्तस्राव, डोकेदुखी.', en: 'Any problems? Like swelling, bleeding, headache.' },
  q_ifaGiven:     { hi: 'आयरन की गोली दी?', mr: 'लोहाची गोळी दिली का?', en: 'Were IFA tablets given?' },
  q_nextVisit:    { hi: 'अगली विज़िट किस तारीख को है?', mr: 'पुढची भेट कोणत्या तारखेला आहे?', en: 'What date is the next visit?' },
  // read-back fragments
  rb_months:      { hi: '{n} महीने की गर्भवती', mr: '{n} महिन्यांची गर्भवती', en: '{n} months pregnant' },
  rb_bp:          { hi: 'बीपी {s} बाय {d}', mr: 'बीपी {s} बाय {d}', en: 'BP {s} by {d}' },
  rb_weight:      { hi: 'वज़न {n} किलो', mr: 'वजन {n} किलो', en: 'weight {n} kilo' },
  rb_digits:      { hi: 'यानी {digits}', mr: 'म्हणजे {digits}', en: 'that is {digits}' },
  rb_ifaYes:      { hi: 'आयरन की गोली दी', mr: 'लोहाची गोळी दिली', en: 'IFA tablets given' },
  rb_ifaNo:       { hi: 'आयरन की गोली नहीं दी', mr: 'लोहाची गोळी दिली नाही', en: 'IFA tablets not given' },
  rb_noSymptoms:  { hi: 'कोई तकलीफ़ नहीं', mr: 'काही त्रास नाही', en: 'no problems' },
  rb_nextVisit:   { hi: 'अगली विज़िट {date}', mr: 'पुढची भेट {date}', en: 'next visit {date}' },
  rb_choose:      { hi: 'क्या यह {a} है या {b}?', mr: 'या {a} आहेत की {b}?', en: 'Is this {a} or {b}?' },
  kg:             { hi: 'किलो', mr: 'किलो', en: 'kg' },
  monthsUnit:     { hi: 'महीने', mr: 'महिने', en: 'months' },
  given:          { hi: 'दी', mr: 'दिली', en: 'Given' },
  notGiven:       { hi: 'नहीं दी', mr: 'नाही दिली', en: 'Not given' },
  none:           { hi: 'कोई नहीं', mr: 'काही नाही', en: 'None' },
  enterNumber:    { hi: 'नंबर दबाएं', mr: 'नंबर दाबा', en: 'Enter number' },
  systolic:       { hi: 'ऊपर का', mr: 'वरचा', en: 'Upper' },
  diastolic:      { hi: 'नीचे का', mr: 'खालचा', en: 'Lower' },
  dayOfMonth:     { hi: 'तारीख', mr: 'तारीख', en: 'Day' },
  confirmAll:     { hi: 'सब सही है — सेव करें', mr: 'सर्व बरोबर — सेव्ह करा', en: 'All correct — save' },
  devPanel:       { hi: 'डेवलपर पैनल', mr: 'डेव्हलपर पॅनल', en: 'Developer panel' },
  micBlocked:     { hi: 'माइक की अनुमति नहीं मिली। बटन से भरें।', mr: 'माइकची परवानगी मिळाली नाही. बटणाने भरा.', en: 'Microphone permission denied. Use the buttons.' },
};

// The old 'bolo.lang' key is still read once so an existing device keeps its language.
let current = localStorage.getItem('saarthi.lang') || localStorage.getItem('bolo.lang') || 'hi';
export const getLang = () => current;
export function setLang(l) { current = l; localStorage.setItem('saarthi.lang', l); document.documentElement.lang = l; }

export function t(key, vars = {}, lang = current) {
  const entry = S[key];
  let s = entry ? (entry[lang] ?? entry.hi) : key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

const MONTHS = {
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  mr: ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
export function formatDate(iso, lang = current) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[lang][m - 1]}`;
}
