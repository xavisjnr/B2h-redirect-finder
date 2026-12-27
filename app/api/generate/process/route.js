import { neon } from '@neondatabase/serverless';
import { randomInt, randomUUID } from 'node:crypto';

const sql = neon(process.env.DATABASE_URL);

const CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const CHUNK_SIZE = 500;

function generateCode() {
  let code = 'T';

  for (let i = 0; i < 6; i++) {
    code += CHARS[randomInt(CHARS.length)];
  }

  return code;
}

export async function POST(request) {
  let jobId;
  let token;

  try {
    const body = await request.json();
    jobId = Number(body.jobId);

    if (!Number.isSafeInteger(jobId) || jobId < 1) {
      return Response.json(
        { error: 'Invalid job ID' },
        { status: 400 }
      );
    }

    token = randomUUID();

    const locked = await sql`
      UPDATE generation_jobs
      SET lock_token = ${token},
          locked_until = NOW() + INTERVAL '60 seconds'
      WHERE id = ${jobId}
        AND status IN ('pending', 'running')
        AND (
          locked_until IS NULL
          OR locked_until < NOW()
        )
      RETURNING id, target_count, generated_count, status
    `;

    if (!locked.length) {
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

      if (job.status === 'completed') {
        return Response.json({
          success: true,
          completed: true,
          job
        });
      }

      if (job.status === 'paused') {
        return Response.json(
          { error: 'Generation job is paused' },
          { status: 409 }
        );
      }

      return Response.json(
        { error: 'This job is already being processed' },
        { status: 409 }
      );
    }

    const job = locked[0];

    const remaining =
      Number(job.target_count) - Number(job.generated_count);

    const amount = Math.min(CHUNK_SIZE, remaining);

    if (amount <= 0) {
      const completed = await sql`
        UPDATE generation_jobs
        SET status = 'completed',
            completed_at = NOW(),
            lock_token = NULL,
            locked_until = NULL
        WHERE id = ${jobId}
          AND lock_token = ${token}
        RETURNING id, target_count, generated_count, status
      `;

      return Response.json({
        success: true,
        completed: true,
        job: completed[0]
      });
    }

    const codes = new Set();

    while (codes.size < amount) {
      codes.add(generateCode());
    }

    const updated = await sql`
      WITH inserted AS (
        INSERT INTO generation_job_codes (job_id, code)
        SELECT ${jobId}, item.code
        FROM jsonb_to_recordset(
          ${JSON.stringify(
            [...codes].map(code => ({ code }))
          )}::jsonb
        ) AS item(code VARCHAR(7))
        WHERE EXISTS (
          SELECT 1
          FROM generation_jobs
          WHERE id = ${jobId}
            AND lock_token = ${token}
            AND status IN ('pending', 'running')
        )
        ON CONFLICT (code) DO NOTHING
        RETURNING code
      )
      UPDATE generation_jobs
      SET generated_count = generated_count +
            (SELECT COUNT(*) FROM inserted),
          status = CASE
            WHEN generated_count +
              (SELECT COUNT(*) FROM inserted) >= target_count
            THEN 'completed'
            WHEN status = 'paused'
            THEN 'paused'
            ELSE 'running'
          END,
          completed_at = CASE
            WHEN generated_count +
              (SELECT COUNT(*) FROM inserted) >= target_count
            THEN NOW()
            ELSE NULL
          END,
          lock_token = NULL,
          locked_until = NULL
      WHERE id = ${jobId}
        AND lock_token = ${token}
      RETURNING id, target_count, generated_count, status
    `;

    if (!updated.length) {
      return Response.json(
        { error: 'Job changed while processing' },
        { status: 409 }
      );
    }

    return Response.json({
      success: true,
      inserted: Number(updated[0].generated_count) -
        Number(job.generated_count),
      job: updated[0]
    });

  } catch (error) {
    console.error('Generation processing error:', error);

    if (jobId && token) {
      try {
        await sql`
          UPDATE generation_jobs
          SET lock_token = NULL,
              locked_until = NULL
          WHERE id = ${jobId}
            AND lock_token = ${token}
        `;
      } catch (releaseError) {
        console.error('Lock release error:', releaseError);
      }
    }

    return Response.json(
      { error: 'Unable to process generation batch' },
      { status: 500 }
    );
  }
}
