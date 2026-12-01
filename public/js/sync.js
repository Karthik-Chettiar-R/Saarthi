// Background sync: uploads pending visits, and transcribes encrypted offline
// recordings once a connection is back (then deletes the audio).

import { allVisits, putVisit, allAudio, deleteAudio, getVisit } from './db.js';
import { decryptBlob } from './vault.js';
import { transcribeBlob } from './stt.js';

let running = false;

export async function syncNow({ config, onTranscribed, onChange, serverCaps }) {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    // 1. Offline recordings -> transcript (audio deleted right after).
    const provider = config.stt.offlineProvider;
    for (const item of await allAudio()) {
      if (!provider || !serverCaps?.stt?.[provider]) break;
      try {
        const wav = await decryptBlob(item.enc);
        const res = await transcribeBlob(wav, { provider, lang: item.lang, apiBase: config.apiBase });
        await deleteAudio(item.id);
        const v = await getVisit(item.visitId);
        if (v) {
          v.rawTranscript = res.text; v.sttProvider = provider; v.status = 'needs_review';
          await putVisit(v);
          onTranscribed?.(v);
        }
      } catch (e) { console.warn('offline transcription failed, will retry', e); }
    }
    // 2. Upload saved visits. No audio and no location is ever sent.
    const pending = (await allVisits()).filter(v => v.status === 'pending_sync');
    if (pending.length) {
      const res = await fetch(`${config.apiBase}/api/sync`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ visits: pending.map(stripForSync) }),
      });
      if (res.ok) {
        const { accepted = [] } = await res.json();
        for (const v of pending) if (accepted.includes(v.id)) { v.status = 'synced'; v.syncedAt = new Date().toISOString(); await putVisit(v); }
      }
    }
    onChange?.();
  } finally { running = false; }
}

function stripForSync(v) {
  const { debug, ...rest } = v; // dev-panel data stays on the phone
  return rest;
}
