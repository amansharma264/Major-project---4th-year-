import { encryptData, decryptData } from './crypto.js';
import CryptoJS from 'crypto-js';

const limit = 4 * 1024 * 1024;
export function parseArchive(text) {
  const match = /^TSF1:([a-f0-9]{32}|-):(TS2:[A-Za-z0-9+/]+={0,2})$/.exec(text);
  if (!match) throw Error('No supported encrypted file archive found.');
  return { nonce: match[1] === '-' ? '' : match[1], cipher: match[2] };
}
function key(password, nonce, proof) {
  if (!password || (nonce && !/^[a-f0-9]{64}$/.test(proof)))
    throw Error('Password and required board approval are needed.');
  return JSON.stringify(['TSF1', password, nonce, nonce ? proof : '']);
}
export async function pack(files, password, nonce, proof) {
  if (!files.length || files.length > 20 || files.reduce((n, f) => n + f.size, 0) > limit)
    throw Error('Select 1–20 files totaling up to 4 MiB.');
  const entries = await Promise.all(
    files.map(async (file) => ({
      name: file.name,
      data: CryptoJS.enc.Base64.stringify(
        CryptoJS.lib.WordArray.create(new Uint8Array(await file.arrayBuffer())),
      ),
    })),
  );
  return (
    `TSF1:${nonce || '-'}:` + (await encryptData(JSON.stringify(entries), key(password, nonce, proof)))
  );
}
export async function unpack(archive, password, proof) {
  const { nonce, cipher } = parseArchive(archive);
  const clear = await decryptData(cipher, key(password, nonce, proof));
  if (!clear) throw Error('Wrong password, wrong board or damaged archive.');
  const files = JSON.parse(clear);
  if (!Array.isArray(files) || !files.length || files.length > 20) throw Error('Invalid archive.');
  return files.map(({ name, data }) => {
    if (typeof name !== 'string' || typeof data !== 'string') throw Error('Invalid file entry.');
    return { name, bytes: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) };
  });
}
