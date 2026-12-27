
import { neon } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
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

    const sql = neon(process.env.DATABASE_URL);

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

    // Retry slot allocation if another registration
    // claims the same slot at the same time.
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
