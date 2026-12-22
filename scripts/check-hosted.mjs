import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

// Validate server identity before sending any owner credentials.
const { name } = JSON.parse(readFileSync('.vercel/triple-shield.json', 'utf8'));
if (!/^triple-shield-[0-9a-f]{10}$/.test(name)) throw Error('Check project link');
const origin = `https://${name}.vercel.app`;
const local = readFileSync('.env.local', 'utf8').match(/^ESP32_PAIRING_KEY=([a-f0-9]{64})\s*$/m)?.[1];
const key = createHmac('sha256', local).update('cloud-device-v1').digest('hex');
const sign = (value) => createHmac('sha256', key).update(value).digest('hex');
const challenge = randomBytes(16).toString('hex');
const probe = await fetch(origin + '/api/network/probe', {
  method: 'POST',
  redirect: 'error',
  headers: {
    'x-vault-version': '2',
    'x-vault-challenge': challenge,
    'x-vault-device': sign('probe:' + challenge),
  },
  body: '{}',
});
const nonce = probe.headers.get('x-vault-nonce');
if (probe.status !== 200 || !nonce || (await probe.text()) !== sign('vault-setup:' + challenge + nonce))
  throw Error('Cloud device verification failed: ' + probe.status);
console.log('Verified deployment, device proof and Redis:', origin);
const call = (route, data, cookie = '') =>
  fetch(origin + '/api/auth/' + route, {
    method: data ? 'POST' : 'GET',
    redirect: 'error',
    headers: { origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', cookie },
    body: data ? JSON.stringify(data) : undefined,
  });
if ((await call('status')).status !== 401) throw Error('Anonymous request was not rejected');
if (process.argv.includes('--owner')) {
  const auth = await call('owner', { password: readFileSync(0, 'utf8').trim() });
  if (!auth.ok) throw Error('Owner login failed: ' + auth.status);
  const cookie = auth.headers.get('set-cookie').split(';')[0];
  try {
    const status = await (await call('status', undefined, cookie)).json();
    if (!status.hardware?.paired || status.authenticated)
      throw Error('Expected a pending second factor');
    console.log(
      'Owner login and hardware gate verified. Board online:',
      status.hardware.deviceConnected,
    );
  } finally {
    if (!(await call('logout', {}, cookie)).ok) throw Error('Could not close pending login');
  }
}
