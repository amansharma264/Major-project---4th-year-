import { cloud, hosted } from '@/lib/cloud';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { localBrowser, pairedKey } from '@/lib/device';
import { usbChallenge, consumeUsb, recordVerification } from '@/lib/hardwareState';

export async function POST(request) {
  if (hosted()) return cloud(request, 'usb');
  const browser = request.cookies.get('vault_pending')?.value;
  const denied = () => new Response(null, { status: 403 });
  if (!browser || !localBrowser(request)) return denied();
  const data = await request.json().catch(() => null);
  if (data?.start === true) {
    const nonce = usbChallenge(browser);
    return nonce ? Response.json({ nonce }) : denied();
  }
  if (
    typeof data?.verified !== 'boolean' ||
    typeof data.signature !== 'string' ||
    !consumeUsb(browser, data.nonce)
  )
    return denied();
  const expected = createHmac('sha256', pairedKey())
    .update(`usb:${data.nonce}:${data.verified ? 'yes' : 'no'}`)
    .digest();
  const proof = Buffer.from(data.signature, 'hex');
  if (proof.length !== expected.length || !timingSafeEqual(proof, expected)) return denied();
  return recordVerification(data.verified, 'usb').success
    ? new Response(null, { status: 204 })
    : denied();
}
