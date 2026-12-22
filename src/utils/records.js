import { decryptData, encryptData } from './crypto.js';

// Compare ciphertext in a single transaction to avoid overwriting another tab.
export async function database(previous, next) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('triple-shield', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('private');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error('Browser storage unavailable.'));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('private', next ? 'readwrite' : 'readonly');
      const store = tx.objectStore('private');
      const read = store.get('credentials');
      read.onsuccess = () => {
        if (!next) return;
        if (read.result !== previous) {
          tx.abort();
          return;
        }
        store.put(next, 'credentials');
      };
      tx.oncomplete = () => resolve(read.result);
      tx.onabort = () =>
        reject(Error('Save failed or another tab changed the vault. Close and reopen it.'));
    });
  } finally {
    db.close();
  }
}

export async function encodeRecords(entries, password) {
  const text = JSON.stringify({ format: 'credentials/1', entries });
  if (new TextEncoder().encode(text).length > 3 * 1024 * 1024) throw Error('Vault exceeds 3 MiB.');
  return encryptData(text, password);
}
export async function decodeRecords(text, password) {
  if (!text.startsWith('TS2:')) throw Error('Choose an encrypted credential backup.');
  const clear = await decryptData(text, password);
  if (!clear) throw Error('Incorrect vault password or corrupted backup.');
  const { format, entries } = JSON.parse(clear);
  if (
    format !== 'credentials/1' ||
    !Array.isArray(entries) ||
    entries.some(
      (item) =>
        !item ||
        typeof item.favorite !== 'boolean' ||
        !['title', 'username', 'password', 'url', 'folder', 'notes'].every(
          (field) => typeof item[field] === 'string',
        ),
    )
  )
    throw Error('Invalid credential backup.');
  return entries;
}
