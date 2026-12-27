
import { neon } from '@neondatabase/serverless';

const headers = {
  'Cache-Control': 'no-store'
};

const validCode = code =>
  typeof code === 'string' && /^[A-Za-z0-9]{7}$/.test(code);

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);

    const queue = await sql`
      SELECT id, code, status, created_at, processed_at
      FROM code_queue
      WHERE status = 'pending'
      ORDER BY created_at ASC
    `;

    return Response.json(
      { success: true, queue },
      { headers }
    );
  } catch (error) {
    console.error('Queue retrieval error:', error);

    return Response.json(
      { error: 'Unable to retrieve queue' },
      { status: 500, headers }
    );
  }
}

export async function POST(request) {
  try {
    const { codes } = await request.json();

    if (
      !Array.isArray(codes) ||
      codes.length > 500 ||
      !codes.every(validCode)
    ) {
      return Response.json(
        { error: 'Invalid code list. Maximum 500 codes.' },
        { status: 400, headers }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    const result = await sql`
      INSERT INTO code_queue (code)
      SELECT item.code
      FROM jsonb_to_recordset(
        ${JSON.stringify(codes.map(code => ({ code })))}::jsonb
      ) AS item(code VARCHAR(7))
      ON CONFLICT (code) DO NOTHING
      RETURNING code
    `;

    return Response.json(
      { success: true, saved: result.length },
      { headers }
    );
  } catch (error) {
    console.error('Queue save error:', error);

    return Response.json(
      { error: 'Unable to save queue' },
      { status: 500, headers }
    );
  }
}

export async function PATCH(request) {
  try {
    const { code, status } = await request.json();

    if (!validCode(code) || status !== 'processed') {
      return Response.json(
        { error: 'Invalid code or status' },
        { status: 400, headers }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    const result = await sql`
      UPDATE code_queue
      SET status = 'processed',
          processed_at = NOW()
      WHERE code = ${code}
        AND status = 'pending'
      RETURNING code
    `;

    return Response.json(
      { success: true, updated: result.length },
      { headers }
    );
  } catch (error) {
    console.error('Queue update error:', error);

    return Response.json(
      { error: 'Unable to update queue' },
      { status: 500, headers }
    );
  }
}

export async function DELETE(request) {
  try {
    const { code } = await request.json();

    if (code !== undefined && !validCode(code)) {
      return Response.json(
        { error: 'Invalid code' },
        { status: 400, headers }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    if (code) {
      await sql`
        DELETE FROM code_queue
        WHERE code = ${code}
          AND status = 'pending'
      `;
    } else {
      await sql`
        DELETE FROM code_queue
        WHERE status = 'pending'
      `;
    }

    return Response.json(
      { success: true },
      { headers }
    );
  } catch (error) {
    console.error('Queue deletion error:', error);

    return Response.json(
      { error: 'Unable to delete queue entries' },
      { status: 500, headers }
    );
  }
}
