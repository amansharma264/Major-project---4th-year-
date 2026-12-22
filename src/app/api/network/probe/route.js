import { createHmac } from 'node:crypto';
import { getDeviceToken } from '@/lib/hardwareState';

// Confirm the new server knows this device's token before sending any keypad traffic.
export async function POST(request) {
  const challenge = request.headers.get('x-vault-challenge');
  if (!/^[a-f0-9]{32}$/.test(challenge ?? '')) return new Response(null, { status: 400 });
  const proof = createHmac('sha256', getDeviceToken()).update(`vault-setup:${challenge}`).digest('hex');
  return new Response(proof, {
    headers: { 'Cache-Control': 'no-store', 'Content-Length': String(proof.length) },
  });
}
