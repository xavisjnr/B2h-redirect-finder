
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

const headers = {
  'Cache-Control': 'no-store'
};

export async function POST() {
  let claimedCode = null;

  try {
    // Claim one pending code safely.
    // Recover processing items that have been stuck for over 2 minutes.
    const claimed = await sql`
      WITH candidate AS (
        SELECT id
        FROM code_queue
        WHERE status = 'pending'
           OR (
             status = 'processing'
             AND processing_started_at <
                 NOW() - INTERVAL '2 minutes'
           )
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE code_queue AS q
      SET status = 'processing',
          processing_started_at = NOW(),
          last_error = NULL
      FROM candidate
      WHERE q.id = candidate.id
      RETURNING q.id, q.code, q.source
    `;

    if (!claimed.length) {
      return Response.json({
        success: true,
        finished: true,
        message: 'No pending codes remain.'
      }, { headers });
    }

    const item = claimed[0];
    claimedCode = item.code;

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
    `;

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

    return Response.json({
      success: true,
      finished: false,
      code: item.code,
      source: item.source,
      result,
      destination
    }, { headers });

  } catch (error) {
    console.error('Queue processing error:', error);

    if (claimedCode) {
      try {
        await sql`
          UPDATE code_queue
          SET status = 'failed',
              processed_at = NOW(),
              checked_at = NOW(),
              processing_started_at = NULL,
              last_result = 'error',
              last_error = ${
                String(error.message || 'Check failed').slice(0, 500)
              }
          WHERE code = ${claimedCode}
            AND status = 'processing'
        `;

        await sql`
          INSERT INTO activity_logs (event_type, code, details)
          VALUES (
            'failed',
            ${claimedCode},
            ${String(error.message || 'Check failed').slice(0, 500)}
          )
        `;
      } catch (saveError) {
        console.error(
          'Unable to save failed queue item:',
          saveError
        );
      }
    }

    return Response.json({
      error: 'Unable to process the next code',
      code: claimedCode
    }, { status: 500, headers });
  }
}
