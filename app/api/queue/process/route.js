import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

const BATCH_SIZE = 500;
const CONCURRENCY = 100;

const headers = {
  'Cache-Control': 'no-store'
};

async function checkCode(item) {
  try {
    const response = await fetch(
      `https://b2h.to/${item.code}`,
      {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
        headers: {
          'User-Agent': 'Mozilla/5.0'
        }
      }
    );

    const location = response.headers.get('location');
    let destination = null;

    if (location) {
      const url = new URL(location, 'https://b2h.to');

      if (
        ['www.28aff.com', '28aff.com'].includes(url.hostname)
      ) {
        destination = url.href;
      }
    }

    if (destination) {
      await sql`
        INSERT INTO matches (code, destination)
        VALUES (${item.code}, ${destination})
        ON CONFLICT (code) DO NOTHING
      `;
    }

    const result = destination ? 'match' : 'no_match';

    await sql`
      UPDATE code_queue
      SET status = 'processed',
          processed_at = NOW(),
          checked_at = NOW(),
          processing_started_at = NULL,
          last_result = ${result},
          last_error = NULL
      WHERE id = ${item.id}
        AND status = 'processing'
    `;

    try {
      await sql`
        INSERT INTO activity_logs (event_type, code, details)
        VALUES (
          ${destination ? 'match' : 'checked'},
          ${item.code},
          ${
            destination
              ? 'Redirect matched 28aff.com. Source: ' + item.source
              : 'No matching redirect. Source: ' + item.source
          }
        )
      `;
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    return {
      code: item.code,
      source: item.source,
      result,
      destination,
      success: true
    };

  } catch (error) {
    const message = String(
      error.message || 'Check failed'
    ).slice(0, 500);

    try {
      await sql`
        UPDATE code_queue
        SET status = 'failed',
            processed_at = NOW(),
            checked_at = NOW(),
            processing_started_at = NULL,
            last_result = 'error',
            last_error = ${message}
        WHERE id = ${item.id}
          AND status = 'processing'
      `;

      await sql`
        INSERT INTO activity_logs (event_type, code, details)
        VALUES ('failed', ${item.code}, ${message})
      `;
    } catch (saveError) {
      console.error('Unable to save failed code:', saveError);
    }

    return {
      code: item.code,
      source: item.source,
      result: 'error',
      error: message,
      success: false
    };
  }
}

export async function POST(request) {
  try {
    let jobId = null;

    try {
      const body = await request.json();

      if (body.jobId !== undefined && body.jobId !== null) {
        jobId = Number(body.jobId);

        if (!Number.isSafeInteger(jobId) || jobId < 1) {
          return Response.json(
            { error: 'Invalid generation job ID.' },
            { status: 400, headers }
          );
        }
      }
    } catch {
      // Empty request body is allowed for manual queue checking.
    }

    // Claim pending codes and recover stale processing codes.
    // Manual checks without a jobId retain their existing behaviour.
    const claimed = await sql`
      WITH candidates AS (
        SELECT q.id
        FROM code_queue q
        WHERE (
          q.status = 'pending'
          OR (
            q.status = 'processing'
            AND q.processing_started_at <
                NOW() - INTERVAL '5 minutes'
          )
        )
        AND (
          ${jobId}::BIGINT IS NULL
          OR q.generation_job_id = ${jobId}
        )
        AND (
          ${jobId}::BIGINT IS NULL
          OR q.source <> 'generated'
          OR q.generation_job_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM generation_jobs j
            WHERE j.id = q.generation_job_id
              AND j.status IN ('running', 'pausing')
          )
        )
        ORDER BY q.created_at ASC
        LIMIT ${BATCH_SIZE}
        FOR UPDATE OF q SKIP LOCKED
      )
      UPDATE code_queue AS q
      SET status = 'processing',
          processing_started_at = NOW(),
          last_error = NULL
      FROM candidates
      WHERE q.id = candidates.id
      RETURNING q.id, q.code, q.source
    `;

    const results = new Array(claimed.length);
    let nextIndex = 0;

    async function worker() {
      while (true) {
        const index = nextIndex++;

        if (index >= claimed.length) return;

        results[index] = await checkCode(claimed[index]);
      }
    }

    if (claimed.length > 0) {
      await Promise.all(
        Array.from(
          {
            length: Math.min(CONCURRENCY, claimed.length)
          },
          () => worker()
        )
      );
    }

    // Check the real remaining workload.
    // Other workers may still be processing rows that were not
    // available to this request because of SKIP LOCKED.
    const remaining = await sql`
      SELECT
        COUNT(*) FILTER (
          WHERE status = 'pending'
        )::INTEGER AS pending,

        COUNT(*) FILTER (
          WHERE status = 'processing'
        )::INTEGER AS processing

      FROM code_queue
      WHERE (
        ${jobId}::BIGINT IS NULL
        OR generation_job_id = ${jobId}
      )
      AND (
        ${jobId}::BIGINT IS NULL
        OR source <> 'generated'
        OR generation_job_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM generation_jobs j
          WHERE j.id = code_queue.generation_job_id
            AND j.status IN ('running', 'pausing')
        )
      )
    `;

    const pendingCount = Number(remaining[0].pending || 0);
    const processingCount = Number(remaining[0].processing || 0);

    const finished =
      pendingCount === 0 && processingCount === 0;

    return Response.json({
      success: true,
      finished,
      batchSize: claimed.length,
      pendingCount,
      processingCount,
      results
    }, { headers });

  } catch (error) {
    console.error('Queue batch processing error:', error);

    return Response.json(
      {
        success: false,
        error: 'Unable to process the next batch'
      },
      { status: 500, headers }
    );
  }
}