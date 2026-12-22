import { hosted } from '@/lib/cloudStore';
import { NextResponse } from 'next/server';
import { recordHeartbeat, recordKeypadEvent, recordVerification } from '@/lib/hardwareState';
import { localBrowser } from '@/lib/device';

export async function POST(request) {
  if (hosted() || process.env.NODE_ENV !== 'development' || !localBrowser(request))
    return new Response(null, { status: 404 });
  try {
    const body = await request.json();
    const { action, count, pin } = body;

    if (action === 'heartbeat') {
      recordHeartbeat('127.0.0.1 (Simulated ESP32)');
      return NextResponse.json({ success: true, status: 'online' });
    }

    if (action === 'digit') {
      recordKeypadEvent('digit', count);
      return NextResponse.json({ success: true, count });
    }

    if (action === 'clear') {
      recordKeypadEvent('clear');
      return NextResponse.json({ success: true });
    }

    if (action === 'submit') {
      const result = recordVerification(
        body.demo === true || Boolean(process.env.VAULT_PIN && pin === process.env.VAULT_PIN),
        'simulator',
      );
      return NextResponse.json(result, { status: result.success ? 200 : result.locked ? 429 : 403 });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
