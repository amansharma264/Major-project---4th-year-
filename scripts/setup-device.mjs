import { randomBytes, createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';

// Run from the repository root. Never put a PIN in command-line arguments.
const env = '.env.local';
const header = 'firmware/ESP32_Vault/DeviceSecrets.h';
const settings = existsSync(env) ? readFileSync(env, 'utf8') : '';
const read = (name) => settings.match(new RegExp(`^${name}=(.+)$`, 'm'))?.[1].trim();
const token = read('ESP32_PAIRING_KEY') || randomBytes(32).toString('hex');
if (!/^[a-f0-9]{64}$/.test(token)) throw Error('Invalid ESP32_PAIRING_KEY format.');
if (!read('ESP32_PAIRING_KEY') && existsSync(header))
  throw Error('Restore the matching .env.local before provisioning.');
if (!existsSync(header)) {
  const pin = process.env.VAULT_INITIAL_PIN;
  if (!/^\d{4}$/.test(pin || ''))
    throw Error('Set VAULT_INITIAL_PIN to a four-digit PIN for first provisioning.');
  const verifier = createHmac('sha256', token).update(`pin:${pin}`).digest('hex');
  writeFileSync(
    header,
    `#pragma once\nconstexpr char PAIRING_KEY[] = "${token}";\nconstexpr char INITIAL_PIN_TAG[] = "${verifier}";\n`,
    { flag: 'wx', mode: 0o600 },
  );
}
const additions = [];
if (!read('ESP32_PAIRING_KEY')) additions.push(`ESP32_PAIRING_KEY=${token}`);
if (!read('SESSION_SECRET')) additions.push(`SESSION_SECRET=${randomBytes(32).toString('hex')}`);
if (additions.length) appendFileSync(env, `\n${additions.join('\n')}\n`, { mode: 0o600 });
console.log('Local device and session settings ready.');
