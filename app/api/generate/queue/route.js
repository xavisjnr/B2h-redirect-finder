
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

export async function POST(request) {
  try {
    const body = await request.json();

    const jobId = Number(body.jobId);
    const offset = Number(body.offset || 0);
    const limit = 500;

    if (
      !Number.isSafeInteger(jobId) ||
      jobId <= 0 ||
      !Number.isSafeInteger(offset) ||
      offset < 0
    ) {
      return Response.json(
        { error: 'Invalid generation job or transfer position.' },
        { status: 400 }
      );
    }

    const jobs = await sql`
      SELECT id
      FROM generation_jobs
      WHERE id = ${jobId}
    `;

    if (!jobs.length) {
      return Response.json(
        { error: 'Generation job not found.' },
        { status: 404 }
      );
    }

    const result = await sql`
      WITH source_codes AS (
        SELECT id, code
        FROM generation_job_codes
        WHERE job_id = ${jobId}
        ORDER BY id ASC
        LIMIT ${limit}
        OFFSET ${offset}
      ),
      inserted AS (
        INSERT INTO code_queue (code, source)
        SELECT code, 'generated'
        FROM source_codes
        ON CONFLICT (code) DO NOTHING
        RETURNING code
      )
      SELECT
        (SELECT COUNT(*) FROM source_codes)::INTEGER AS total,
        (SELECT COUNT(*) FROM inserted)::INTEGER AS saved
    `;

    const total = Number(result[0].total);
    const saved = Number(result[0].saved);
    const duplicates = total - saved;

    const nextOffset = offset + total;

    const remaining = await sql`
      SELECT EXISTS (
        SELECT 1
        FROM generation_job_codes
        WHERE job_id = ${jobId}
          AND id > (
            SELECT COALESCE(MAX(id), 0)
            FROM (
              SELECT id
              FROM generation_job_codes
              WHERE job_id = ${jobId}
              ORDER BY id ASC
              LIMIT ${nextOffset}
            ) transferred
          )
      ) AS has_more
    `;

    return Response.json({
      success: true,
      jobId,
      saved,
      duplicates,
      processed: total,
      nextOffset,
      done: !remaining[0].has_more
    });

  } catch (error) {
    console.error('Generated code transfer error:', error);

    return Response.json(
      { error: 'Unable to transfer generated codes to the Check Queue.' },
      { status: 500 }
    );
  }
}
