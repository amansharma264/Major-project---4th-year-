import { cloud, hosted } from '@/lib/cloud';
import { NextResponse } from 'next/server';
import { recordVerification } from '@/lib/hardwareState';
import { readDevice } from '@/lib/device';

export async function POST(request) {
  if (hosted()) return cloud(request, 'submit');
  try {
    const device = await readDevice(request, 'submit');
    if (!device) return NextResponse.json({ success: false }, { status: 401 });
    const valid = device.paired
      ? device.data.verified === true
      : Boolean(process.env.VAULT_PIN && device.data.pin === process.env.VAULT_PIN);
    const result = recordVerification(valid);

    if (result.locked) {
      return NextResponse.json(result, { status: 429 });
    }

    return NextResponse.json(result, { status: result.success ? 200 : 403 });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
