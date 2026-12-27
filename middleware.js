
import { NextResponse } from 'next/server';

const noStoreHeaders = {
  'Cache-Control': 'no-store'
};

function unauthorized(message) {
  return new NextResponse(message, {
    status: 401,
    headers: {
      ...noStoreHeaders,
      'WWW-Authenticate': 'Basic realm="Theoracle"'
    }
  });
}

export function middleware(request) {
  const username = process.env.DASHBOARD_USER;
  const password = process.env.DASHBOARD_SECRET;

  if (!username || !password) {
    return new NextResponse('Security is not configured', {
      status: 500,
      headers: noStoreHeaders
    });
  }

  const authorization = request.headers.get('authorization');

  if (!authorization) {
    return unauthorized('Authentication required');
  }

  const credentialsMatch = authorization.match(/^Basic\s+(.+)$/i);

  if (!credentialsMatch) {
    return unauthorized('Authentication required');
  }

  try {
    const credentials = atob(credentialsMatch[1]);
    const separator = credentials.indexOf(':');

    if (separator === -1) {
      return unauthorized('Invalid username or password');
    }

    const suppliedUsername = credentials.slice(0, separator);
    const suppliedPassword = credentials.slice(separator + 1);

    if (
      suppliedUsername !== username ||
      suppliedPassword !== password
    ) {
      return unauthorized('Invalid username or password');
    }

    const response = NextResponse.next();

    response.headers.set('Cache-Control', 'no-store');

    return response;

  } catch {
    return unauthorized('Authentication failed');
  }
}

export const config = {
  matcher: [
    '/',
    '/api/:path*'
  ]
};
