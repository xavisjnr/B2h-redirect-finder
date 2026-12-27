
'use client';

import { useEffect, useRef, useState } from 'react';

export default function CheckQueue() {
  const [queue, setQueue] = useState([]);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(0);
  const [matches, setMatches] = useState(0);

  const runningRef = useRef(false);

  async function loadQueue() {
    try {
      const response = await fetch('/api/queue', {
        cache: 'no-store'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load queue.');
      }

      setQueue(data.queue || []);
    } catch (err) {
      setError(err.message);
    }
  }

  async function processQueue() {
    if (runningRef.current) return;

    runningRef.current = true;
    setRunning(true);
    setError('');
    setMessage('Checking queued codes...');

    try {
      while (runningRef.current) {
        const response = await fetch('/api/queue/process', {
          method: 'POST',
          cache: 'no-store'
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Queue checking failed.');
        }

        if (data.finished) {
          setMessage('All pending codes have been checked.');
          break;
        }

        setChecked(value => value + 1);

        if (data.result === 'match') {
          setMatches(value => value + 1);
        }

        await loadQueue();

        // Small delay between requests to avoid flooding the endpoint.
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } catch (err) {
      setError(err.message);
      setMessage('Checking stopped because of an error.');
    } finally {
      runningRef.current = false;
      setRunning(false);
      await loadQueue();
    }
  }

  function pauseQueue() {
    runningRef.current = false;
    setRunning(false);
    setMessage('Pause requested. The current code will finish first.');
  }

  useEffect(() => {
    loadQueue();

    return () => {
      runningRef.current = false;
    };
  }, []);

  return (
    <section style={{
      background: '#1f2937',
      padding: 20,
      borderRadius: 12,
      marginTop: 20
    }}>
      <h3>Check Queue</h3>

      <p style={{ color: '#9ca3af' }}>
        Pending codes: {queue.length.toLocaleString()}
      </p>

      <p style={{ color: '#9ca3af' }}>
        Checked this session: {checked.toLocaleString()}
      </p>

      <p style={{ color: '#4ade80' }}>
        Matches this session: {matches.toLocaleString()}
      </p>

      <p style={{
        color: running ? '#4ade80' : '#fbbf24'
      }}>
        {running ? 'CHECKING' : 'STOPPED'}
      </p>

      <button
        onClick={processQueue}
        disabled={running || loading}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginRight: 8,
          marginTop: 8,
          background: '#16a34a',
          color: '#fff',
          fontWeight: 'bold'
        }}
      >
        START CHECKING
      </button>

      <button
        onClick={pauseQueue}
        disabled={!running}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginRight: 8,
          marginTop: 8,
          background: '#dc2626',
          color: '#fff'
        }}
      >
        PAUSE
      </button>

      <button
        onClick={loadQueue}
        disabled={running}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginTop: 8,
          background: '#374151',
          color: '#fff'
        }}
      >
        REFRESH QUEUE
      </button>

      {message && (
        <p style={{ color: '#d1d5db', marginTop: 15 }}>
          {message}
        </p>
      )}

      {error && (
        <p style={{ color: '#f87171', marginTop: 15 }}>
          {error}
        </p>
      )}

      <div style={{ marginTop: 20 }}>
        <strong>Pending code list</strong>

        {queue.length === 0 ? (
          <p style={{ color: '#9ca3af' }}>
            No pending codes in the queue.
          </p>
        ) : (
          queue.slice(0, 20).map(item => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 10,
                borderTop: '1px solid #374151',
                padding: '10px 0',
                overflowWrap: 'anywhere'
              }}
            >
              <span>{item.code}</span>
              <span style={{ color: '#9ca3af', fontSize: 12 }}>
                {item.source || 'uploaded'}
              </span>
            </div>
          ))
        )}

        {queue.length > 20 && (
          <p style={{ color: '#9ca3af', fontSize: 12 }}>
            Showing the first 20 pending codes.
          </p>
        )}
      </div>
    </section>
  );
}
