import { cloud, hosted } from '@/lib/cloud';
import { NextResponse } from 'next/server';
import { getSessionCookieOptions, SESSION_COOKIE_NAME, revoke } from '@/lib/auth';
import { armBrowser } from '@/lib/hardwareState';
import { localBrowser } from '@/lib/device';

export async function POST(request) {
  if (hosted()) return cloud(request, 'logout');
  try {
    revoke(request.cookies.get(SESSION_COOKIE_NAME)?.value);
    const cookieOpts = getSessionCookieOptions(true); // isLogout = true
    const response = NextResponse.json({
      success: true,
      message: 'Logged out successfully',
    });

    response.cookies.set(cookieOpts.name, '', cookieOpts);
    if (localBrowser(request)) {
      response.cookies.set('vault_pending', armBrowser(), {
        httpOnly: true,
        sameSite: 'strict',
        path: '/api/auth',
      });
    }
    return response;
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
