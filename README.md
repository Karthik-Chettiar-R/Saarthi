# Saarthi (सार्थी)

A voice-first antenatal visit register (a PWA) for ASHA workers. Hindi is the default language, with Marathi and English options. **Demo data only:** the 8 women in `public/js/roster.js` are fictional.

## Run

```
npm install
npm start            # http://localhost:8080
npm test             # parser / danger-rule / anti-invention tests
```

Phones need HTTPS for the microphone (localhost is exempt). For a device test, put it behind any HTTPS tunnel.

Keys can live in a `.env` file next to `server.js` (it is read at startup; real environment vars win):

```
GEMINI_API_KEY=your-key-here
```

## Optional services (server env vars; keys never reach the phone)

| Var | Effect |
|---|---|
| `GEMINI_API_KEY` | Enables LLM extraction (`gemini-2.5-flash`, JSON-schema structured output). Without it the on-device parser does everything. |
| `GEMINI_MODEL` (`GEMINI_URL`) | Override the Gemini model or the API base URL. |
| `SARVAM_API_KEY` (`SARVAM_MODEL`, `SARVAM_URL`) | Sarvam speech-to-text, also used to transcribe recordings made offline. |
| `WHISPER_API_KEY` (`WHISPER_URL`, `WHISPER_MODEL`) | Any Whisper-compatible `/audio/transcriptions` endpoint. |

## Where things live

- `public/config/danger-rules.json`: editable danger-sign rules (deterministic, run on confirmed values only)
- `public/config/lexicon.json`: Hindi/Marathi/English words for fields, symptoms, yes/no, negation
- `public/config/app-config.js`: STT provider, extractor mode, audio thresholds
- `public/js/numbers.js`: number words → digits ("ek sau pachas", "डेढ़ सौ", "एकशे चाळीस") and back for read-back
- `public/js/extract-local.js`: offline parser; `extract.js` cross-checks LLM output against the transcript and drops anything not spoken
- `public/js/vault.js`: AES-GCM encryption (non-extractable device key) for audio recorded offline
- `server.js`: static host plus `/api/extract`, `/api/stt`, `/api/sync`

**Developer panel:** tap the title 5 times, or long-press it. It shows the raw transcript, normalised text, LLM JSON (raw and validated), confidence scores, audio levels and fired rules. It also lets you run the pipeline on typed text without a microphone.
