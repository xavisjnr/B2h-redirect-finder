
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
        const data = await requestJSON('/api/generate/process', {
          method: 'POST',
          body: JSON.stringify({ jobId })
        });

        if (data.job) updateJob(data.job);

        if (data.completed || data.job?.status === 'completed') {
          runningRef.current = false;
          break;
        }

        if (data.job?.status === 'paused') {
          runningRef.current = false;
          break;
        }

        await new Promise(resolve => setTimeout(resolve, 150));
      }
    } catch (err) {
      setError(err.message);
      runningRef.current = false;
    } finally {
      runningRef.current = false;
      setRunning(false);
      await loadProgress();
    }
  }

  async function createJob() {
    if (loading || running) return;

    setLoading(true);
    setError('');

    try {
      const data = await requestJSON('/api/generate', {
        method: 'POST',
        body: JSON.stringify({ action: 'create' })
      });

      updateJob(data.job);
      processLoop(data.job.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function resumeJob() {
    if (!job || loading || running) return;

    setLoading(true);
    setError('');

    try {
      if (job.status === 'paused') {
        const data = await requestJSON('/api/generate/control', {
          method: 'PATCH',
          body: JSON.stringify({
            jobId: job.id,
            action: 'resume'
          })
        });

        updateJob(data.job);
      }

      processLoop(job.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function pauseJob() {
    if (!job || !running) return;

    runningRef.current = false;
    setRunning(false);

    try {
      const data = await requestJSON('/api/generate/control', {
        method: 'PATCH',
        body: JSON.stringify({
          jobId: job.id,
          action: 'pause'
        })
      });

      updateJob(data.job);
    } catch (err) {
      setError(err.message);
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
  const target = Number(job?.target_count || 1000000);
  const percentage = target
    ? Math.min(100, (generated / target) * 100)
    : 0;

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
          color: job?.status === 'completed'
            ? '#4ade80'
            : running ? '#4ade80' : '#fbbf24'
        }}>
          {running ? 'RUNNING' : (job?.status || 'NO JOB').toUpperCase()}
        </h2>

        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginTop: 20
        }}>
          <strong>{generated.toLocaleString()}</strong>
          <strong>{target.toLocaleString()}</strong>
        </div>

        <div style={{
          background: '#374151',
          height: 13,
          borderRadius: 10,
          overflow: 'hidden',
          marginTop: 10
        }}>
          <div style={{
            width: `${percentage}%`,
            height: '100%',
            background: '#22c55e',
            transition: 'width 0.3s'
          }} />
        </div>

        <p>{percentage.toFixed(2)}% completed</p>

        <p>Job ID: {job?.id || 'Not created'}</p>

        <button
          onClick={createJob}
          disabled={loading || running || (
            job && job.status !== 'completed'
          )}
          style={buttonStyle}
        >
          {loading ? 'PLEASE WAIT...' : 'NEW GENERATION JOB'}
        </button>

        <button
          onClick={resumeJob}
          disabled={loading || running || !job ||
            !['pending', 'paused', 'running'].includes(job.status)}
          style={buttonStyle}
        >
          {running ? 'RUNNING...' : 'START / RESUME'}
        </button>

        <button
          onClick={pauseJob}
          disabled={!running}
          style={buttonStyle}
        >
          PAUSE
        </button>

        <button
          onClick={loadProgress}
          disabled={loading}
          style={buttonStyle}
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
