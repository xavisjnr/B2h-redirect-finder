import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

export async function PATCH(request) {
  try {
    const body = await request.json();
    const jobId = Number(body.jobId);
    const action = body.action;

    if (!Number.isSafeInteger(jobId) || jobId < 1) {
      return Response.json(
        { error: 'Invalid job ID.' },
        { status: 400 }
      );
    }

    if (!['pause', 'resume', 'finalize-pause'].includes(action)) {
      return Response.json(
        { error: 'Invalid action.' },
        { status: 400 }
      );
    }

    let jobs;

    // Begin the pause process without interrupting an active batch.
    if (action === 'pause') {
      jobs = await sql`
        UPDATE generation_jobs
        SET status = 'pausing'
        WHERE id = ${jobId}
          AND status IN ('pending', 'running', 'pausing')
        RETURNING
          id,
          target_count,
          generated_count,
          status
      `;

      if (!jobs.length) {
        const existing = await sql`
          SELECT
            id,
            target_count,
            generated_count,
            status
          FROM generation_jobs
          WHERE id = ${jobId}
          LIMIT 1
        `;

        if (!existing.length) {
          return Response.json(
            { error: 'Generation job not found.' },
            { status: 404 }
          );
        }

        if (existing[0].status === 'paused') {
          return Response.json({
            success: true,
            job: existing[0]
          });
        }

        return Response.json(
          { error: 'This generation job cannot be paused.' },
          { status: 409 }
        );
      }

      return Response.json({
        success: true,
        job: jobs[0],
        pausing: true
      });
    }

    // Finalise PAUSE only after all generated codes have been
    // transferred and all pending/processing checks have finished.
    if (action === 'finalize-pause') {
      const checks = await sql`
        SELECT
          j.id,
          j.status,
          (
            j.lock_token IS NOT NULL
            AND j.locked_until > NOW()
          ) AS generation_active,

          (
            SELECT COUNT(*)::INTEGER
            FROM generation_job_codes gc
            WHERE gc.job_id = j.id
              AND NOT EXISTS (
                SELECT 1
                FROM code_queue q
                WHERE q.code = gc.code
              )
          ) AS untransferred,

          (
            SELECT COUNT(*)::INTEGER
            FROM code_queue q
            WHERE q.generation_job_id = j.id
              AND q.status IN ('pending', 'processing')
          ) AS outstanding

        FROM generation_jobs j
        WHERE j.id = ${jobId}
        LIMIT 1
      `;

      if (!checks.length) {
        return Response.json(
          { error: 'Generation job not found.' },
          { status: 404 }
        );
      }

      const current = checks[0];

      if (current.status === 'paused') {
        return Response.json({
          success: true,
          job: current,
          paused: true
        });
      }

      if (current.status !== 'pausing') {
        return Response.json(
          { error: 'The generation job is not pausing.' },
          { status: 409 }
        );
      }

      const untransferred = Number(current.untransferred || 0);
      const outstanding = Number(current.outstanding || 0);

      if (
        current.generation_active ||
        untransferred > 0 ||
        outstanding > 0
      ) {
        return Response.json({
          success: true,
          paused: false,
          remaining: {
            untransferred,
            outstanding,
            generationActive: Boolean(current.generation_active)
          }
        });
      }

      jobs = await sql`
        UPDATE generation_jobs
        SET status = 'paused',
            lock_token = NULL,
            locked_until = NULL
        WHERE id = ${jobId}
          AND status = 'pausing'
          AND (
            lock_token IS NULL
            OR locked_until IS NULL
            OR locked_until <= NOW()
          )
        RETURNING
          id,
          target_count,
          generated_count,
          status
      `;

      if (!jobs.length) {
        return Response.json(
          {
            error:
              'The job still has an active generation operation. Try finalising again.'
          },
          { status: 409 }
        );
      }

      return Response.json({
        success: true,
        job: jobs[0],
        paused: true
      });
    }

    // Resume a fully paused job.
    jobs = await sql`
      UPDATE generation_jobs
      SET status = 'running'
      WHERE id = ${jobId}
        AND status = 'paused'
      RETURNING
        id,
        target_count,
        generated_count,
        status
    `;

    if (!jobs.length) {
      return Response.json(
        {
          error: 'Job not found or it is not currently paused.'
        },
        { status: 409 }
      );
    }

    return Response.json({
      success: true,
      job: jobs[0]
    });

  } catch (error) {
    console.error('Generation control error:', error);

    return Response.json(
      { error: 'Unable to update generation job.' },
      { status: 500 }
    );
  }
}