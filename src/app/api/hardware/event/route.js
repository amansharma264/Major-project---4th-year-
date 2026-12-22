import { hosted } from '@/lib/cloudStore';
import { NextResponse } from 'next/server';
import { recordKeypadEvent } from '@/lib/hardwareState';
import { readDevice } from '@/lib/device';

export async function POST(request) {
  if (hosted()) return new Response(null, { status: 404 });
  try {
    const device = await readDevice(request, 'event');
    if (!device) {
      return NextResponse.json({ success: false, error: 'Unauthorized hardware' }, { status: 401 });
    }

    const { event, count } = device.data;

    if (event === 'digit') {
      recordKeypadEvent('digit', count);
      return NextResponse.json({ success: true, event: 'digit', count });
    } else if (event === 'clear') {
      recordKeypadEvent('clear');
      return NextResponse.json({ success: true, event: 'clear' });
    }

    return NextResponse.json({ success: false, error: 'Unknown event' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
