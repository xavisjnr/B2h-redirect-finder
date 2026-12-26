'use client';

import { useState, useRef } from 'react';

const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateCode() {
  let code = '';

  for (let i = 0; i < 7; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }

  return code;
}

export default function Home() {
  const [running, setRunning] = useState(false);
  const [total, setTotal] = useState(0);
  const [codes, setCodes] = useState([]);
  const [checkCode, setCheckCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);

  const [dashboardSecret, setDashboardSecret] = useState('');
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const timer = useRef(null);
  const seen = useRef(new Set());

  function start() {
    if (running) return;

    setRunning(true);

    timer.current = setInterval(() => {
      const batch = [];

      for (let i = 0; i < 10; i++) {
        const code = generateCode();

        if (!seen.current.has(code)) {
          seen.current.add(code);
          batch.push(code);
        }
      }

      setCodes(old => [...batch, ...old].slice(0, 100));
      setTotal(old => old + batch.length);
    }, 1000);
  }

  function stop() {
    clearInterval(timer.current);
    setRunning(false);
  }

  async function checkRedirect(event) {
    event.preventDefault();

    if (!/^[A-Za-z0-9]{7}$/.test(checkCode)) {
      setResult({ error: 'Enter a valid 7-character code.' });
      return;
    }

    setChecking(true);
    setResult(null);

    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ code: checkCode })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to check code');
      }

      setResult(data);
    } catch (error) {
      setResult({ error: error.message });
    } finally {
      setChecking(false);
    }
  }

  async function loadHistory() {
    if (!dashboardSecret.trim()) {
      setHistoryError('Enter your dashboard password.');
      return;
    }

    setLoadingHistory(true);
    setHistoryError('');

    try {
      const response = await fetch('/api/history', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${dashboardSecret}`
        },
        cache: 'no-store'
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Incorrect dashboard password.');
        }

        throw new Error(data.error || 'Unable to load history.');
      }

      setHistory(data.matches || []);
    } catch (error) {
      setHistoryError(error.message);
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }

  const sectionStyle = {
    background: '#1f2937',
    padding: 20,
    borderRadius: 12,
    marginTop: 20
  };

  const inputStyle = {
    width: '100%',
    padding: 13,
    borderRadius: 7,
    border: 'none',
    marginBottom: 12,
    boxSizing: 'border-box'
  };

  return (
    <main style={{
      maxWidth: 650,
      margin: '40px auto',
      padding: 20,
      fontFamily: 'Arial',
      color: '#fff',
      background: '#111827',
      minHeight: '90vh',
      borderRadius: 15
    }}>
      <h1>28AFF Finder</h1>
      <p>Code generator and redirect checker</p>

      <section style={sectionStyle}>
        <h3>Code Generator</h3>

        <p>Generator status</p>

        <h2 style={{ color: running ? '#4ade80' : '#fbbf24' }}>
          {running ? 'RUNNING' : 'STOPPED'}
        </h2>

        <h1>{total.toLocaleString()}</h1>
        <p>Unique codes generated</p>

        <button
          onClick={start}
          disabled={running}
          style={{ padding: 14, marginRight: 10 }}
        >
          GO
        </button>

        <button
          onClick={stop}
          disabled={!running}
          style={{ padding: 14 }}
        >
          STOP
        </button>
      </section>

      <section style={sectionStyle}>
        <h3>Redirect Checker</h3>

        <p>Enter a known or approved test code</p>

        <form onSubmit={checkRedirect}>
          <input
            value={checkCode}
            onChange={e => setCheckCode(e.target.value)}
            placeholder="Enter 7-character code"
            maxLength={7}
            style={inputStyle}
          />

          <button
            type="submit"
            disabled={checking}
            style={{ padding: 14 }}
          >
            {checking ? 'Checking...' : 'CHECK REDIRECT'}
          </button>
        </form>

        {result && (
          <div style={{ marginTop: 18, overflowWrap: 'anywhere' }}>
            {result.error ? (
              <p style={{ color: '#f87171' }}>{result.error}</p>
            ) : result.match === '28aff' ? (
              <>
                <h3 style={{ color: '#4ade80' }}>28AFF MATCH FOUND</h3>
                <p>Code: {checkCode}</p>
                <p>Destination: {result.result.destination}</p>
              </>
            ) : (
              <p style={{ color: '#fbbf24' }}>
                No 28AFF match found for this code.
              </p>
            )}
          </div>
        )}
      </section>

      <section style={sectionStyle}>
        <h3>Saved Match History</h3>

        <p>Enter your dashboard password to view saved matches.</p>

        <input
          type="password"
          value={dashboardSecret}
          onChange={e => setDashboardSecret(e.target.value)}
          placeholder="Dashboard password"
          autoComplete="current-password"
          style={inputStyle}
        />

        <button
          onClick={loadHistory}
          disabled={loadingHistory}
          style={{ padding: 14 }}
        >
          {loadingHistory ? 'Loading...' : 'LOAD HISTORY'}
        </button>

        {historyError && (
          <p style={{ color: '#f87171', marginTop: 15 }}>
            {historyError}
          </p>
        )}

        {!historyError && history.length === 0 && (
          <p style={{ color: '#fbbf24', marginTop: 15 }}>
            No saved matches to display.
          </p>
        )}

        {history.map(item => (
          <div
            key={item.id}
            style={{
              borderTop: '1px solid #374151',
              paddingTop: 12,
              marginTop: 12,
              overflowWrap: 'anywhere'
            }}
          >
            <p><strong>Code:</strong> {item.code}</p>
            <p><strong>Destination:</strong> {item.destination}</p>
            <p>
              <strong>Found:</strong>{' '}
              {item.found_at
                ? new Date(item.found_at).toLocaleString()
                : 'Date unavailable'}
            </p>
          </div>
        ))}
      </section>

      <h3>Generated Codes</h3>

      <div style={{
        background: '#1f2937',
        padding: 15,
        borderRadius: 10,
        maxHeight: 300,
        overflowY: 'auto'
      }}>
        {codes.length === 0
          ? 'No codes generated yet'
          : codes.map(code => (
              <p key={code} style={{ margin: '8px 0' }}>
                {code}
              </p>
            ))
        }
      </div>

      <p style={{ color: '#fbbf24', marginTop: 20 }}>
        Generated codes are not automatically submitted for checking.
      </p>
    </main>
  );
}
