// Encrypts offline recordings with AES-GCM. The key is generated on the device
// as non-extractable and stored in IndexedDB, so the raw key bytes can't be
// read out by page scripts or copied off the phone with the database.

import { getKey, setKey } from './db.js';

async function deviceKey() {
  let key = await getKey('audio');
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await setKey('audio', key);
  }
  return key;
}

export async function encryptBlob(blob) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deviceKey(), await blob.arrayBuffer());
  return { iv, data, type: blob.type };
}

export async function decryptBlob({ iv, data, type }) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await deviceKey(), data);
  return new Blob([plain], { type });
}
