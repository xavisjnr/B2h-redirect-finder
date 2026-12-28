
import { neon } from '@neondatabase/serverless';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const headers = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0'
};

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
      {
        success: true,
        matches
      },
      {
        headers
      }
    );

  } catch (error) {
    console.error('History error:', error);

    return Response.json(
      {
        error: 'Unable to retrieve match history'
      },
      {
        status: 500,
        headers
      }
    );
  }
}
