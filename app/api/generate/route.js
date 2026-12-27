import { neon } from '@neondatabase/serverless';
import { randomInt } from 'node:crypto';

const sql = neon(process.env.DATABASE_URL);

const CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateCode() {
  let code = '';

  for (let i = 0; i < 7; i++) {
    code += CHARS[randomInt(CHARS.length)];
  }

  return code;
}

export async function POST(request) {
  try {
    const { action } = await request.json();

    if (action === 'create') {
      const jobs = await sql`
        INSERT INTO generation_jobs (
          target_count,
          generated_count,
          status
        )
        VALUES (1000000, 0, 'pending')
        RETURNING id, target_count, generated_count, status
      `;

      return Response.json({
        success: true,
        job: jobs[0]
      });
    }

    if (action === 'progress') {
      const jobs = await sql`
        SELECT id, target_count, generated_count, status,
               created_at, completed_at
        FROM generation_jobs
        ORDER BY id DESC
        LIMIT 1
      `;

      return Response.json({
        success: true,
        job: jobs[0] || null
      });
    }

    return Response.json(
      { error: 'Invalid action' },
      { status: 400 }
    );
  } catch (error) {
    console.error('Generation API error:', error);

    return Response.json(
      { error: 'Unable to process generation request' },
      { status: 500 }
    );
  }
}
