import { cloud, hosted } from '@/lib/cloud';
import { NextResponse } from 'next/server';
import { recordHeartbeat, isLocked, getRemainingLockoutSeconds } from '@/lib/hardwareState';
import { readDevice } from '@/lib/device';
import { emergencyLock } from '@/lib/hardwareState';
import { revokeAll } from '@/lib/auth';

export async function POST(request) {
  if (hosted()) return cloud(request, 'heartbeat');
  try {
    const device = await readDevice(request, 'heartbeat');
    if (!device) {
      return NextResponse.json({ success: false, error: 'Unauthorized hardware' }, { status: 401 });
    }

    const forwarded = request.headers.get('x-forwarded-for');
    const ip = forwarded ? forwarded.split(',')[0].trim() : '127.0.0.1';

    const { ssid, rssi, uptime, heap, version, profiles } = device.data;
    recordHeartbeat(ip, device.paired ? { ssid, rssi, uptime, heap, version, profiles } : null);
    if (device.paired && device.data.emergency === true) {
      emergencyLock();
      revokeAll();
    }

    return NextResponse.json({
      success: true,
      status: 'online',
      locked: isLocked(),
      remainingSeconds: getRemainingLockoutSeconds(),
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function GET(request) {
  if (hosted()) return new Response(null, { status: 405 });
  return POST(request);
}
