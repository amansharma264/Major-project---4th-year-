import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const challenges = (globalThis.vaultChallenges ??= new Map());
export function issueChallenge() {
  const nonce = randomBytes(16).toString('hex');
  if (challenges.size >= 128) challenges.delete(challenges.keys().next().value);
  challenges.set(nonce, Date.now() + 30000);
  return nonce;
}

export function pairedKey() {
  const key = process.env.ESP32_PAIRING_KEY;
  if (!key) throw new Error('Run the local device setup script.');
  return key;
}

export function legacyToken() {
  return process.env.VAULT_LEGACY_DEVICE === '1' ? process.env.ESP32_DEVICE_TOKEN : null;
}

export async function readDevice(request, action) {
  const nonce = request.headers.get('x-vault-nonce');
  const raw = await request.text();
  if (raw.length > 2048) return null;
  if (nonce) {
    if (!(challenges.get(nonce) > Date.now())) return null;
    const expected = createHmac('sha256', pairedKey()).update(`${action}:${nonce}:${raw}`).digest();
    const received = Buffer.from(request.headers.get('x-vault-signature') || '', 'hex');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    challenges.delete(nonce);
  } else {
    const token =
      request.headers.get('x-esp32-token') ||
      request.headers.get('authorization')?.replace('Bearer ', '');
    if (!token || token !== legacyToken()) return null;
  }
  try {
    return { paired: !!nonce, data: JSON.parse(raw || '{}') };
  } catch {
    return null;
  }
}

export function localBrowser(request) {
  const host = request.headers.get('host') || '';
  const address = request.headers.get('x-forwarded-for');
  return (
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
    (!address || ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)) &&
    request.headers.get('sec-fetch-site') === 'same-origin'
  );
}
