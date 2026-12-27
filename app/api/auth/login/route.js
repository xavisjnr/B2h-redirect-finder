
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
    const { username, password } = await request.json();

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

    const sql = neon(process.env.DATABASE_URL);
    const normalizedUsername = username.trim().toLowerCase();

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
      normalizedUsername === process.env.DASHBOARD_USER.trim().toLowerCase() &&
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
    console.error('Login error:', error);

    return NextResponse.json(
      { error: 'Unable to log in' },
      { status: 500 }
    );
  }
}
