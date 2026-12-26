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
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    });

    const destination = response.headers.get('location');

    if (!destination) {
      return Response.json({ match: null });
    }

    const url = new URL(destination, 'https://b2h.to');

    const allowedHosts = [
      'goka.ng',
      'www.28aff.com',
      '28aff.com'
    ];

    if (!allowedHosts.includes(url.hostname)) {
      return Response.json({ match: null });
    }

    let match = null;

    if (url.hostname === 'goka.ng') match = 'Goka';
    if (url.hostname.includes('28aff.com')) match = '28aff';

    return Response.json({
      match,
      result: { destination: url.href }
    });

  } catch (error) {
    return Response.json(
      { error: 'Unable to check this link' },
      { status: 500 }
    );
  }
}
