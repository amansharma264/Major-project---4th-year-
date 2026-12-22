import { hosted } from '@/lib/cloudStore';
import { networkInterfaces } from 'node:os';
import { NextResponse } from 'next/server';

// The USB setup screen runs on the same computer as the local dashboard.
export function GET(request) {
  if (hosted()) return new Response(null, { status: 404 });
  const host = request.headers.get('host') || '';
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
    request.headers.get('sec-fetch-site') !== 'same-origin'
  ) {
    return new Response(null, { status: 403 });
  }
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter(
      (ip) =>
        ip?.family === 'IPv4' &&
        !ip.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip.address),
    )
    .map((ip) => ip.address);
  return NextResponse.json(
    { addresses: [...new Set(addresses)] },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
