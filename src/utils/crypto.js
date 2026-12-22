import CryptoJS from 'crypto-js';

const encoder = new TextEncoder();
const version = 'TS2:';

async function derive(passphrase, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptData(secretText, secretKey) {
  if (!crypto.subtle) throw Error('Use localhost or HTTPS for secure encryption.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(secretKey, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(secretText),
  );
  const data = new Uint8Array(28 + ciphertext.byteLength);
  data.set(salt);
  data.set(iv, 16);
  data.set(new Uint8Array(ciphertext), 28);
  return version + CryptoJS.enc.Base64.stringify(CryptoJS.lib.WordArray.create(data));
}

export async function decryptData(cipherText, secretKey) {
  try {
    if (cipherText.startsWith(version)) {
      const data = Uint8Array.from(atob(cipherText.slice(version.length)), (c) => c.charCodeAt(0));
      if (data.length < 45) return null;
      const key = await derive(secretKey, data.slice(0, 16));
      const clear = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: data.slice(16, 28) },
        key,
        data.slice(28),
      );
      return new TextDecoder().decode(clear);
    }
    if (!cipherText.startsWith('U2FsdGVkX1')) return null;
    const bytes = CryptoJS.AES.decrypt(cipherText, secretKey);
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch (e) {
    return null;
  }
}

// SHA-256 Hash Generation
export function generateSHA256(data) {
  return CryptoJS.SHA256(data).toString(CryptoJS.enc.Hex);
}

export const groups = {
  Lowercase: 'abcdefghijklmnopqrstuvwxyz',
  Uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  Digits: '0123456789',
  Symbols: '!@#$%^&*_-+=',
};
export function randomPassword(length = 24, sets = Object.values(groups)) {
  if (!Number.isInteger(length) || length < 12 || length > 64 || !sets.length)
    throw Error('Invalid password options');
  const alphabet = sets.join('');
  const limit = 256 - (256 % alphabet.length);
  let value;
  do {
    value = '';
    while (value.length < length) {
      const bytes = crypto.getRandomValues(new Uint8Array(64));
      for (const byte of bytes) {
        if (byte < limit) value += alphabet[byte % alphabet.length];
        if (value.length === length) break;
      }
    }
  } while (!sets.every((set) => [...value].some((c) => set.includes(c))));
  return value;
}
