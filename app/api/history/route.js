
import { neon } from '@neondatabase/serverless';

export async function GET(request) {
  try {
    const secret = process.env.DASHBOARD_SECRET;

    if (!secret) {
      return Response.json(
        { error: 'Dashboard security is not configured' },
        { status: 500 }
      );
    }

    const authorization = request.headers.get('authorization');

    if (authorization !== `Bearer ${secret}`) {
      return Response.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    const matches = await sql`
      SELECT id, code, destination, found_at
      FROM matches
      ORDER BY found_at DESC
      LIMIT 100
    `;

    return Response.json(
      { success: true, matches },
      {
        headers: {
          'Cache-Control': 'no-store'
        }
      }
    );

  } catch (error) {
    console.error('History error:', error);

    return Response.json(
      { error: 'Unable to retrieve match history' },
      { status: 500 }
    );
  }
}
