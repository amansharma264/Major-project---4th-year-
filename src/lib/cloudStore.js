import { createHash, createHmac, timingSafeEqual, randomBytes, scryptSync } from 'node:crypto';

export function ownerHash(password, origin) {
  return scryptSync(password, origin, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString(
    'hex',
  );
}

export const hosted = () => process.env.VERCEL === '1' || process.env.VAULT_CLOUD === '1';
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const random = () => randomBytes(32).toString('hex');
export function equal(a, b) {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    a.length === 64 &&
    b.length === 64 &&
    timingSafeEqual(digestBytes(a), digestBytes(b))
  );
}
const digestBytes = (value) => createHash('sha256').update(value).digest();
export function sign(value) {
  const key = process.env.VAULT_CLOUD_DEVICE_KEY;
  if (!/^[a-f0-9]{64}$/.test(key || '')) throw Error('Device missing');
  return createHmac('sha256', key).update(value).digest('hex');
}

export async function command(...args) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/.test(url || '') || !token) throw Error('Redis missing');
  const response = await fetch(url, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw Error('Redis unavailable');
  const body = await response.json();
  if (body.error || !Object.hasOwn(body, 'result')) throw Error('Redis command failed');
  return body.result;
}

// Optimistic compare-and-set: retry on a concurrent heartbeat, never double-spend a ticket.
const commit = `if (redis.call('GET',KEYS[1]) or '') ~= ARGV[1] then return 0 end
redis.call('SET',KEYS[1],ARGV[2],'EX',86400)
return 1`;
export function namespace() {
  const identity = process.env.VAULT_OWNER_HASH || process.env.VAULT_OWNER_ID || '';
  return 'ts:' + sign(`state:${process.env.VAULT_ORIGIN}:${identity}`).slice(0, 24) + ':';
}
export async function transaction(change, run = command) {
  const key = namespace() + 'state';
  for (let i = 0; i < 5; i++) {
    const before = await run('GET', key);
    const state = before
      ? JSON.parse(before)
      : { lastHeartbeat: 0, attempts: 0, lockedUntil: 0, history: [] };
    const result = change(state, Date.now());
    const after = JSON.stringify(state);
    if (before === after || (await run('EVAL', commit, 1, key, before || '', after)) === 1)
      return result;
  }
  throw Error('Busy');
}
export function log(state, text, now) {
  state.history.unshift({ text, time: new Date(now).toISOString() });
  state.history.length = Math.min(32, state.history.length);
}
export function verifyPin(state, now, verified) {
  if (state.lockedUntil > now) return 429;
  if (state.lockedUntil) {
    state.attempts = 0;
    state.lockedUntil = 0;
  }
  state.ticket = null;
  if (!verified) {
    if (++state.attempts >= 3) state.lockedUntil = now + 30000;
    log(state, state.lockedUntil ? 'Keypad locked' : 'PIN rejected', now);
    return state.lockedUntil ? 429 : 403;
  }
  state.attempts = 0;
  if (!(state.pending?.until > now)) return 409;
  state.ticket = { value: random(), until: now + 30000 };
  log(state, 'PIN accepted', now);
  return 200;
}
export function redeem(state, now, pending, ticket, session) {
  if (
    !pending ||
    state.pending?.hash !== digest(pending) ||
    !(state.pending.until > now) ||
    !(state.ticket?.until > now) ||
    !equal(ticket, state.ticket.value) ||
    state.lockedUntil > now
  )
    return false;
  state.pending = state.ticket = state.usb = null;
  state.session = {
    hash: digest(session),
    issuedAt: now,
    expiresAt: now + 86400000,
    until: now + 300000,
    grace: 0,
  };
  return true;
}
export function active(state, now, token) {
  const s = state.session;
  if (!s) return false;
  if (s.until <= now || s.expiresAt <= now || (s.grace && now - state.lastHeartbeat > s.grace * 1000)) {
    state.session = null;
    return false;
  }
  return !!token && s.hash === digest(token);
}
