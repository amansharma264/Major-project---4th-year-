import { cloud, hosted } from '@/lib/cloud';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE_NAME, verifySessionToken, touchSession } from '@/lib/auth';
import { localBrowser } from '@/lib/device';

export async function POST(request) {
  if (hosted()) return cloud(request, 'session');
  if (!localBrowser(request)) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  const ok = touchSession(request.cookies.get(SESSION_COOKIE_NAME)?.value, body?.minutes, body?.grace);
  return new Response(null, { status: ok ? 204 : 401 });
}

export async function GET(request) {
  if (hosted()) return cloud(request, 'session');
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const session = verifySessionToken(sessionCookie);

    if (session) {
      return NextResponse.json({
        authenticated: true,
        issuedAt: session.issuedAt,
        expiresAt: session.expiresAt,
      });
    }

    return NextResponse.json({ authenticated: false });
  } catch (error) {
    return NextResponse.json({ authenticated: false, error: error.message }, { status: 500 });
  }
}
