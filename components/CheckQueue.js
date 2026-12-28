
'use client';

import { useEffect, useRef, useState } from 'react';

export default function CheckQueue({ onMatchFound }) {
  const [queue, setQueue] = useState([]);
  const [running, setRunning] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(0);
  const [matches, setMatches] = useState(0);
  const [failed, setFailed] = useState(0);
  const [total, setTotal] = useState(0);

  const runningRef = useRef(false);

  async function loadQueue() {
    setLoading(true);

    try {
      const response = await fetch('/api/queue', {
        cache: 'no-store',
        credentials: 'same-origin'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load queue.');
      }

      setQueue(data.queue || []);
      return true;
    } catch (err) {
      setError(err.message || 'Unable to load queue.');
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function processQueue() {
    if (runningRef.current) return;

    runningRef.current = true;
    setRunning(true);
    setPausing(false);
    setError('');
    setMessage('Checking queued codes...');
    setChecked(0);
    setMatches(0);
    setFailed(0);

    const initialCount = queue.length;
    setTotal(initialCount);

    let batchCount = 0;

    try {
      while (runningRef.current) {
        const response = await fetch('/api/queue/process', {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin'
        });

        const data = await response.json();

        if (!response.ok) {
          if (data.code) {
            setFailed(value => value + 1);
            setChecked(value => value + 1);

            setQueue(current =>
              current.filter(item => item.code !== data.code)
            );

            batchCount++;

            if (batchCount >= 10) {
              await loadQueue();
              batchCount = 0;
            }

            if (runningRef.current) {
              await new Promise(resolve =>
                setTimeout(resolve, 500)
              );
            }

            continue;
          }

          throw new Error(
            data.error || 'Queue checking failed.'
          );
        }

        if (data.finished) {
          setMessage('All pending codes have been checked.');
          break;
        }

        setChecked(value => value + 1);

        if (data.result === 'match') {
          setMatches(value => value + 1);

          if (typeof onMatchFound === 'function') {
            await onMatchFound(data);
          }
        }

        setQueue(current =>
          current.filter(item => item.code !== data.code)
        );

        batchCount++;

        if (batchCount >= 10) {
          await loadQueue();
          batchCount = 0;
        }

        await new Promise(resolve =>
          setTimeout(resolve, 500)
        );
      }

      if (!runningRef.current) {
        setMessage(
          'Checking paused. The current request has finished.'
        );
      }
    } catch (err) {
      setError(err.message || 'Queue checking failed.');
      setMessage('Checking stopped because of an error.');
    } finally {
      runningRef.current = false;
      setRunning(false);
      setPausing(false);
      await loadQueue();
    }
  }

  function pauseQueue() {
    if (!runningRef.current) return;

    runningRef.current = false;
    setPausing(true);
    setMessage(
      'Pause requested. Finishing the current code...'
    );
  }

  useEffect(() => {
    loadQueue();

    function handleQueueUpdated() {
      loadQueue();
    }

    window.addEventListener(
      'theoracle:queue-updated',
      handleQueueUpdated
    );

    return () => {
      window.removeEventListener(
        'theoracle:queue-updated',
        handleQueueUpdated
      );

      runningRef.current = false;
    };
  }, []);

  const progress = total > 0
    ? Math.min(100, Math.round((checked / total) * 100))
    : 0;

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

      <p style={{ color: '#f87171' }}>
        Failed this session: {failed.toLocaleString()}
      </p>

      <p style={{
        color: pausing
          ? '#fbbf24'
          : running
            ? '#4ade80'
            : '#9ca3af'
      }}>
        {pausing
          ? 'PAUSING'
          : running
            ? 'CHECKING'
            : 'STOPPED'}
      </p>

      <div style={{
        width: '100%',
        height: 10,
        background: '#374151',
        borderRadius: 10,
        overflow: 'hidden',
        marginTop: 12
      }}>
        <div style={{
          width: `${progress}%`,
          height: '100%',
          background: '#16a34a',
          transition: 'width 0.3s'
        }} />
      </div>

      <p style={{ color: '#9ca3af', fontSize: 12 }}>
        {progress}% of the starting queue processed
      </p>

      <button
        onClick={processQueue}
        disabled={running || loading || queue.length === 0}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginRight: 8,
          marginTop: 8,
          background: '#16a34a',
          color: '#fff',
          fontWeight: 'bold',
          opacity: running || loading || queue.length === 0
            ? 0.5
            : 1
        }}
      >
        START CHECKING
      </button>

      <button
        onClick={pauseQueue}
        disabled={!running || pausing}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginRight: 8,
          marginTop: 8,
          background: '#dc2626',
          color: '#fff',
          opacity: !running || pausing ? 0.5 : 1
        }}
      >
        {pausing ? 'PAUSING...' : 'PAUSE'}
      </button>

      <button
        onClick={loadQueue}
        disabled={running || loading}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginTop: 8,
          background: '#374151',
          color: '#fff',
          opacity: running || loading ? 0.5 : 1
        }}
      >
        {loading ? 'REFRESHING...' : 'REFRESH QUEUE'}
      </button>

      {message && (
        <p style={{ color: '#d1d5db', marginTop: 15 }}>
          {message}
        </p>
      )}

      {error && (
        <p style={{
          color: '#f87171',
          marginTop: 15,
          overflowWrap: 'anywhere'
        }}>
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
              <span style={{
                color: '#9ca3af',
                fontSize: 12
              }}>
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
