'use client';

import { useState, useRef, useEffect } from 'react';
import AccountControls from '../components/AccountControls';

export default function Home() {
  const [job, setJob] = useState(null);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);

  const runningRef = useRef(false);
  const jobRef = useRef(null);

  function updateJob(nextJob) {
    jobRef.current = nextJob;
    setJob(nextJob);
  }

  async function requestJSON(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      },
      cache: 'no-store'
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  }

  async function loadProgress() {
    try {
      const data = await requestJSON('/api/generate', {
        method: 'POST',
        body: JSON.stringify({ action: 'progress' })
      });

      if (data.job) updateJob(data.job);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadHistory() {
    setLoadingHistory(true);
    setHistoryError('');

    try {
      const data = await requestJSON('/api/history');
      setHistory(data.matches || []);
    } catch (err) {
      setHistoryError(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }

  async function processLoop(jobId) {
    if (runningRef.current) return;

    runningRef.current = true;
    setRunning(true);
    setError('');

    try {
      while (runningRef.current) {
        let data;

        try {
          data = await requestJSON('/api/generate/process', {
            method: 'POST',
            body: JSON.stringify({ jobId })
          });
        } catch (err) {
          if (!runningRef.current) break;
          throw err;
        }

        if (data.job) updateJob(data.job);

        if (data.job?.status === 'paused') {
          break;
        }

        if (data.completed) {
          break;
        }

        await new Promise(resolve => setTimeout(resolve, 150));
      }
    } catch (err) {
      if (runningRef.current) {
        setError(err.message);
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
      await loadProgress();
    }
  }

  async function startGeneration() {
    if (loading || running) return;

    setLoading(true);
    setError('');

    try {
      let currentJob = jobRef.current;

      if (!currentJob) {
        const data = await requestJSON('/api/generate', {
          method: 'POST',
          body: JSON.stringify({ action: 'create' })
        });

        currentJob = data.job;
        updateJob(currentJob);
      }

      if (currentJob.status === 'paused') {
        const data = await requestJSON('/api/generate/control', {
          method: 'PATCH',
          body: JSON.stringify({
            jobId: currentJob.id,
            action: 'resume'
          })
        });

        currentJob = data.job;
        updateJob(currentJob);
      }

      if (currentJob.status === 'completed') {
        throw new Error('This job has already completed.');
      }

      processLoop(currentJob.id);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function pauseJob() {
    if (!jobRef.current || !runningRef.current) return;

    const currentJob = jobRef.current;

    runningRef.current = false;
    setRunning(false);

    try {
      const data = await requestJSON('/api/generate/control', {
        method: 'PATCH',
        body: JSON.stringify({
          jobId: currentJob.id,
          action: 'pause'
        })
      });

      updateJob(data.job);
    } catch (err) {
      setError(err.message);
      await loadProgress();
    }
  }

  useEffect(() => {
    loadProgress();
    loadHistory();

    return () => {
      runningRef.current = false;
    };
  }, []);

  const generated = Number(job?.generated_count || 0);

  const sectionStyle = {
    background: '#1f2937',
    padding: 20,
    borderRadius: 12,
    marginTop: 20
  };

  const buttonStyle = {
    padding: 13,
    borderRadius: 7,
    border: 'none',
    marginRight: 8,
    marginTop: 8,
    cursor: 'pointer'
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
      <p>Code generation and redirect management</p>

      <section style={sectionStyle}>
        <h3>Generation Monitor</h3>

        <h2 style={{
          color: running ? '#4ade80' : '#fbbf24'
        }}>
          {running
            ? 'RUNNING'
            : (job?.status || 'READY').toUpperCase()}
        </h2>

        <div style={{
          marginTop: 25,
          marginBottom: 20
        }}>
          <p style={{ color: '#9ca3af' }}>
            TOTAL CODES GENERATED
          </p>

          <h1 style={{
            fontSize: 38,
            color: '#4ade80',
            margin: '8px 0'
          }}>
            {generated.toLocaleString()}
          </h1>

          <p style={{ color: '#9ca3af' }}>
            Batch size: 500 codes
          </p>
        </div>

        <p>Job ID: {job?.id || 'Not created'}</p>

        <button
          onClick={startGeneration}
          disabled={loading || running || job?.status === 'completed'}
          style={{
            ...buttonStyle,
            background: '#16a34a',
            color: '#fff',
            fontWeight: 'bold'
          }}
        >
          {loading ? 'PLEASE WAIT...' : 'GO'}
        </button>

        <button
          onClick={pauseJob}
          disabled={!running}
          style={{
            ...buttonStyle,
            background: '#dc2626',
            color: '#fff'
          }}
        >
          PAUSE
        </button>

        <button
          onClick={loadProgress}
          disabled={loading}
          style={{
            ...buttonStyle,
            background: '#374151',
            color: '#fff'
          }}
        >
          REFRESH
        </button>

        {error && (
          <p style={{ color: '#f87171' }}>{error}</p>
        )}
      </section>

      <section style={sectionStyle}>
        <h3>Saved Match History</h3>

        <button
          onClick={loadHistory}
          disabled={loadingHistory}
          style={buttonStyle}
        >
          {loadingHistory ? 'LOADING...' : 'REFRESH HISTORY'}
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
          <div key={item.id} style={{
            borderTop: '1px solid #374151',
            paddingTop: 12,
            marginTop: 12,
            overflowWrap: 'anywhere'
          }}>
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

      <p style={{ color: '#fbbf24', marginTop: 20 }}>
        Generated test codes are stored separately in Neon.
      </p>

      <AccountControls />
    </main>
  );
}
