import test from 'node:test';
import { consumeUsb, usbChallenge, emergencyLock } from '../src/lib/hardwareState.js';

test('USB challenges are browser scoped, single use and cancelled on lock', () => {
  const owner = armBrowser();
  const nonce = usbChallenge(owner);
  assert.ok(nonce);
  assert.equal(consumeUsb('other', nonce), false);
  assert.equal(consumeUsb(owner, nonce), true);
  assert.equal(consumeUsb(owner, nonce), false);
  const next = usbChallenge(owner);
  recordVerification(true);
  emergencyLock();
  assert.equal(consumeUsb(owner, next), false);
  assert.equal(getPublicHardwareState(owner).unlockTicket, null);
});
import assert from 'node:assert/strict';
import CryptoJS from 'crypto-js';
import { encryptData, decryptData, randomPassword, groups } from '../src/utils/crypto.js';
import {
  armBrowser,
  getPublicHardwareState,
  consumeUnlockTicket,
  recordVerification,
} from '../src/lib/hardwareState.js';
import { issueChallenge, readDevice } from '../src/lib/device.js';
import { createHmac, randomBytes } from 'node:crypto';

test('Legacy PNG payloads remain readable; authenticated payloads reject wrong keys and edits', async () => {
  const text = 'vault 雪 🔒',
    pass = 'fixture';
  const original = CryptoJS.AES.encrypt(text, pass).toString();
  assert.equal(await decryptData(original, pass), text);
  const data = await encryptData(text, pass);
  assert.equal(await decryptData(data, pass), text);
  assert.equal(await decryptData(data, 'wrong'), null);
  const changed = Buffer.from(data.slice(4), 'base64');
  changed[30] ^= 1;
  assert.equal(await decryptData('TS2:' + changed.toString('base64'), pass), null);
});

test('Generator respects length and selected character sets', () => {
  const value = randomPassword(32, [groups.Uppercase, groups.Digits]);
  assert.match(value, /^(?=.*[0-9])(?=.*[A-Z])[A-Z0-9]{32}$/);
  assert.throws(() => randomPassword(20, []));
});

test('An unlock can only be redeemed once by the intended browser', () => {
  const first = armBrowser();
  const second = armBrowser();
  recordVerification(true);
  assert.equal(getPublicHardwareState(first).unlockTicket, null);
  assert.equal(getPublicHardwareState().unlockTicket, null);
  const ticket = getPublicHardwareState(second).unlockTicket;
  assert.ok(ticket);
  assert.equal(consumeUnlockTicket(ticket, first), false);
  assert.equal(consumeUnlockTicket(ticket, second), 'hardware');
  assert.equal(consumeUnlockTicket(ticket, second), false);
});

test('An authenticated device message is scoped to the route and accepted once', async () => {
  process.env.ESP32_PAIRING_KEY = randomBytes(32).toString('hex');
  const nonce = issueChallenge();
  const body = JSON.stringify({ verified: true });
  const signature = createHmac('sha256', process.env.ESP32_PAIRING_KEY)
    .update(`submit:${nonce}:${body}`)
    .digest('hex');
  const request = () =>
    new Request('http://localhost', {
      method: 'POST',
      body,
      headers: { 'x-vault-nonce': nonce, 'x-vault-signature': signature },
    });
  assert.equal(await readDevice(request(), 'event'), null);
  assert.equal((await readDevice(request(), 'submit')).data.verified, true);
  assert.equal(await readDevice(request(), 'submit'), null);
});
