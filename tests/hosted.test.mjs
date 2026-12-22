import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server.js';
import { cloud } from '../src/lib/cloud.js';
import { ownerHash, random, sign } from '../src/lib/cloudStore.js';

test('hosted owner, signed heartbeat, ticket exchange, replay and emergency lock', async (t) => {
  const origin = 'https://fixture.vercel.app',
    password = random();
  Object.assign(process.env, {
    VAULT_CLOUD: '1',
    VAULT_ORIGIN: origin,
    VAULT_CLOUD_DEVICE_KEY: random(),
    UPSTASH_REDIS_REST_URL: 'https://fixture.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: random(),
    VAULT_OWNER_HASH: ownerHash(password, origin),
    SUPABASE_URL: '',
  });
  const map = new Map();
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.equal(url, process.env.UPSTASH_REDIS_REST_URL);
    const [op, key, , id, prev, next] = JSON.parse(body);
    let result = map.get(key) ?? null;
    if (op === 'SET') {
      map.set(key, JSON.parse(body)[2]);
      result = 'OK';
    }
    if (op === 'GETDEL') map.delete(key);
    if (op === 'EVAL') {
      if (key.includes('INCR')) result = 1;
      else if ((map.get(id) || '') === prev) {
        map.set(id, next);
        result = 1;
      } else result = 0;
    }
    return Response.json({ result });
  });
  const call = (action, data, cookie = '', extra = {}) =>
    cloud(
      new NextRequest(origin + '/api/auth/' + action, {
        method: data ? 'POST' : 'GET',
        body: JSON.stringify(data),
        headers: {
          host: 'fixture.vercel.app',
          origin,
          'sec-fetch-site': 'same-origin',
          cookie,
          ...extra,
        },
      }),
      action,
    );
  const send = async (action, data) => {
    const challenge = random().slice(0, 32);
    const probe = await call('probe', {}, '', {
      'x-vault-challenge': challenge,
      'x-vault-device': sign('probe:' + challenge),
    });
    const nonce = probe.headers.get('x-vault-nonce');
    assert.equal(await probe.text(), sign('vault-setup:' + challenge + nonce));
    const headers = {
      'x-vault-nonce': nonce,
      'x-vault-signature': sign(`${action}:${nonce}:${JSON.stringify(data)}`),
    };
    assert.equal((await call(action, data, '', headers)).status, 200);
    assert.equal((await call(action, data, '', headers)).status, 401);
  };
  const beat = { rssi: -40, heap: 12345, uptime: 70, profiles: 1, version: '4.0' };
  assert.equal((await call('owner', { password }, '', { origin: 'https://example.org' })).status, 403);
  assert.equal((await call('status')).status, 401);
  const auth = await call('owner', { password });
  assert.equal(auth.status, 200);
  const cookie = auth.headers.get('set-cookie').split(';')[0];
  const previous = process.env.VAULT_OWNER_HASH;
  process.env.VAULT_OWNER_HASH = random();
  assert.equal((await call('status', undefined, cookie)).status, 401);
  process.env.VAULT_OWNER_HASH = previous;
  await send('heartbeat', beat);
  const waiting = (await (await call('status', undefined, cookie)).json()).hardware;
  assert.ok(waiting.pendingSeconds > 0 && waiting.pendingSeconds <= 180);
  assert.equal(waiting.unlockTicket, null);
  const progress = async (count, time, signature) => {
    const body = { count, time };
    return (
      await call('event', body, '', {
        'x-vault-signature': signature ?? sign('progress:' + JSON.stringify(body)),
      })
    ).status;
  };
  const dots = async () => (await (await call('status', undefined, cookie)).json()).hardware;
  const now = Date.now();
  assert.equal(await progress(1, now, random()), 401);
  assert.equal(await progress(5, now), 400);
  assert.equal(await progress(2, now), 200);
  assert.equal((await dots()).pinLength, 2);
  assert.equal(await progress(0, now + 1), 200);
  assert.equal(await progress(2, now), 409);
  assert.equal((await dots()).pinLength, 0);
  assert.equal(await progress(4, now + 2), 200);
  assert.equal((await dots()).unlockTicket, null);
  await send('submit', { verified: true });
  const { hardware } = await (await call('status', undefined, cookie)).json();
  assert.ok(hardware.unlockTicket);
  assert.equal(hardware.pinLength, 0);
  assert.equal(hardware.diagnostics, undefined);
  const login = await call('login', { ticket: hardware.unlockTicket }, cookie);
  assert.equal(login.status, 200);
  const session = login.headers.get('set-cookie').split(';')[0];
  assert.equal(
    (await (await call('status', undefined, session)).json()).hardware.diagnostics.version,
    '4.0',
  );
  await send('heartbeat', { ...beat, emergency: true });
  assert.equal((await call('status', undefined, session)).status, 401);
});
