
export async function POST(request) {
  try {
    const { code, destination } = await request.json();

    if (
      typeof code !== 'string' ||
      !/^[A-Za-z0-9]{7}$/.test(code) ||
      typeof destination !== 'string'
    ) {
      return Response.json(
        { error: 'Invalid notification details' },
        { status: 400 }
      );
    }

    const url = new URL(destination);

    if (!['www.28aff.com', '28aff.com'].includes(url.hostname)) {
      return Response.json(
        { error: 'Invalid destination' },
        { status: 400 }
      );
    }

    if (
      !process.env.RESEND_API_KEY ||
      !process.env.ALERT_EMAIL
    ) {
      return Response.json(
        { error: 'Email settings are missing' },
        { status: 500 }
      );
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: 'Theoracle <onboarding@resend.dev>',
        to: [process.env.ALERT_EMAIL],
        subject: 'Theoracle: Confirmed Match',
        html: `
          <h2>Confirmed 28AFF Match</h2>
          <p><strong>Code:</strong> ${code}</p>
          <p><strong>Destination:</strong>
            <a href="${url.href}">${url.href}</a>
          </p>
          <p>A confirmed match was recorded in Theoracle.</p>
        `
      })
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('Resend error:', error);

      return Response.json(
        { error: 'Email notification failed' },
        { status: 502 }
      );
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error('Notification error:', error);

    return Response.json(
      { error: 'Unable to send notification' },
      { status: 500 }
    );
  }
}
