
'use client';

import { useState, useRef, useEffect } from 'react';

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
  const [checkedCount, setCheckedCount] = useState(0);
  const [matchCount, setMatchCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);

  const [codes, setCodes] = useState([]);
  const [queue, setQueue] = useState([]);
  const [checkCode, setCheckCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);

  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const [activities, setActivities] = useState([]);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [activityError, setActivityError] = useState('');

  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState('');

  const timer = useRef(null);
  const seen = useRef(new Set());

  async function logActivity(event_type, code = null, details = '') {
    try {
      await fetch('/api/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_type, code, details })
      });
    } catch (error) {
      console.error('Activity logging error:', error);
    }
  }

  async function loadQueue() {
    setQueueLoading(true);
    setQueueError('');

    try {
      const response = await fetch('/api/queue', {
        cache: 'no-store'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load queue');
      }

      const savedQueue = (data.queue || []).map(item => item.code);

      savedQueue.forEach(code => seen.current.add(code));

      setQueue(savedQueue);
    } catch (error) {
      setQueueError(error.message);
    } finally {
      setQueueLoading(false);
    }
  }

  async function saveQueueCodes(newCodes) {
    try {
      const response = await fetch('/api/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes: newCodes })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to save generated codes');
      }

      return true;
    } catch (error) {
      console.error('Queue save error:', error);
      setQueueError(error.message);
      return false;
    }
  }

  async function removeSavedCode(code) {
    const response = await fetch('/api/queue', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });

    if (!response.ok) {
      throw new Error('Unable to remove code from database');
    }
  }

  async function clearSavedQueue() {
    const response = await fetch('/api/queue', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    if (!response.ok) {
      throw new Error('Unable to clear database queue');
    }
  }

  async function markProcessed(code) {
    const response = await fetch('/api/queue', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        status: 'processed'
      })
    });

    if (!response.ok) {
      throw new Error('Unable to update queue status');
    }
  }

  async function loadActivity() {
    setLoadingActivity(true);
    setActivityError('');

    try {
      const response = await fetch('/api/activity', {
        method: 'GET',
        cache: 'no-store'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load activity');
      }

      setActivities(data.activities || []);
    } catch (error) {
      setActivityError(error.message);
    } finally {
      setLoadingActivity(false);
    }
  }

  async function loadHistory() {
    setLoadingHistory(true);
    setHistoryError('');

    try {
      const response = await fetch('/api/history', {
        method: 'GET',
        cache: 'no-store'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load history');
      }

      setHistory(data.matches || []);
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setLoadingHistory(false);
    }
  }

  function start() {
    if (timer.current) return;

    setRunning(true);
    setQueueError('');

    logActivity('generated', null, 'Generator started');

    timer.current = setInterval(async () => {
      const batch = [];

      for (let i = 0; i < 10; i++) {
        const code = generateCode();

        if (!seen.current.has(code)) {
          seen.current.add(code);
          batch.push(code);
        }
      }

      if (batch.length) {
        const saved = await saveQueueCodes(batch);

        if (!saved) return;

        setCodes(old => [...batch, ...old].slice(0, 100));

        setQueue(old => [
          ...batch.filter(code => !old.includes(code)),
          ...old
        ]);

        setTotal(old => old + batch.length);

        logActivity(
          'generated',
          null,
          `${batch.length} new codes generated and saved`
        );
      }
    }, 1000);
  }

  function stop() {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }

    setRunning(false);
    logActivity('generated', null, 'Generator stopped');
  }

  useEffect(() => {
    loadQueue();
    loadActivity();

    return () => {
      if (timer.current) {
        clearInterval(timer.current);
      }
    };
  }, []);

  function useCode(code) {
    setCheckCode(code);
    setResult(null);
  }

  async function removeCode(code) {
    try {
      await removeSavedCode(code);

      setQueue(old => old.filter(item => item !== code));

      logActivity(
        'queue_removed',
        code,
        'Code removed from queue'
      );
    } catch (error) {
      setQueueError(error.message);
    }
  }

  async function clearQueue() {
    try {
      await clearSavedQueue();

      const count = queue.length;
      setQueue([]);

      logActivity(
        'queue_cleared',
        null,
        `${count} pending codes cleared`
      );
    } catch (error) {
      setQueueError(error.message);
    }
  }

  async function checkRedirect(event) {
    event.preventDefault();

    if (!/^[A-Za-z0-9]{7}$/.test(checkCode)) {
      setResult({ error: 'Enter a valid 7-character code.' });
      return;
    }

    if (checking) return;

    setChecking(true);
    setResult(null);

    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: checkCode })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to check code');
      }

      setCheckedCount(old => old + 1);
      setResult(data);

      await logActivity(
        'checked',
        checkCode,
        'Redirect check completed'
      );

      if (data.match === '28aff') {
        setMatchCount(old => old + 1);

        await markProcessed(checkCode);

        setQueue(old => old.filter(code => code !== checkCode));

        await logActivity(
          'match',
          checkCode,
          'Confirmed 28AFF match'
        );

        loadHistory();
        loadQueue();
      }

      loadActivity();

    } catch (error) {
      setFailedCount(old => old + 1);
      setResult({ error: error.message });

      await logActivity(
        'failed',
        checkCode,
        error.message
      );

      loadActivity();

    } finally {
      setChecking(false);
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

      <h1>Theoracle</h1>
      <p>Code generator and redirect checker</p>

      <section style={sectionStyle}>
        <h3>Activity Monitor</h3>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 15
        }}>
          <div>
            <h2>{total.toLocaleString()}</h2>
            <p>Generated this session</p>
          </div>

          <div>
            <h2>{queue.length.toLocaleString()}</h2>
            <p>Waiting in queue</p>
          </div>

          <div>
            <h2>{checkedCount.toLocaleString()}</h2>
            <p>Checked this session</p>
          </div>

          <div>
            <h2 style={{ color: '#4ade80' }}>
              {matchCount.toLocaleString()}
            </h2>
            <p>Confirmed matches</p>
          </div>

          <div>
            <h2 style={{ color: '#f87171' }}>
              {failedCount.toLocaleString()}
            </h2>
            <p>Failed checks</p>
          </div>
        </div>
      </section>

      <section style={sectionStyle}>
        <h3>Code Generator</h3>

        <h2 style={{
          color: running ? '#4ade80' : '#fbbf24'
        }}>
          {running ? 'RUNNING' : 'STOPPED'}
        </h2>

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
          <div style={{
            marginTop: 18,
            overflowWrap: 'anywhere'
          }}>
            {result.error ? (
              <p style={{ color: '#f87171' }}>
                {result.error}
              </p>
            ) : result.match === '28aff' ? (
              <>
                <h3 style={{ color: '#4ade80' }}>
                  28AFF MATCH FOUND
                </h3>
                <p>Code: {checkCode}</p>
                <p>
                  Destination: {result.result.destination}
                </p>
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
        <h3>Code Queue ({queue.length})</h3>

        {queueLoading && <p>Loading saved queue...</p>}

        {queueError && (
          <p style={{ color: '#f87171' }}>{queueError}</p>
        )}

        <button
          onClick={clearQueue}
          disabled={queue.length === 0}
          style={{ padding: 10, marginBottom: 12 }}
        >
          CLEAR QUEUE
        </button>

        <button
          onClick={loadQueue}
          disabled={queueLoading}
          style={{ padding: 10, marginLeft: 8 }}
        >
          REFRESH QUEUE
        </button>

        <div style={{
          maxHeight: 300,
          overflowY: 'auto',
          background: '#111827',
          padding: 12,
          borderRadius: 8
        }}>
          {queue.length === 0 ? (
            <p>No codes waiting in queue.</p>
          ) : (
            queue.map(code => (
              <div
                key={code}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  borderBottom: '1px solid #374151',
                  padding: '9px 0'
                }}
              >
                <strong>{code}</strong>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => useCode(code)}>
                    USE
                  </button>

                  <button onClick={() => removeCode(code)}>
                    REMOVE
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section style={sectionStyle}>
        <h3>Recent Activity</h3>

        <button
          onClick={loadActivity}
          disabled={loadingActivity}
          style={{ padding: 12 }}
        >
          {loadingActivity ? 'Loading...' : 'REFRESH ACTIVITY'}
        </button>

        {activityError && (
          <p style={{ color: '#f87171' }}>{activityError}</p>
        )}

        {activities.length === 0 && !activityError && (
          <p>No activity records yet.</p>
        )}

        {activities.map(item => (
          <div
            key={item.id}
            style={{
              borderTop: '1px solid #374151',
              paddingTop: 10,
              marginTop: 10,
              overflowWrap: 'anywhere'
            }}
          >
            <strong>
              {item.event_type.replace('_', ' ').toUpperCase()}
            </strong>

            {item.code && <p>Code: {item.code}</p>}
            {item.details && <p>{item.details}</p>}

            <small style={{ color: '#9ca3af' }}>
              {new Date(item.created_at).toLocaleString()}
            </small>
          </div>
        ))}
      </section>

      <section style={sectionStyle}>
        <h3>Saved Match History</h3>

        <button
          onClick={loadHistory}
          disabled={loadingHistory}
          style={{ padding: 14 }}
        >
          {loadingHistory ? 'Loading...' : 'LOAD HISTORY'}
        </button>

        {historyError && (
          <p style={{ color: '#f87171' }}>{historyError}</p>
        )}

        {!historyError && history.length === 0 && (
          <p style={{ color: '#fbbf24' }}>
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

      <section style={sectionStyle}>
        <h3>Recently Generated Codes</h3>

        {codes.length === 0 ? (
          <p>No codes generated this session.</p>
        ) : (
          codes.map(code => (
            <p key={code}>{code}</p>
          ))
        )}
      </section>

      <p style={{ color: '#fbbf24', marginTop: 20 }}>
        Generated codes are saved in the database queue
        for controlled checking.
      </p>

    </main>
  );
}
