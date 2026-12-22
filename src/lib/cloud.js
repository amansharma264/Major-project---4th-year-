import { NextResponse } from 'next/server.js';
import {
  active,
  command,
  digest,
  equal,
  hosted,
  log,
  namespace,
  ownerHash,
  random,
  redeem,
  sign,
  transaction,
  verifyPin,
} from './cloudStore.js';

export { hosted };
const headers = { 'Cache-Control': 'private, no-store' };
const json = (body, status = 200) => NextResponse.json(body, { status, headers });
const denied = (status = 403) => json({ success: false, error: 'Request denied.' }, status);
const cookie = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth' };
const sessionName = '__Secure-ts_session',
  pendingName = '__Secure-ts_pending';
const owns = (s, t, token) => Boolean(token && s.pending?.until > t && s.pending.hash === digest(token));
const supabase = () => Boolean(process.env.SUPABASE_URL);
function accountHeaders() {
  const url = process.env.SUPABASE_URL;
  const apikey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url || '') || !apikey || !process.env.VAULT_OWNER_ID)
    throw Error('Account configuration missing');
  return { apikey };
}

async function owner(body) {
  const bucket = Math.floor(Date.now() / 60000);
  const attempts = await command(
    'EVAL',
    `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],65) end; return n`,
    1,
    namespace() + 'login:' + bucket,
  );
  if (attempts > 10) return denied(429);
  if (typeof body.password !== 'string' || !body.password) return denied();
  let access;
  if (supabase()) {
    const auth = await fetch(process.env.SUPABASE_URL + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: { ...accountHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: body.email, password: body.password }),
    });
    if (!auth.ok) return denied();
    const account = await auth.json();
    if (account.user?.id !== process.env.VAULT_OWNER_ID || !account.access_token) return denied();
    access = account.access_token;
  } else if (!equal(ownerHash(body.password, process.env.VAULT_ORIGIN), process.env.VAULT_OWNER_HASH))
    return denied();
  const pending = random();
  await transaction((s, t) => {
    s.pending = { hash: digest(pending), until: t + 180000, progressAt: t - 1 };
    s.usb = s.ticket = null;
  });
  const response = json({ success: true });
  response.cookies.set(pendingName, pending, { ...cookie, maxAge: 180 });
  if (access) response.cookies.set('__Secure-ts_backup', access, { ...cookie, maxAge: 3600 });
  return response;
}

