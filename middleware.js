
import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';
import {
  SESSION_COOKIE,
  verifySession
} from './lib/auth';

const noStore = {
  'Cache-Control': 'no-store'
};

function rejectRequest(request, message, status = 401) {
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: message },
      { status, headers: noStore }
    );
  }

  const response = NextResponse.redirect(
    new URL('/login', request.url)
  );

  response.cookies.delete(SESSION_COOKIE);
  response.headers.set('Cache-Control', 'no-store');

  return response;
}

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
    return rejectRequest(request, 'Authentication required');
  }

  try {
    const session = await verifySession(token);

    if (!session.userId) {
      return rejectRequest(request, 'Invalid session');
    }

    const sql = neon(process.env.DATABASE_URL);

    const users = await sql`
      SELECT id, username, role, active
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `;

    const user = users[0];

    if (!user || !user.active) {
      return rejectRequest(request, 'Account is inactive');
    }

    const requestHeaders = new Headers(request.headers);

    requestHeaders.set('x-theoracle-user-id', String(user.id));
    requestHeaders.set('x-theoracle-role', user.role);
    requestHeaders.set('x-theoracle-username', user.username);

    const response = NextResponse.next({
      request: {
        headers: requestHeaders
      }
    });

    response.headers.set('Cache-Control', 'no-store');

    return response;

  } catch (error) {
    console.error('Authentication middleware error:', error);

    // Fail closed if the session or database cannot be verified.
    if (error.code) {
      return rejectRequest(
        request,
        'Authentication service temporarily unavailable',
        503
      );
    }

    return rejectRequest(request, 'Session expired. Please log in again.');
  }
}

export const config = {
  matcher: [
    '/',
    '/api/:path*'
  ]
};
