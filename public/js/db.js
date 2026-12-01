// IndexedDB storage.
//   visits     : saved visit records (status: pending_sync | synced | awaiting_transcription)
//   audioQueue : AES-GCM encrypted recordings made offline (deleted after transcription)
//   keys       : the non-extractable device encryption key

const DB_NAME = 'saarthi', VERSION = 1;
const OLD_DB_NAME = 'bolo-register'; // pre-rename database, migrated once
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('visits')) db.createObjectStore('visits', { keyPath: 'id' }).createIndex('status', 'status');
      if (!db.objectStoreNames.contains('audioQueue')) db.createObjectStore('audioQueue', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('keys')) db.createObjectStore('keys');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).then(async db => { await migrateOldDb(db); return db; });
  return dbp;
}

// One-time migration: move visits, queued audio and the device key out of the
// old "bolo-register" database so a rename never loses a worker's records.
async function migrateOldDb(db) {
  const old = await openOld(OLD_DB_NAME);
  if (!old) return;
  const names = ['visits', 'audioQueue', 'keys'].filter(n => old.objectStoreNames.contains(n));
  if (!names.length) { old.close(); return; }
  const rows = await readAll(old, names);
  old.close();
  try {
    await new Promise((resolve, reject) => {
      const t = db.transaction(names, 'readwrite');
      for (const n of names) {
        const s = t.objectStore(n);
        const withKeyPath = s.keyPath != null;
        const list = rows[n]?.values || [];
        const keys = rows[n]?.keys || [];
        list.forEach((value, i) => {
          try { withKeyPath ? s.put(value) : s.put(value, keys[i]); }
          catch { try { s.put(value); } catch { /* skip unreadable record */ } }
        });
      }
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
    indexedDB.deleteDatabase(OLD_DB_NAME);
  } catch (e) {
    console.warn('old database migration skipped:', e.message);
  }
}

function openOld(name) {
  return new Promise(resolve => {
    let req;
    try { req = indexedDB.open(name); } catch { return resolve(null); }
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.length) { db.close(); indexedDB.deleteDatabase(name); return resolve(null); }
      resolve(db);
    };
  });
}

function readAll(db, names) {
  return new Promise(resolve => {
    const out = {};
    const t = db.transaction(names, 'readonly');
    const reqs = {};
    for (const n of names) {
      const s = t.objectStore(n);
      reqs[n] = { keys: s.getAllKeys(), values: s.getAll() };
    }
    // The request results are only readable once the transaction has completed.
    t.oncomplete = () => {
      for (const n of names) out[n] = { keys: reqs[n].keys.result || [], values: reqs[n].values.result || [] };
      resolve(out);
    };
    t.onerror = () => resolve(out);
  });
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode), s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}

export const putVisit = v => tx('visits', 'readwrite', s => s.put(v));
export const getVisit = id => tx('visits', 'readonly', s => s.get(id));
export const allVisits = () => tx('visits', 'readonly', s => s.getAll()).then(a => a.sort((x, y) => y.createdAt.localeCompare(x.createdAt)));
export const deleteVisit = id => tx('visits', 'readwrite', s => s.delete(id));

export const putAudio = a => tx('audioQueue', 'readwrite', s => s.put(a));
export const allAudio = () => tx('audioQueue', 'readonly', s => s.getAll());
export const deleteAudio = id => tx('audioQueue', 'readwrite', s => s.delete(id));

export const getKey = name => tx('keys', 'readonly', s => s.get(name));
export const setKey = (name, key) => tx('keys', 'readwrite', s => s.put(key, name));

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'v' + Date.now() + Math.random().toString(16).slice(2));
