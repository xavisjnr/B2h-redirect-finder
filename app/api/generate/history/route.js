
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

export async function GET() {
  try {
    const jobs = await sql`
      SELECT
        id,
        generated_count,
        status,
        created_at
      FROM generation_jobs
      ORDER BY id DESC
      LIMIT 100
    `;

    return Response.json({
      success: true,
      jobs
    });
  } catch (error) {
    console.error('Generation history error:', error);

    return Response.json(
      { error: 'Unable to load generation history' },
      { status: 500 }
    );
  }
}
