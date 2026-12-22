import crypto from 'crypto';

export const SESSION_COOKIE_NAME = 'vault_session';

const SESSION_SECRET = process.env.SESSION_SECRET;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours
const active = (globalThis.vaultSessions ??= new Map());

export function generateSessionToken(data = {}) {
  const payload = {
    ...data,
    id: crypto.randomUUID(),
    authenticated: true,
    issuedAt: Date.now(),
    expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };

  const payloadBase64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadBase64)
    .digest('base64url');

  const now = Date.now();
  for (const [id, entry] of active) if (entry.until <= now) active.delete(id);
  active.set(payload.id, { minutes: 5, until: now + 300000 });
  return `${payloadBase64}.${signature}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadBase64, signature] = parts;

  const expectedSignature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadBase64)
    .digest('base64url');

  // Constant-time comparison to prevent timing attacks
  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (sigBuffer.length !== expectedBuffer.length) return null;
  if (!crypto.timingSafeEqual(sigBuffer, expectedBuffer)) return null;

  try {
    const payloadJson = Buffer.from(payloadBase64, 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson);

    if (
      !payload.authenticated ||
      !Number.isFinite(payload.expiresAt) ||
      Date.now() >= payload.expiresAt
    ) {
      return null; // Expired
    }

    const session = active.get(payload.id);
    if (!session || session.until <= Date.now()) return null;
    if (
      session.grace &&
      Date.now() - (globalThis.__vaultHardwareState?.lastHeartbeat || 0) > session.grace * 1000
    ) {
      active.delete(payload.id);
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function revokeAll() {
  active.clear();
}

export function revoke(token) {
  const session = verifySessionToken(token);
  if (session) active.delete(session.id);
}

export function touchSession(token, minutes, grace = 0) {
  const session = verifySessionToken(token);
  if (!session || ![1, 3, 5, 10, 15].includes(minutes)) return false;
  if (![0, 15, 30, 60].includes(grace)) return false;
  active.set(session.id, { minutes, grace, until: Date.now() + minutes * 60000 });
  return true;
}

export function getSessionCookieOptions(isLogout = false) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: isLogout ? 0 : SESSION_MAX_AGE_SECONDS,
  };
}
