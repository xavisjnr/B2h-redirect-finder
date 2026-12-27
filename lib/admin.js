
import { cookies } from 'next/headers';
import { neon } from '@neondatabase/serverless';
import {
  SESSION_COOKIE,
  verifySession
} from './auth';

export async function requireOwner() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;

    if (!token) {
      return { error: Response.json(
        { error: 'Authentication required' },
        { status: 401 }
      ) };
    }

    const session = await verifySession(token);
    const sql = neon(process.env.DATABASE_URL);

    const users = await sql`
      SELECT id, username, role, active
      FROM users
      WHERE id = ${session.userId}
      LIMIT 1
    `;

    const user = users[0];

    if (!user || !user.active) {
      return { error: Response.json(
        { error: 'Account is inactive' },
        { status: 401 }
      ) };
    }

    if (user.role !== 'owner') {
      return { error: Response.json(
        { error: 'Owner access required' },
        { status: 403 }
      ) };
    }

    return { sql, user };
  } catch (error) {
    console.error('Owner authentication error:', error);

    return { error: Response.json(
      { error: 'Unable to verify owner access' },
      { status: 401 }
    ) };
  }
}
