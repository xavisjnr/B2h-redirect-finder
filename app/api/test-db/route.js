import { neon } from '@neondatabase/serverless';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);

    const result = await sql`
      INSERT INTO matches (code, destination)
      VALUES ('APITEST1', 'https://example.com/vercel-test')
      ON CONFLICT (code) DO NOTHING
      RETURNING code, destination
    `;

    return Response.json({
      success: true,
      message: 'Vercel connected to Neon',
      result
    });
  } catch (error) {
    console.error(error);

    return Response.json({
      success: false,
      error: 'Database connection failed'
    }, { status: 500 });
  }
}