async function backup(request, session) {
  if (!supabase() || !(await transaction((s, t) => active(s, t, session)))) return denied();
  const token = request.cookies.get('__Secure-ts_backup')?.value;
  if (!token) return denied(401);
  const uploading = request.method === 'POST';
  const data = uploading ? await request.text() : undefined;
  if (uploading && (data.length > 4200000 || !/^TS2:[A-Za-z0-9+/]+={0,2}$/.test(data)))
    return denied(400);
  const url =
    process.env.SUPABASE_URL +
    '/storage/v1/object/' +
    (uploading ? '' : 'authenticated/') +
    'vault-backups/' +
    process.env.VAULT_OWNER_ID +
    '/credentials.tsbackup';
  const response = await fetch(url, {
    method: request.method,
    redirect: 'error',
    cache: 'no-store',
    headers: {
      ...accountHeaders(),
      Authorization: `Bearer ${token}`,
      ...(uploading ? { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' } : {}),
    },
    body: data,
  });
  if (!response.ok) return denied(response.status);
  return uploading
    ? json({ success: true })
    : new Response(response.body, {
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      });
}

async function hardware(request, action) {
  const h = request.headers;
  if (action === 'probe') {
    const challenge = h.get('x-vault-challenge');
    if (
      !/^[0-9a-f]{32}$/.test(challenge || '') ||
      !equal(h.get('x-vault-device'), sign('probe:' + challenge))
    )
      return denied();
    const nonce = random().slice(0, 32);
    await command('SET', namespace() + nonce, '1', 'EX', 30);
    return new Response(sign('vault-setup:' + challenge + nonce), {
      headers: { ...headers, 'X-Vault-Nonce': nonce, 'Content-Length': '64' },
    });
  }
  const nonce = h.get('x-vault-nonce');
  const raw = await request.text();
  // Cosmetic only: signed, short-lived counts cannot mint tickets or keep a session alive.
  if (action === 'event') {
    if (raw.length > 96 || !equal(h.get('x-vault-signature'), sign('progress:' + raw)))
      return denied(401);
    const { count, time } = JSON.parse(raw);
    if (!Number.isInteger(count) || count < 0 || count > 4 || !Number.isSafeInteger(time))
      return denied(400);
    return transaction((s, t) => {
      const p = s.pending;
      if (!p || p.until <= t || s.lockedUntil > t || s.ticket)
        return new Response(null, { status: 204 });
      if (time <= (p.progressAt ?? 0) || time < t - 10000 || time > t + 2000) return denied(409);
      p.progressAt = time;
      p.count = count;
      return json({ success: true });
    });
  }
  if (
    raw.length > 2048 ||
    !/^([0-9a-f]{32})$/.test(nonce || '') ||
    !equal(h.get('x-vault-signature'), sign(`${action}:${nonce}:${raw}`)) ||
    !(await command('GETDEL', namespace() + nonce))
  )
    return denied(401);
  const data = JSON.parse(raw);
  if (action === 'submit') {
    if (typeof data?.verified !== 'boolean') return denied(400);
    return transaction((s, t) => verification(s, t, data.verified));
  }
  if (
    action !== 'heartbeat' ||
    !['rssi', 'heap', 'profiles', 'uptime'].every((k) => Number.isFinite(data?.[k]))
  )
    return denied(400);
  return transaction((s, t) => {
    active(s, t, null);
    if (t - s.lastHeartbeat > 75000) log(s, 'Hardware connected', t);
    s.lastHeartbeat = t;
    const { rssi, heap, profiles, uptime } = data;
    s.diagnostics = {
      rssi,
      heap,
      profiles,
      uptime,
      ssid: 'Private',
      version: String(data.version).slice(0, 10),
    };
    if (data.emergency === true) {
      s.session = s.pending = s.ticket = s.usb = null;
      log(s, 'Emergency lock', t);
    }
    return json({ success: true, locked: s.lockedUntil > t });
  });
}
function verification(s, t, valid) {
  if (s.pending) {
    s.pending.count = 0;
    s.pending.progressAt = Math.max(t, s.pending.progressAt ?? 0);
  }
  const status = verifyPin(s, t, valid);
  return json({ success: status === 200, locked: status === 429, attemptsLeft: 3 - s.attempts }, status);
}

async function browser(request, action) {
  const session = request.cookies.get(sessionName)?.value;
  const pending = request.cookies.get(pendingName)?.value;
  if (action === 'backup') return backup(request, session);
  if (action === 'logout') {
    if (session || pending)
      await transaction((s, t) => {
        if (active(s, t, session)) s.session = null;
        if (owns(s, t, pending)) s.pending = s.ticket = s.usb = null;
      });
    const response = json({ success: true, cloud: true, account: supabase() });
    for (const name of [sessionName, pendingName, '__Secure-ts_backup'])
      response.cookies.set(name, '', { ...cookie, maxAge: 0 });
    return response;
  }
  if (!session && !pending && action !== 'owner') return denied(401);
  const raw = request.method === 'POST' ? await request.text() : '';
  if (raw.length > 2048) return denied(413);
  const data = raw ? JSON.parse(raw) : {};
  if (action === 'owner') return owner(data);
  return transaction((s, t) => {
    const authorized = active(s, t, session);
    const waiting = owns(s, t, pending);
    if (action === 'status' || (action === 'session' && request.method === 'GET')) {
      if (!authorized && !waiting) return denied(401);
      const locked = s.lockedUntil > t;
      const wrongAttempts = s.lockedUntil && !locked ? 0 : s.attempts;
      return json({
        success: true,
        authenticated: authorized,
        hardware: {
          cloud: true,
          backups: supabase(),
          paired: waiting,
          pendingSeconds: waiting ? Math.ceil((s.pending.until - t) / 1000) : 0,
          locked,
          wrongAttempts,
          attemptsLeft: 3 - wrongAttempts,
          lockoutRemaining: Math.max(0, Math.ceil((s.lockedUntil - t) / 1000)),
          pinLength: waiting && !locked && t - s.pending.progressAt < 30000 ? (s.pending.count ?? 0) : 0,
          deviceConnected: t - s.lastHeartbeat < 75000,
          lastHeartbeat: s.lastHeartbeat,
          latestEvent: { type: wrongAttempts ? 'denied' : 'clear' },
          unlockTicket: waiting && s.ticket?.until > t ? s.ticket.value : null,
          ...(authorized ? { ip: 'HTTPS', diagnostics: s.diagnostics, history: s.history } : {}),
        },
      });
    }
    if (action === 'session') {
      if (
        !authorized ||
        ![1, 3, 5, 10, 15].includes(data.minutes) ||
        ![0, 90, 120, 180].includes(data.grace)
      )
        return denied(401);
      s.session.until = t + data.minutes * 60000;
      s.session.grace = data.grace;
      return json({ success: true });
    }
    if (!waiting) return denied(401);
    if (action === 'usb') {
      if (s.lockedUntil > t) return denied(429);
      if (data.start === true) {
        s.usb = { nonce: random().slice(0, 32), until: t + 30000 };
        return json({ nonce: s.usb.nonce, cloud: true });
      }
      if (
        !(s.usb?.until > t) ||
        data.nonce !== s.usb.nonce ||
        typeof data.verified !== 'boolean' ||
        !equal(data.signature, sign(`usb:${data.nonce}:${data.verified ? 'yes' : 'no'}`))
      )
        return denied();
      s.usb = null;
      return verification(s, t, data.verified);
    }
    if (action === 'login') {
      const id = random();
      if (!redeem(s, t, pending, data.ticket, id)) return denied(401);
      const response = json({ success: true });
      response.cookies.set(sessionName, id, { ...cookie, maxAge: 86400 });
      response.cookies.set(pendingName, '', { ...cookie, maxAge: 0 });
      return response;
    }
    return denied(404);
  });
}

export async function cloud(request, action) {
  try {
    if (!hosted()) return denied(404);
    const origin = process.env.VAULT_ORIGIN;
    if (!origin || origin !== 'https://' + request.headers.get('host')) return denied();
    if (['probe', 'heartbeat', 'submit', 'event'].includes(action))
      return await hardware(request, action);
    if (
      request.headers.get('sec-fetch-site') !== 'same-origin' ||
      (request.method === 'POST' && request.headers.get('origin') !== origin)
    )
      return denied();
    return await browser(request, action);
  } catch {
    return json({ error: 'Cloud service unavailable.' }, 503);
  }
}
