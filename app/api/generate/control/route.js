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

    if (!['pause', 'resume'].includes(action)) {
      return Response.json(
        { error: 'Invalid action.' },
        { status: 400 }
      );
    }

    let jobs;

    if (action === 'pause') {
      jobs = await sql`
        UPDATE generation_jobs
        SET status = 'paused',
            lock_token = NULL,
            locked_until = NULL
        WHERE id = ${jobId}
          AND status IN ('pending', 'running')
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
        const existing = await sql`
          SELECT
            id,
            status,
            (
              lock_token IS NOT NULL
              AND locked_until > NOW()
            ) AS processing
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

        if (existing[0].processing) {
          return Response.json(
            {
              error:
                'A generation batch is still processing. Wait for it to finish before pausing.'
            },
            { status: 409 }
          );
        }

        return Response.json(
          { error: 'Unable to pause this generation job.' },
          { status: 409 }
        );
      }

    } else {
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
            error:
              'Job not found or it is not currently paused.'
          },
          { status: 409 }
        );
      }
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