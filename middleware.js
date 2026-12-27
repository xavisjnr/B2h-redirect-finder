
import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  verifySession
} from './lib/auth';

export async function middleware(request) {
  const path = request.nextUrl.pathname;

  // Public authentication endpoints.
  if (
    path === '/api/auth/login' ||
    path === '/api/auth/register' ||
    path === '/api/auth/logout'
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;

  if (!token) {
    if (path.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    return NextResponse.redirect(
      new URL('/login', request.url)
    );
  }

  try {
    const session = await verifySession(token);

    if (!session.userId || !session.role) {
      throw new Error('Invalid session');
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-theoracle-user-id', String(session.userId));
    requestHeaders.set('x-theoracle-role', String(session.role));
    requestHeaders.set('x-theoracle-username', String(session.username));

    return NextResponse.next({
      request: {
        headers: requestHeaders
      }
    });

  } catch {
    if (path.startsWith('/api/')) {
      const response = NextResponse.json(
        { error: 'Session expired. Please log in again.' },
        { status: 401 }
      );

      response.cookies.delete(SESSION_COOKIE);
      return response;
    }

    const response = NextResponse.redirect(
      new URL('/login', request.url)
    );

    response.cookies.delete(SESSION_COOKIE);
    return response;
  }
}

export const config = {
  matcher: [
    '/',
    '/api/:path*'
  ]
};
