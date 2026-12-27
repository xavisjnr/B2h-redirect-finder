
import { neon } from '@neondatabase/serverless';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);

    const queue = await sql`
      SELECT id, code, status, created_at, processed_at
      FROM code_queue
      WHERE status = 'pending'
      ORDER BY created_at ASC
    `;

    return Response.json({ success: true, queue });
  } catch (error) {
    console.error('Queue retrieval error:', error);
    return Response.json(
      { error: 'Unable to retrieve queue' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { codes } = await request.json();

    if (
      !Array.isArray(codes) ||
      codes.length > 500 ||
      !codes.every(code => /^[A-Za-z0-9]{7}$/.test(code))
    ) {
      return Response.json(
        { error: 'Invalid code list. Maximum 500 codes.' },
        { status: 400 }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    const result = await sql`
      INSERT INTO code_queue (code)
      SELECT item.code
      FROM jsonb_to_recordset(${JSON.stringify(
        codes.map(code => ({ code }))
      )}::jsonb) AS item(code VARCHAR(7))
      ON CONFLICT (code) DO NOTHING
      RETURNING code
    `;

    return Response.json({
      success: true,
      saved: result.length
    });
  } catch (error) {
    console.error('Queue save error:', error);
    return Response.json(
      { error: 'Unable to save queue' },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const { code, status } = await request.json();

    if (
      !/^[A-Za-z0-9]{7}$/.test(code || '') ||
      !['pending', 'processed'].includes(status)
    ) {
      return Response.json(
        { error: 'Invalid code or status' },
        { status: 400 }
      );
    }

    const sql = neon(process.env.DATABASE_URL);

    await sql`
      UPDATE code_queue
      SET status = ${status},
          processed_at = CASE
            WHEN ${status} = 'processed' THEN NOW()
            ELSE NULL
          END
      WHERE code = ${code}
    `;

    return Response.json({ success: true });
  } catch (error) {
    console.error('Queue update error:', error);
    return Response.json(
      { error: 'Unable to update queue' },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const { code } = await request.json();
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

    return Response.json({ success: true });
  } catch (error) {
    console.error('Queue deletion error:', error);
    return Response.json(
      { error: 'Unable to clear queue' },
      { status: 500 }
    );
  }
}
