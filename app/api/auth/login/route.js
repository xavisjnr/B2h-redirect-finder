
import { neon } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  createSession,
  SESSION_COOKIE,
  cookieOptions
} from '../../../../lib/auth';

export async function POST(request) {
  try {
    const body = await request.json();
    const { username, password } = body;

    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      username.length > 30 ||
      password.length > 200
    ) {
      return NextResponse.json(
        { error: 'Invalid login details' },
        { status: 400 }
      );
    }

    const normalizedUsername = username.trim().toLowerCase();

    const sql = neon(process.env.DATABASE_URL);

    if (!process.env.SESSION_SECRET) {
      throw new Error('SESSION_SECRET is missing');
    }

    const forwardedIP = request.headers
      .get('x-forwarded-for')
      ?.split(',')[0]
      ?.trim();

    const ip =
      forwardedIP ||
      request.headers.get('x-real-ip') ||
      'unknown';

    // Rate-limit each IP and username combination.
    const ipHash = createHash('sha256')
      .update(`${ip}:${normalizedUsername}:${process.env.SESSION_SECRET}`)
      .digest('hex');

    const limits = await sql`
      INSERT INTO login_rate_limits (
        ip_hash,
        window_started_at,
        attempts,
        updated_at
      )
      VALUES (
        ${ipHash},
        NOW(),
        1,
        NOW()
      )
      ON CONFLICT (ip_hash)
      DO UPDATE SET
        attempts = CASE
          WHEN login_rate_limits.window_started_at
            <= NOW() - INTERVAL '15 minutes'
          THEN 1
          ELSE login_rate_limits.attempts + 1
        END,
        window_started_at = CASE
          WHEN login_rate_limits.window_started_at
            <= NOW() - INTERVAL '15 minutes'
          THEN NOW()
          ELSE login_rate_limits.window_started_at
        END,
        updated_at = NOW()
      RETURNING attempts, window_started_at
    `;

    if (Number(limits[0].attempts) > 10) {
      const windowStart = new Date(
        limits[0].window_started_at
      ).getTime();

      const retryAfter = Math.max(
        1,
        Math.ceil(
          (windowStart + 15 * 60 * 1000 - Date.now()) / 1000
        )
      );

      return NextResponse.json(
        { error: 'Too many login attempts. Try again in 15 minutes.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfter),
            'Cache-Control': 'no-store'
          }
        }
      );
    }

    let users = await sql`
      SELECT id, username, password_hash, role, active
      FROM users
      WHERE username = ${normalizedUsername}
      LIMIT 1
    `;

    // Create the owner account on the first valid owner login.
    if (
      users.length === 0 &&
      process.env.DASHBOARD_USER &&
      process.env.DASHBOARD_SECRET &&
      normalizedUsername ===
        process.env.DASHBOARD_USER.trim().toLowerCase() &&
      password === process.env.DASHBOARD_SECRET
    ) {
      const passwordHash = await bcrypt.hash(password, 12);

      await sql`
        INSERT INTO users (username, password_hash, role)
        VALUES (
          ${normalizedUsername},
          ${passwordHash},
          'owner'
        )
        ON CONFLICT DO NOTHING
      `;

      users = await sql`
        SELECT id, username, password_hash, role, active
        FROM users
        WHERE username = ${normalizedUsername}
        LIMIT 1
      `;
    }

    const user = users[0];

    if (
      !user ||
      !user.active ||
      !(await bcrypt.compare(password, user.password_hash))
    ) {
      return NextResponse.json(
        { error: 'Incorrect username or password' },
        { status: 401 }
      );
    }

    // Clear the attempt counter after successful authentication.
    await sql`
      DELETE FROM login_rate_limits
      WHERE ip_hash = ${ipHash}
    `;

    const token = await createSession(user);

    const response = NextResponse.json({
      success: true,
      user: {
        username: user.username,
        role: user.role
      }
    });

    response.cookies.set(
      SESSION_COOKIE,
      token,
      cookieOptions
    );

    response.headers.set('Cache-Control', 'no-store');

    return response;

  } catch (error) {
    console.error('Login error:', error);

    return NextResponse.json(
      { error: 'Unable to log in' },
      { status: 500 }
    );
  }
}
