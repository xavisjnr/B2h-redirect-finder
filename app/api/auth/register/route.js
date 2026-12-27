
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
    const sql = neon(process.env.DATABASE_URL);

    // Identify the requester without storing their actual IP.
    const forwardedIP = request.headers
      .get('x-forwarded-for')
      ?.split(',')[0]
      ?.trim();

    const ip =
      forwardedIP ||
      request.headers.get('x-real-ip') ||
      'unknown';

    if (!process.env.SESSION_SECRET) {
      throw new Error('SESSION_SECRET is missing');
    }

    const ipHash = createHash('sha256')
      .update(`${ip}:${process.env.SESSION_SECRET}`)
      .digest('hex');

    // Allow 10 registration attempts per IP every 15 minutes.
    const limits = await sql`
      INSERT INTO registration_rate_limits (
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
          WHEN registration_rate_limits.window_started_at
            <= NOW() - INTERVAL '15 minutes'
          THEN 1
          ELSE registration_rate_limits.attempts + 1
        END,
        window_started_at = CASE
          WHEN registration_rate_limits.window_started_at
            <= NOW() - INTERVAL '15 minutes'
          THEN NOW()
          ELSE registration_rate_limits.window_started_at
        END,
        updated_at = NOW()
      RETURNING attempts, window_started_at
    `;

    const attempts = Number(limits[0].attempts);

    if (attempts > 10) {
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
        {
          error: 'Too many registration attempts. Try again later.'
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfter),
            'Cache-Control': 'no-store'
          }
        }
      );
    }

    const body = await request.json();
    const { username, password } = body;

    if (
      typeof username !== 'string' ||
      typeof password !== 'string'
    ) {
      return NextResponse.json(
        { error: 'Username and password are required' },
        { status: 400 }
      );
    }

    const normalizedUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9_]{3,30}$/.test(normalizedUsername)) {
      return NextResponse.json(
        {
          error: 'Username must be 3–30 characters using letters, numbers or underscores'
        },
        { status: 400 }
      );
    }

    if (password.length < 10 || password.length > 200) {
      return NextResponse.json(
        { error: 'Password must contain at least 10 characters' },
        { status: 400 }
      );
    }

    const reservedUsername =
      process.env.DASHBOARD_USER?.trim().toLowerCase();

    if (
      reservedUsername &&
      normalizedUsername === reservedUsername
    ) {
      return NextResponse.json(
        { error: 'This username is reserved' },
        { status: 409 }
      );
    }

    const existing = await sql`
      SELECT id
      FROM users
      WHERE username = ${normalizedUsername}
      LIMIT 1
    `;

    if (existing.length) {
      return NextResponse.json(
        { error: 'Username is already taken' },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    let created = [];

    // Retry if another registration takes the selected slot.
    for (let attempt = 0; attempt < 7; attempt++) {
      const available = await sql`
        SELECT slots.slot
        FROM generate_series(1, 7) AS slots(slot)
        WHERE NOT EXISTS (
          SELECT 1
          FROM users
          WHERE registration_slot = slots.slot
        )
        ORDER BY slots.slot
        LIMIT 1
      `;

      if (!available.length) {
        break;
      }

      const slot = available[0].slot;

      created = await sql`
        INSERT INTO users (
          username,
          password_hash,
          role,
          registration_slot
        )
        VALUES (
          ${normalizedUsername},
          ${passwordHash},
          'user',
          ${slot}
        )
        ON CONFLICT DO NOTHING
        RETURNING id, username, role
      `;

      if (created.length) {
        break;
      }
    }

    if (!created.length) {
      const usernameCheck = await sql`
        SELECT id
        FROM users
        WHERE username = ${normalizedUsername}
        LIMIT 1
      `;

      if (usernameCheck.length) {
        return NextResponse.json(
          { error: 'Username is already taken' },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: 'All 7 registration slots are occupied. Registration is closed.'
        },
        { status: 409 }
      );
    }

    const user = created[0];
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

    return response;

  } catch (error) {
    console.error('Registration error:', error);

    return NextResponse.json(
      { error: 'Unable to create account. Please try again.' },
      { status: 500 }
    );
  }
}
