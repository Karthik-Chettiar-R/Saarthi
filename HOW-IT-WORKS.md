# How Saarthi works, end to end

This walks through one antenatal visit, from tapping the microphone to the row in the register, and names the file that handles each step.

The example note used throughout:

> "Sunita ben, saat mahina, BP 150 by 100, pairon mein soojan, IFA li hai, agli visit 15 tareekh"

---

## The big picture

```mermaid
flowchart TD
    A[Start screen: one tap] --> B[Home: mic + today's visits]
    B -->|tap mic| C[Record: waveform, timer, live Web Speech]
    C -->|tap again / 60 s| D{Audio level OK?}
    D -->|too quiet / noisy| E[Say: Aawaz saaf nahi aayi... Retry]
    E -->|2nd failure| F[Big-button form]
    D -->|ok| G{Got a transcript?}
    G -->|no, offline| H[Encrypt audio, queue it, go home]
    G -->|no, online| E
    G -->|yes| I[Delete audio]
    I --> J[Normalise numbers + local parser]
    J --> K{Online and LLM configured?}
    K -->|yes| L[Gemini JSON extraction, checked against transcript]
    K -->|no| M[Local result only]
    L --> N[Merge + confidence]
    M --> N
    N --> O[Review: confirm field by field, voice or buttons]
    F --> O
    O --> P[Danger rules on confirmed values]
    P --> Q[Save to IndexedDB: pending sync]
    Q -->|rule fired| R[Red full-screen referral prompt]
    Q --> S[Spoken next-visit reminder]
    R --> S
    Q -.->|when online| T[Sync to server]
    H -.->|when online| U[Server STT, delete audio, mark for review]
```

**Where the code runs**

| Part | Runs on | Files |
|---|---|---|
| Everything the worker sees and hears | The phone (PWA, plain ES modules, no build step) | `public/` |
| Offline storage | The phone (IndexedDB) | `public/js/db.js`, `vault.js` |
| API keys, LLM call, Sarvam/Whisper proxy, sync sink | Node server | `server.js` |

The phone never holds an API key. With no server keys set, the app still works fully offline using its own parser.

---

## 1. Opening the app

**Files:** `index.html`, `js/app.js` → `boot()`

1. `boot()` loads `config/lexicon.json` (words) and `config/danger-rules.json` (rules). It also asks the server `GET /api/config` which optional services exist (`llm`, `stt.sarvam`, `stt.whisper`). If the server is unreachable, it assumes none.
2. A full-screen **start button** appears. Browsers only allow speech output after the user touches the page, so the first tap unlocks text-to-speech.
3. After the tap, the home screen renders and the phone says **"नमस्ते। विज़िट के बाद बोलना शुरू करें।"** (`i18n.js` → `greet`).
4. The service worker (`sw.js`) caches the app shell, so the app opens with no network next time.

**Home screen** (`renderHome()`):
- A one-line privacy notice.
- A big mic button.
- Today's visit list, from the demo roster in `roster.js`. Tapping a name **pre-selects** that woman, which is used if the note doesn't say her name.
- Any offline recordings that have since been transcribed, listed under "जाँच करें".
- A "बटन से भरें" button for the form.

Language chips (हिंदी / मराठी / English) switch all text, the speech voice and the recognition language (`i18n.js` → `LANGS`). Hindi is the default, and the choice is remembered in `localStorage`.

---

## 2. Recording

**Files:** `js/recorder.js`, `js/stt.js`, `app.js` → `toggleRecording()` / `stopRecording()`

When the worker taps the mic:

- **Recorder** opens the microphone with echo cancellation, noise suppression and auto-gain.
  - It draws a live **waveform** (40 bars from an `AnalyserNode`) and a **timer** ("0:12 / 1:00").
  - It keeps raw audio samples **in memory only** and records the loudness of every ~0.1 s frame.
  - At **60 seconds** it stops on its own (`maxRecordSeconds`).
- **Web Speech API** (the default speech-to-text) runs at the same time in `hi-IN` / `mr-IN` / `en-IN`. Words appear live under the mic.
  - Android Chrome stops listening after a pause, so `WebSpeechSession` restarts it until the worker taps stop.

When the worker taps again (or hits 60 s):

### 2a. Audio level check: before any processing

`recorder.js` → `analyseLevels()`:

