
import { neon } from '@neondatabase/serverless';

const headers = {
  'Cache-Control': 'no-store'
};

const allowedEvents = [
  'generated',
  'checked',
  'match',
  'failed',
  'queue_removed',
  'queue_cleared'
];

export async function POST(request) {
  try {
    const { event_type, code, details } = await request.json();

    if (
      typeof event_type !== 'string' ||
      !allowedEvents.includes(event_type)
    ) {
      return Response.json(
        { error: 'Invalid activity type' },
        { status: 400, headers }
      );
    }

    if (
      code !== undefined &&
      code !== null &&
      (typeof code !== 'string' || !/^[A-Za-z0-9]{7}$/.test(code))
    ) {
      return Response.json(
        { error: 'Invalid code' },
        { status: 400, headers }
      );
    }

    const safeDetails =
      typeof details === 'string'
        ? details.slice(0, 500)
        : null;

    const sql = neon(process.env.DATABASE_URL);

    await sql`
      INSERT INTO activity_logs (event_type, code, details)
      VALUES (
        ${event_type},
        ${code || null},
        ${safeDetails}
      )
    `;

    return Response.json(
      { success: true },
      { headers }
    );

  } catch (error) {
    console.error('Activity logging error:', error);

    return Response.json(
      { error: 'Unable to save activity' },
      { status: 500, headers }
    );
  }
}

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);

    const activities = await sql`
      SELECT id, event_type, code, details, created_at
      FROM activity_logs
      ORDER BY created_at DESC
      LIMIT 200
    `;

    return Response.json(
      { success: true, activities },
      { headers }
    );

  } catch (error) {
    console.error('Activity retrieval error:', error);

    return Response.json(
      { error: 'Unable to retrieve activity' },
      { status: 500, headers }
    );
  }
}
