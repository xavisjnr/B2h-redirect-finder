
import { neon } from '@neondatabase/serverless';
import { randomInt } from 'node:crypto';

const sql = neon(process.env.DATABASE_URL);

const CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const CHUNK_SIZE = 500;
const TARGET_PREFIX = 'T';

function generateCode() {
  let code = TARGET_PREFIX;

  for (let i = 0; i < 6; i++) {
    code += CHARS[randomInt(CHARS.length)];
  }

  return code;
}

export async function POST(request) {
  try {
    const { jobId } = await request.json();

    if (!Number.isSafeInteger(jobId) || jobId < 1) {
      return Response.json(
        { error: 'Invalid job ID' },
        { status: 400 }
      );
    }

    const jobs = await sql`
      SELECT id, target_count, generated_count, status
      FROM generation_jobs
      WHERE id = ${jobId}
      LIMIT 1
    `;

    const job = jobs[0];

    if (!job) {
      return Response.json(
        { error: 'Generation job not found' },
        { status: 404 }
      );
    }

    if (job.status === 'paused') {
      return Response.json(
        { error: 'Generation job is paused' },
        { status: 409 }
      );
    }

    if (job.status === 'completed') {
      return Response.json({
        success: true,
        completed: true,
        generatedCount: job.generated_count
      });
    }

    if (!['pending', 'running'].includes(job.status)) {
      return Response.json(
        { error: 'Generation job cannot be processed' },
        { status: 409 }
      );
    }

    const remaining =
      Number(job.target_count) - Number(job.generated_count);

    const amount = Math.min(CHUNK_SIZE, remaining);

    if (amount <= 0) {
      return Response.json({
        success: true,
        completed: true,
        generatedCount: job.generated_count
      });
    }

    const codes = new Set();

    while (codes.size < amount) {
      codes.add(generateCode());
    }

    const inserted = await sql`
      INSERT INTO generation_job_codes (job_id, code)
      SELECT ${jobId}, item.code
      FROM jsonb_to_recordset(
        ${JSON.stringify(
          [...codes].map(code => ({ code }))
        )}::jsonb
      ) AS item(code VARCHAR(7))
      ON CONFLICT (code) DO NOTHING
      RETURNING code
    `;

    const updated = await sql`
      UPDATE generation_jobs
      SET generated_count = generated_count + ${inserted.length},
          status = CASE
            WHEN generated_count + ${inserted.length} >= target_count
            THEN 'completed'
            ELSE 'running'
          END,
          completed_at = CASE
            WHEN generated_count + ${inserted.length} >= target_count
            THEN NOW()
            ELSE NULL
          END
      WHERE id = ${jobId}
      RETURNING id, target_count, generated_count, status
    `;

    return Response.json({
      success: true,
      inserted: inserted.length,
      job: updated[0]
    });

  } catch (error) {
    console.error('Generation processing error:', error);

    return Response.json(
      { error: 'Unable to process generation batch' },
      { status: 500 }
    );
  }
}
