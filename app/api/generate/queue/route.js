import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

const TRANSFER_SIZE = 500;

export async function POST(request) {
  try {
    const body = await request.json();
    const jobId = Number(body.jobId);

    if (!Number.isSafeInteger(jobId) || jobId < 1) {
      return Response.json(
        { error: 'Invalid generation job.' },
        { status: 400 }
      );
    }

    const jobs = await sql`
      SELECT id, status
      FROM generation_jobs
      WHERE id = ${jobId}
      LIMIT 1
    `;

    if (!jobs.length) {
      return Response.json(
        { error: 'Generation job not found.' },
        { status: 404 }
      );
    }

    const status = jobs[0].status;

    if (!['running', 'pausing'].includes(status)) {
      return Response.json({
        success: true,
        jobId,
        saved: 0,
        processed: 0,
        done: status === 'paused',
        paused: status === 'paused',
        status
      });
    }

    const result = await sql`
      WITH candidates AS (
        SELECT g.id, g.code
        FROM generation_job_codes g
        WHERE g.job_id = ${jobId}
          AND NOT EXISTS (
            SELECT 1
            FROM code_queue q
            WHERE q.code = g.code
          )
        ORDER BY g.id ASC
        LIMIT ${TRANSFER_SIZE}
      ),
      inserted AS (
        INSERT INTO code_queue (
          code,
          source,
          generation_job_id
        )
        SELECT
          c.code,
          'generated',
          ${jobId}
        FROM candidates c
        WHERE EXISTS (
          SELECT 1
          FROM generation_jobs j
          WHERE j.id = ${jobId}
            AND j.status IN ('running', 'pausing')
        )
        ON CONFLICT (code) DO NOTHING
        RETURNING code
      )
      SELECT
        (SELECT COUNT(*) FROM candidates)::INTEGER AS processed,
        (SELECT COUNT(*) FROM inserted)::INTEGER AS saved
    `;

    const processed = Number(result[0].processed || 0);
    const saved = Number(result[0].saved || 0);

    const remaining = await sql`
      SELECT
        EXISTS (
          SELECT 1
          FROM generation_job_codes g
          WHERE g.job_id = ${jobId}
            AND NOT EXISTS (
              SELECT 1
              FROM code_queue q
              WHERE q.code = g.code
            )
        ) AS has_more,

        (
          SELECT status
          FROM generation_jobs
          WHERE id = ${jobId}
        ) AS current_status
    `;

    const currentStatus = remaining[0].current_status;

    return Response.json({
      success: true,
      jobId,
      processed,
      saved,
      duplicates: processed - saved,
      done: !remaining[0].has_more,
      paused: currentStatus === 'paused',
      status: currentStatus
    });

  } catch (error) {
    console.error('Generated code transfer error:', error);

    return Response.json(
      {
        error: 'Unable to transfer generated codes to the Check Queue.'
      },
      { status: 500 }
    );
  }
}