- **noise floor** = the quietest 15% of frames
- **speech level** = the loudest 10% of frames
- `speech < 0.012` → **too quiet**
- `speech ÷ noise < 2.2` → **too noisy**

Thresholds are in `config/app-config.js`. If the check fails, the phone says **"आवाज़ साफ़ नहीं आई, फ़ोन पास रखकर दोबारा बोलिए।"** and shows "दोबारा बोलें" (retry) and "बटन से भरें" (form). If Web Speech caught some text anyway, a third button lets the worker continue with it.

**Second failure → form.** After two failures in a row (`failuresBeforeForm: 2`), the app opens the big-button form automatically.

### 2b. Silence trimming and audio format

The recorder:
- cuts silent frames from the start and end, keeping 0.3 s of padding;
- downsamples to 16 kHz mono;
- encodes a WAV.

This WAV only matters for Sarvam/Whisper or for offline storage.

### 2c. Getting the text (pluggable speech-to-text)

`stt.js` has three providers. You choose one in `app-config.js` or in the dev panel.

| Provider | How |
|---|---|
| `webspeech` (default) | The live transcript from above. |
| `sarvam` | WAV → `POST /api/stt` → server → Sarvam API. |
| `whisper` | WAV → `POST /api/stt` → server → any Whisper-compatible endpoint. |

If Web Speech gave nothing but a server provider is configured and the phone is online, the WAV is sent there as a fallback. The **raw transcript is always kept** on the visit record.

### 2d. Offline

If there's no network and no transcript:

1. The WAV is encrypted with **AES-GCM** (`vault.js`). The key is created on the phone as *non-extractable* and stored in IndexedDB, so the key bytes can't be read out.
2. The encrypted audio goes into the `audioQueue` store, with a placeholder visit marked `awaiting_transcription`.
3. The phone says the audio is locked on the phone and will be written down when online.

When the connection returns, `sync.js` takes over:

1. It decrypts the audio and sends it to the configured `offlineProvider` (Sarvam or Whisper).
2. It **deletes the audio** and saves the transcript.
3. It marks the visit `needs_review`, so the visit appears on the home screen for the worker to confirm.

Web Speech can't transcribe a saved recording, so this step needs Sarvam or Whisper on the server.

### 2e. Privacy

- In the normal online path the audio exists only in memory. It is dropped (`wav = null`) as soon as there is a transcript or a failure.
- Nothing asks for location.
- The server parses uploaded audio in memory and never writes it to disk.

---

## 3. Understanding the note

**Files:** `numbers.js`, `fuzzy.js`, `extract-local.js`, `extract.js`, `server.js`

### 3a. Number normalisation (`numbers.js`)

All number words become digits before any field is read. The tables cover 0–99 in Hindi and Marathi (Devanagari and romanised) plus English, along with these special words:

| Spoken | Becomes |
|---|---|
| ek sau pachas / एक सौ पचास | 150 |
| डेढ़ सौ (dedh sau) | 150 |
| सवा सौ / साढ़े सात / पौने दो सौ | 125 / 7.5 / 175 |
| एकशे चाळीस (Marathi) | 140 |
| one forty (Indian English) | 140 |
| ५२ (Devanagari digits) | 52 |
| saat mahina | 7 mahina |

It refuses to guess:
- **"IFA de do"** stays as is, because *do* here means "give", not 2. Ambiguous words like *do*, *so* and *sat* count as numbers only next to another number or a unit such as *mahine* or *kilo*.
- **"do teen din"** ("2 or 3 days") is left as words.

The example becomes:
`Sunita ben, 7 mahina, BP 150 by 100, pairon mein soojan, IFA li hai, agli visit 15 tareekh`

### 3b. On-device parser (`extract-local.js`)

This parser always runs and works offline. It reads each field using the word lists in `config/lexicon.json`, which you can extend without touching code.

