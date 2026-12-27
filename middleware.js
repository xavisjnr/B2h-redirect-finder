import { NextResponse } from 'next/server';

export function middleware(request) {
  const username = process.env.DASHBOARD_USER;
  const password = process.env.DASHBOARD_SECRET;

  if (!username || !password) {
    return new NextResponse('Security is not configured', {
      status: 500
    });
  }

  const authorization = request.headers.get('authorization');

  if (!authorization || !authorization.startsWith('Basic ')) {
    return new NextResponse('Authentication required', {
      status: 401,
      headers: {
        'WWW-Authenticate': 'Basic realm="28AFF Finder"',
        'Cache-Control': 'no-store'
      }
    });
  }

  try {
    const credentials = atob(authorization.slice(6));
    const separator = credentials.indexOf(':');

    const suppliedUsername = credentials.slice(0, separator);
    const suppliedPassword = credentials.slice(separator + 1);

    if (
      separator === -1 ||
      suppliedUsername !== username ||
      suppliedPassword !== password
    ) {
      return new NextResponse('Invalid username or password', {
        status: 401,
        headers: {
          'WWW-Authenticate': 'Basic realm="28AFF Finder"',
          'Cache-Control': 'no-store'
        }
      });
    }

    return NextResponse.next();
  } catch {
    return new NextResponse('Authentication failed', {
      status: 401,
      headers: {
        'WWW-Authenticate': 'Basic realm="28AFF Finder"'
      }
    });
  }
}

export const config = {
  matcher: [
    '/',
    '/api/:path*'
  ]
};
