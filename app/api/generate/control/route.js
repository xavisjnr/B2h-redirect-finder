import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

export async function PATCH(request) {
  try {
    const { jobId, action } = await request.json();

    if (!Number.isSafeInteger(jobId) || jobId < 1) {
      return Response.json(
        { error: 'Invalid job ID' },
        { status: 400 }
      );
    }

    if (!['pause', 'resume'].includes(action)) {
      return Response.json(
        { error: 'Invalid action' },
        { status: 400 }
      );
    }

    const status = action === 'pause' ? 'paused' : 'running';

    const jobs = await sql`
      UPDATE generation_jobs
      SET status = ${status}
      WHERE id = ${jobId}
        AND (
          (${action} = 'pause' AND status = 'running')
          OR
          (${action} = 'resume' AND status = 'paused')
        )
      RETURNING id, target_count, generated_count, status
    `;

    if (!jobs.length) {
      return Response.json(
        { error: 'Job not found or action not allowed' },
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
      { error: 'Unable to update generation job' },
      { status: 500 }
    );
  }
}
