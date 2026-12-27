
import { neon } from '@neondatabase/serverless';

export async function POST(request) {
  try {
    const { code } = await request.json();

    if (!/^[A-Za-z0-9]{7}$/.test(code || '')) {
      return Response.json({ error: 'Invalid code' }, { status: 400 });
    }

    const response = await fetch(`https://b2h.to/${code}`, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });

    const destination = response.headers.get('location');

    if (!destination) {
      return Response.json({ match: null });
    }

    const url = new URL(destination, 'https://b2h.to');

    if (!['www.28aff.com', '28aff.com'].includes(url.hostname)) {
      return Response.json({ match: null });
    }

    const sql = neon(process.env.DATABASE_URL);

    await sql`
      INSERT INTO matches (code, destination)
      VALUES (${code}, ${url.href})
      ON CONFLICT (code) DO NOTHING
    `;

    const emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: 'Theoracle <onboarding@resend.dev>',
        to: [process.env.ALERT_EMAIL],
        subject: 'Theoracle: Confirmed Match',
        html: `
          <h2>Confirmed 28AFF Match</h2>
          <p><strong>Code:</strong> ${code}</p>
          <p><strong>Destination:</strong> <a href="${url.href}">${url.href}</a></p>
          <p>A confirmed match was recorded in Theoracle.</p>
        `
      })
    });

    if (!emailResponse.ok) {
      console.error('Email notification failed:', await emailResponse.text());
    }

    return Response.json({
      match: '28aff',
      result: { destination: url.href },
      notificationSent: emailResponse.ok
    });

  } catch (error) {
    console.error(error);
    return Response.json(
      { error: 'Unable to check or save this link' },
      { status: 500 }
    );
  }
}
