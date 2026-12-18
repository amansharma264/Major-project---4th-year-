import { NextResponse } from 'next/server';
import { recordHeartbeat, recordKeypadEvent, verifyHardwarePin, getDeviceToken } from '@/lib/hardwareState';

export async function POST(request) {
  try {
    const body = await request.json();
    const { action, count, pin } = body;
    const token = getDeviceToken();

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
      const result = verifyHardwarePin(pin || '', token);
      return NextResponse.json(result, { status: result.success ? 200 : (result.locked ? 429 : 403) });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
