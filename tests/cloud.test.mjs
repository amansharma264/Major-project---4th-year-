import test from 'node:test';
import assert from 'node:assert/strict';
import { transaction, random, digest, redeem, verifyPin, active } from '../src/lib/cloudStore.js';

test('two cloud workers cannot redeem one hardware unlock twice', async () => {
  process.env.VAULT_CLOUD_DEVICE_KEY = random();
  const pending = random(),
    session = random();
  let value = null;
  const redis = async (op, ...args) => {
    if (op === 'GET') return value;
    if (args[3] !== (value || '')) return 0;
    value = args[4];
    return 1;
  };
  const ticket = await transaction((s, t) => {
    assert.equal(verifyPin(s, t, true), 409);
    s.pending = { hash: digest(pending), until: t + 60000 };
    assert.equal(verifyPin(s, t, true), 200);
    return s.ticket.value;
  }, redis);
  const claim = (owner) => transaction((s, t) => redeem(s, t, owner, ticket, session), redis);
  assert.equal(await claim(random()), false);
  const results = await Promise.all([claim(pending), claim(pending)]);
  assert.equal(results.filter(Boolean).length, 1);
  const s = JSON.parse(value);
  assert(active(s, Date.now(), session));
  assert(!active(s, s.session.until, session));
  assert(!active(s, Date.now(), session));
});

test('cloud PIN cooldown and missed heartbeat invalidate access', () => {
  const state = { history: [], attempts: 0, lockedUntil: 0, lastHeartbeat: 1 };
  for (const code of [403, 403, 429]) assert.equal(verifyPin(state, 1, false), code);
  assert.equal(verifyPin(state, 2000, true), 429);
  const token = random();
  state.session = { hash: digest(token), until: 100000, expiresAt: 100000, grace: 75 };
  assert(!active(state, 80000, token));
  state.lastHeartbeat = 81000;
  assert(!active(state, 81001, token));
});