| Field | How it is found | Example result |
|---|---|---|
| Next visit | Done **first**, then blanked out so its numbers aren't reused. Handles "agli visit / पुढची भेट + day", "5 डिसेंबर", and "2 hafte baad". A bare day means its next occurrence after today. | `2026-12-15` |
| Woman | Fuzzy match against the roster (see 3c); keeps the **top two**. | Sunita Devi / Sunita Jadhav |
| BP | A `NNN by/बाय/over// NN` pair inside sensible ranges (systolic 60–260, diastolic 30–160 and lower than systolic). Higher confidence when it follows "BP / बीपी / रक्तदाब". | 150/100 |
| Weight | "wajan/वजन/weight … N", or "N kilo". Range 25–150. | — (not said) |
| Months | "N mahine/महीने/महिने", or an ordinal like "सातवां महीना". Ignored if followed by "baad" (that's a date, not a pregnancy month). | 7 |
| Symptoms | Synonym lists per symptom, with **negation**: "khoon nahi aaya" is *not* bleeding. | swelling |
| IFA | "IFA/आयरन/लोह" plus "li/di/दिली" → yes; plus "nahi/नाही" → no. | yes |

Each field gets a `value`, a `confidence` between 0 and 1, and the `evidence` (the words it came from). **Anything not spoken stays `null`.**

### 3c. Name matching (`fuzzy.js`)

Names arrive in either script with many spellings. To compare them, both sides are reduced to a rough phonetic key:

1. Devanagari is transliterated to Latin (`सुनीता` → `sunita`).
2. Vowel length, aspiration (kh→k) and doubled letters are collapsed, plus swaps like w→v and z→j.

Then:
- Each spoken word is compared to each roster first name and alias using Jaro-Winkler similarity.
- A matching surname adds a bonus.
- If the top two scores are within 0.12 of each other, the app asks the worker to choose between them.

"Sunita ben" scores equally for Sunita Devi and Sunita Jadhav, so the worker is asked which one.

### 3d. LLM extraction (optional, when online)

**Phone → `POST /api/extract` → `server.js` → Gemini.** The server sends:
- the transcript;
- today's date (to resolve "15 tareekh");
- the roster (IDs, Latin and Devanagari names);
- a **JSON schema** through structured output (`generationConfig.responseSchema` with `responseMimeType: application/json`), so the reply is JSON only.
 
Settings: model `gemini-2.5-flash` (override with `GEMINI_MODEL`) and temperature `0.2`. If the reply is blocked, cut off or is not valid JSON, the server returns an error and the app uses the local result.

The system prompt tells the model to:
- fill only what was said and use `null` otherwise;
- attach the **exact words** from the transcript as evidence for every value;
- ignore negated symptoms;
- never diagnose or assess risk.

### 3e. "Never invent" check (`extract.js` → `validateLLM()`)

The app doesn't trust the LLM output as is. Each value must be supported by the transcript:

- **Numbers** (BP, weight, months, visit day) must appear as digits in the normalised transcript. If the LLM says weight 55 and nobody said 55, it is **dropped**.
- **Symptoms, IFA and dates** need their evidence quote to exist in the transcript.
- **The woman's ID** must exist in the roster and be a plausible fuzzy match for what was said.

Dropped values are listed in the dev panel log.

### 3f. Merging and confidence (`extract.js` → `merge()`)

| Situation | Result |
|---|---|
| Parser and LLM agree | Value kept, confidence ≥ 0.9 → **green** |
| Only one of them found it | Value kept, confidence capped at 0.75 → **amber** |
| They disagree | LLM value, confidence 0.5 → **amber**, and the parser's value is shown as "? alternative" |
| Neither found it | Empty → **asked for** |

Green starts at `highConfidence: 0.8` (set in `app-config.js`).

If the note gave no name but a woman was pre-selected on the home screen, she is used, at amber confidence.

---

## 4. Review and confirmation

**File:** `app.js` → `startReview()`, `runReview()`, `ask()`, `confirmValue()`, `askMissing()`, `chooseWoman()`, `editor()`

The review screen shows **one card per field**:

| Mark | Meaning |
|---|---|
| 🟢 | High confidence |
| 🟠 | Uncertain |
| ❔ | Not spoken |
| ✅ | Confirmed |
| ➖ | Skipped |

The phone first says a short summary, e.g. *"सुनीता देवी, सात महीने की गर्भवती, बीपी एक सौ पचास बाय एक सौ"*. If the name is ambiguous, the summary leaves it out.

Then the app walks the fields in order: **woman → months → BP → weight → symptoms → IFA → next visit**. For each one it does one of the following.

**Two possible women.** It asks *"क्या यह सुनीता देवी है या सुनीता जाधव?"* and shows both names as big buttons, plus "सूची में नहीं" (not in list). The worker can tap or say the name. Picking one counts as confirmation.

**Value present.** It reads the value back and asks **"सही है?"**:
- Numbers are said as a number *and then digit by digit*. For example: *"बीपी एक सौ पचास बाय एक सौ. यानी एक, पाँच, शून्य बाय एक, शून्य, शून्य. सही है?"*
- The worker sees two big buttons, **हाँ** and **बदलो**.
- After speaking, the phone listens about 6.5 s for a spoken answer (up to two tries). It accepts *haan / हाँ / हो / होय / ठीक / sahi / yes* or *nahi / नहीं / नाही / नको / galat / no* (`lexicon.json` → `yes`, `no`).
- Numbers and names are **never auto-accepted**, even when green.

**Value missing (or symptoms never mentioned).** It asks one question at a time, e.g. **"बीपी कितना था?"**:
- The worker can just answer by voice. The answer is parsed for **that field only**, then read back for confirmation.
- Or tap "बटन से भरें", or "छोड़ें" (skip: the field stays empty).
- For symptoms, answering "nahi" records "no problems".

**बदलो / "nahi".** This opens the **editor** for that field:
- At the top, a **single-field mic button** with the question. After two failed tries it switches to the keypad.
- Below it, a button-based input:

| Field | Input |
|---|---|
| Woman | Grid of all 8 roster names |
| Months | 1–9 buttons |
| BP | Number pad, upper then lower value |
| Weight | Number pad with decimal point |
| Symptoms | Icon toggles (🦶 🩸 🤕 👁️ 👶 …) and "कोई नहीं" (none) |
| IFA | Two big buttons: दी / नहीं दी |
| Next visit | Day number pad (shows the resulting date), plus +7 / +14 / +30 day buttons |

Typed numbers are also read back and confirmed. Symptoms and IFA from buttons count as confirmed immediately.

**Spoken corrections, at any time.** If, instead of yes/no, the worker says something like *"BP galat hai, ek sau chalis by assi"*:
1. `fieldsMentioned()` detects which fields the sentence talks about (here only **BP**).
2. Only those fields are re-parsed and replaced; everything else is untouched.
3. The corrected field goes back to "pending" and is read back for confirmation.

The same works from the "🎤 बोलकर बदलें" button at the top of the review screen, and when "nahi" is followed by a number ("nahi, 140 by 80" corrects the field being asked about). Tapping any card also lets the worker edit that field.

**Big-button form fallback.** This is the same review screen with voice listening switched off. Every missing field opens its editor directly, and questions are still spoken aloud. It is used after two failed recordings, if microphone permission is denied, or when the worker taps "बटन से भरें".

---

## 5. Danger signs: deterministic, never the LLM

**Files:** `danger.js`, `config/danger-rules.json`

Once every field is confirmed or skipped, the **confirmed** values are checked against the rules file. Running only on confirmed values means a misheard BP can't trigger a false referral.

```json
{ "id": "high_bp",
  "when": [ { "field": "bpSystolic", "op": ">=", "value": 140 },
            { "field": "bpDiastolic", "op": ">=", "value": 90 } ],
  "message": { "hi": "बीपी ज़्यादा है। कृपया {name} को पीएचसी रेफ़र करें और एएनएम को बताएं।", ... } }
```

A rule fires if **any** of its conditions is true. Conditions are number comparisons, `symptomsAny`, or `symptomsAll`. The shipped rules:

| Rule | Fires when |
|---|---|
| High BP | systolic ≥ 140 **or** diastolic ≥ 90 |
| Bleeding | bleeding reported |
| Headache with blurred vision | severe headache **and** blurred vision |
| Reduced baby movement | reduced fetal movement reported |
| Convulsions | convulsions reported |

You can edit, add or remove rules in the JSON without changing code.

---

## 6. Save, referral prompt, reminder

**File:** `app.js` → `finish()`, `dangerScreen()`, `doneScreen()`

1. **Save first.** The visit is written to IndexedDB (`visits` store) with status `pending_sync`. The record includes the fields, the raw transcript, the speech provider, language, per-field confidence and the rules that fired.
2. **If a rule fired**, a **red full-screen card** appears and the phone vibrates. The message is spoken twice: *"बीपी ज़्यादा है। कृपया सुनीता को पीएचसी रेफ़र करें और एएनएम को बताएं।"* Underneath: *"यह रेफ़र करने की सलाह है, बीमारी की पहचान नहीं।"* ("this is a prompt to refer, not a diagnosis"). The worker taps **"समझ गई"** to continue.
3. **Done screen.** A ✅ and a spoken reminder: *"अगली विज़िट पंद्रह दिसंबर को है। सुनीता को याद दिलाइए।"* Then a "नई विज़िट" (new visit) button.

---

## 7. Sync

**File:** `sync.js`; server `POST /api/sync`

Sync runs at startup, after each save, and whenever the phone comes back online (`online` event). Each run:

1. Transcribes any queued offline audio (see 2d).
2. Sends every `pending_sync` visit to the server. Dev-panel debug data stays on the phone; no audio or location is ever sent.
3. Marks the visits the server accepted as `synced`.

The demo server stores visits in `data/synced-visits.json`. In a real deployment this is where you'd connect to the state health system.

---

## 8. Register export

**Files:** `export.js`, `app.js` → `renderRegister()` (📋 button)

The table follows register columns: S.No, visit date, RCH ID, woman's name, husband, village, months, BP, weight, IFA, symptoms, danger sign / referred, next visit, sync status. Column headings follow the chosen language.

| Button | What it does |
|---|---|
| **WhatsApp पर भेजें** | Opens the Android share sheet with the CSV attached; the worker picks WhatsApp. Data is never put in a URL. Without the share sheet, the file downloads instead. |
| **CSV फ़ाइल** | UTF-8 with a BOM, so Excel shows Devanagari correctly. Cells starting with `= + - @` are escaped. |
| **प्रिंट** | Print-only stylesheet: just the table, headers and buttons hidden. |

Rows with a danger sign are shaded red.

---

## 9. Developer panel (hidden)

**Open it:** tap the title 5 times within 2.5 s, or long-press the title for 1.5 s.

It shows:
- the raw transcript (with provider and confidence) and the number-normalised text;
- audio levels (noise, speech, SNR, verdict) and any speech-to-text error;
- the on-device parser output, the raw LLM JSON, and the LLM output after the "never invent" check;
- the merged fields with confidence scores, the log of dropped values, the last spoken answer and corrections, and the rules that fired.

It also has:
- **Settings:** speech-to-text provider, offline-audio provider, extractor mode (`auto` / `llm` / `local`) and a TTS mute switch. These are saved per device.
- **▶ Run pipeline:** paste any transcript and run the whole flow without a microphone.
- **Sync now** and **Clear local data**.

---

## 10. Data at rest

| Where | What | Lifetime |
|---|---|---|
| Phone memory | Audio samples while recording | Dropped right after transcription or failure |
| IndexedDB `audioQueue` | AES-GCM encrypted WAV (offline only) | Deleted right after server transcription |
| IndexedDB `keys` | Non-extractable AES key | Stays on the device |
| IndexedDB `visits` | Fields, raw transcript, confidence, danger flags, debug | Until cleared |
| `localStorage` | Language choice, dev-panel settings | Until cleared |
| Server `data/synced-visits.json` | Synced visits without debug data | Demo sink |

---

## 11. Configuration cheat-sheet

| To change… | Edit |
|---|---|
| Danger thresholds and referral messages | `public/config/danger-rules.json` |
| Words for symptoms, fields, yes/no, negation | `public/config/lexicon.json` |
| Speech-to-text provider, LLM on/off, audio thresholds, green/amber cut-off | `public/config/app-config.js` (or the dev panel) |
| Screen text and spoken prompts (hi/mr/en) | `public/js/i18n.js` |
| Demo roster | `public/js/roster.js` |
| API keys | Server environment: `GEMINI_API_KEY`, `SARVAM_API_KEY`, `WHISPER_API_KEY` (see `README.md`) |

## 12. Testing

- `npm test` checks number normalisation, the sample-note extraction, negation, single-field correction, yes/no in three languages, dropping invented LLM values, the danger rules, and cross-script name matching (`tests/pipeline.test.js`).
- Without a microphone, use the dev panel's **Run pipeline**.
- For scripted yes/no answers, put them in `window.saarthiFakeHeard` in the browser console.
