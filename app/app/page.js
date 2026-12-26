'use client';

import { useState } from 'react';

export default function Home() {
  const [code, setCode] = useState('');
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);

  async function checkLink() {
    if (!/^[A-Za-z0-9]{7}$/.test(code)) {
      setResult('Enter a valid 7-character code');
      return;
    }

    setLoading(true);
    setResult('Checking...');

    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });

      const data = await response.json();
      setResult(data.match
        ? `Match found: ${data.match}\n${data.result.destination}`
        : 'No matching destination found');
    } catch {
      setResult('Unable to check link');
    }

    setLoading(false);
  }

  return (
    <main style={{ maxWidth: 600, margin: '60px auto', padding: 20, fontFamily: 'Arial' }}>
      <h1>B2H Redirect Checker</h1>
      <p>Check an authorized B2H short-link code.</p>

      <input
        value={code}
        onChange={e => setCode(e.target.value)}
        placeholder="Enter 7-character code"
        maxLength={7}
        style={{ padding: 12, width: '100%', boxSizing: 'border-box' }}
      />

      <button onClick={checkLink} disabled={loading}
        style={{ padding: 12, marginTop: 15 }}>
        {loading ? 'Checking...' : 'Check link'}
      </button>

      <pre style={{ whiteSpace: 'pre-wrap', marginTop: 20 }}>{result}</pre>
    </main>
  );
}
