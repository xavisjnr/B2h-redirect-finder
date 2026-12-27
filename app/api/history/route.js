import { neon } from '@neondatabase/serverless';

export async function GET() {
  try {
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
