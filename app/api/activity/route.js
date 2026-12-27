
import { neon } from '@neondatabase/serverless';

export async function POST(request) {
  try {
    const { event_type, code, details } = await request.json();

    const allowedEvents = [
      'generated',
      'checked',
      'match',
      'failed',
      'queue_removed',
      'queue_cleared'
    ];

    if (!allowedEvents.includes(event_type)) {
      return Response.json(
        { error: 'Invalid activity type' },
        { status: 400 }
      );
    }

    if (code && !/^[A-Za-z0-9]{7}$/.test(code)) {
      return Response.json(
        { error: 'Invalid code' },
        { status: 400 }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    await sql`
      INSERT INTO activity_logs (event_type, code, details)
      VALUES (
        ${event_type},
        ${code || null},
        ${typeof details === 'string' ? details.slice(0, 500) : null}
      )
    `;

    return Response.json({ success: true });

  } catch (error) {
    console.error('Activity logging error:', error);

    return Response.json(
      { error: 'Unable to save activity' },
      { status: 500 }
    );
  }
}
