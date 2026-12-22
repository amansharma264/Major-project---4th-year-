import { cloud, hosted } from '@/lib/cloud';
import { createHmac } from 'node:crypto';
import { issueChallenge, legacyToken, pairedKey } from '@/lib/device';

// Confirm the new server knows this device's token before sending any keypad traffic.
export async function POST(request) {
  if (hosted()) return cloud(request, 'probe');
  const challenge = request.headers.get('x-vault-challenge');
  if (!/^[a-f0-9]{32}$/.test(challenge ?? '')) return new Response(null, { status: 400 });
  const paired = request.headers.get('x-vault-version') === '2';
  const key = paired ? pairedKey() : legacyToken();
  if (!key) return new Response(null, { status: 403 });
  const nonce = paired ? issueChallenge() : '';
  const proof = createHmac('sha256', key).update(`vault-setup:${challenge}${nonce}`).digest('hex');
  return new Response(proof, {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Length': String(proof.length),
      'X-Vault-Nonce': nonce,
    },
  });
}
