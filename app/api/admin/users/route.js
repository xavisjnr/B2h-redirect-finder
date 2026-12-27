
import { requireOwner } from '../../../../lib/admin';

export async function GET() {
  const { sql, error } = await requireOwner();

  if (error) return error;

  try {
    const users = await sql`
      SELECT
        id,
        username,
        role,
        active,
        registration_slot,
        created_at
      FROM users
      ORDER BY created_at ASC
    `;

    return Response.json(
      { users },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('User list error:', error);

    return Response.json(
      { error: 'Unable to load users' },
      { status: 500 }
    );
  }
}
