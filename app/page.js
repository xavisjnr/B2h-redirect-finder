'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import AccountControls from '../components/AccountControls';
import CodeImporter from '../components/CodeImporter';

export default function Home() {
  const [job, setJob] = useState(null);
  const [running, setRunning] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [checkError, setCheckError] = useState('');

  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [automaticChecked, setAutomaticChecked] = useState(0);
  const [automaticMatches, setAutomaticMatches] = useState(0);
  const [automaticFailed, setAutomaticFailed] = useState(0);

  const runningRef = useRef(false);
  const jobRef = useRef(null);
  const activeRequestRef = useRef(null);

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
      cache: 'no-store',
      credentials: 'same-origin'
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  }

  // Tracks the active request so PAUSE can wait for it to finish.
  async function trackedRequestJSON(url, options = {}) {
    const request = requestJSON(url, options);
    activeRequestRef.current = request;

    try {
      return await request;
    } finally {
      if (activeRequestRef.current === request) {
        activeRequestRef.current = null;
      }
    }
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

  const loadHistory = useCallback(async () => {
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
  }, []);

  const handleQueueMatch = useCallback(() => {
    loadHistory();
  }, [loadHistory]);

  async function transferGeneratedBatch(jobId) {
    while (runningRef.current) {
      const data = await trackedRequestJSON('/api/generate/queue', {
        method: 'POST',
        body: JSON.stringify({ jobId })
      });

      if (!runningRef.current || data.paused) {
        return false;
      }

      if (data.done) {
        return true;
      }

      if (Number(data.processed || 0) === 0) {
        throw new Error(
          'Generated code transfer made no progress.'
        );
      }
    }

    return false;
  }

  async function checkGeneratedQueue(jobId) {
    while (runningRef.current) {
      const data = await trackedRequestJSON('/api/queue/process', {
        method: 'POST',
        body: JSON.stringify({ jobId })
      });

      if (!runningRef.current) return false;

      if (data.finished) {
        return true;
      }

      const results = data.results || [];

      if (!results.length) {
        return true;
      }

      let batchMatches = 0;
      let batchFailed = 0;

      for (const item of results) {
        if (!item.success || item.result === 'error') {
          batchFailed++;
          continue;
        }

        if (item.result === 'match') {
          batchMatches++;
        }
      }

      setAutomaticChecked(value => value + results.length);
      setAutomaticMatches(value => value + batchMatches);
      setAutomaticFailed(value => value + batchFailed);

      if (batchMatches > 0) {
        await loadHistory();
      }
    }

    return false;
  }

  async function processLoop(jobId) {
    if (runningRef.current) return;

    runningRef.current = true;
    setRunning(true);
    setError('');

    try {
      while (runningRef.current) {
        // Generate the next 5,000 codes.
        const generatedData = await trackedRequestJSON(
          '/api/generate/process',
          {
            method: 'POST',
            body: JSON.stringify({ jobId })
          }
        );

        if (!runningRef.current) break;

        if (generatedData.job) {
          updateJob(generatedData.job);
        }

        // Transfer generated codes into the queue.
        const transferred = await transferGeneratedBatch(jobId);

        if (!runningRef.current || !transferred) break;

        // Check generated codes in batches of 500.
        const checked = await checkGeneratedQueue(jobId);

        if (!runningRef.current || !checked) break;
      }

    } catch (err) {
      if (runningRef.current) {
        setError(err.message || 'Automatic processing failed.');
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
      await loadProgress();
      await loadHistory();
    }
  }

  async function startGeneration() {
    if (loading || running || pausing || job?.status === 'completed') return;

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

      setAutomaticChecked(0);
      setAutomaticMatches(0);
      setAutomaticFailed(0);

      processLoop(currentJob.id);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function pauseJob() {
    if (!jobRef.current || !runningRef.current || pausing) return;

    const currentJob = jobRef.current;

    // Stop the loop immediately so it cannot start another operation.
    runningRef.current = false;
    setRunning(false);
    setPausing(true);
    setError('');

    try {
      // Wait for the current request to finish safely.
      const activeRequest = activeRequestRef.current;

      if (activeRequest) {
        await activeRequest.catch(() => {});
      }

      // Now mark the job as paused.
      const data = await requestJSON('/api/generate/control', {
        method: 'PATCH',
        body: JSON.stringify({
          jobId: currentJob.id,
          action: 'pause'
        })
      });

      updateJob(data.job);

    } catch (err) {
      setError(err.message || 'Unable to pause generation safely.');
      await loadProgress();
    } finally {
      setPausing(false);
    }
  }

  async function resetGeneration() {
    if (runningRef.current || loading || pausing) return;

    if (jobRef.current && jobRef.current.status !== 'paused') {
      setError('Pause generation before resetting.');
      return;
    }

    const confirmed = window.confirm(
      'Start a fresh generation session? Previously generated codes and saved matches will remain in Neon.'
    );

    if (!confirmed) return;

    setLoading(true);
    setError('');

    try {
      const data = await requestJSON('/api/generate', {
        method: 'POST',
        body: JSON.stringify({ action: 'create' })
      });

      updateJob(data.job);

      setAutomaticChecked(0);
      setAutomaticMatches(0);
      setAutomaticFailed(0);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function checkCode(event) {
    event.preventDefault();

    const cleanCode = code.trim();

    if (!/^[A-Za-z0-9]{7}$/.test(cleanCode)) {
      setCheckError('Enter a valid 7-character code.');
      setCheckResult(null);
      return;
    }

    setChecking(true);
    setCheckError('');
    setCheckResult(null);

    try {
      const data = await requestJSON('/api/check', {
        method: 'POST',
        body: JSON.stringify({ code: cleanCode })
      });

      if (data.match === '28aff') {
        setCheckResult({
          match: true,
          code: cleanCode,
          destination: data.result?.destination
        });

        await loadHistory();
      } else {
        setCheckResult({
          match: false,
          code: cleanCode
        });
      }
    } catch (err) {
      setCheckError(err.message);
    } finally {
      setChecking(false);
    }
  }

  function clearCheck() {
    setCode('');
    setCheckResult(null);
    setCheckError('');
  }

  useEffect(() => {
    loadProgress();
    loadHistory();

    return () => {
      runningRef.current = false;
    };
  }, [loadHistory]);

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

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box',
    padding: 13,
    borderRadius: 7,
    border: '1px solid #4b5563',
    background: '#111827',
    color: '#fff',
    fontSize: 16,
    marginTop: 10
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
          Generation batch: 5,000 codes
        </p>

        <p>Job ID: {job?.id || 'Not created'}</p>

        <button
          onClick={startGeneration}
          disabled={loading || running || pausing || job?.status === 'completed'}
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
          disabled={!running || pausing}
          style={{
            ...buttonStyle,
            background: '#dc2626',
            color: '#fff'
          }}
        >
          {pausing ? 'WAITING FOR CURRENT BATCH...' : 'PAUSE'}
        </button>

        <button
          onClick={resetGeneration}
          disabled={
            loading ||
            running ||
            pausing ||
            !job ||
            job.status === 'completed'
          }
          style={{
            ...buttonStyle,
            background: '#d97706',
            color: '#fff'
          }}
        >
          RESET GENERATION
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

        <div style={{
          borderTop: '1px solid #374151',
          marginTop: 20,
          paddingTop: 15
        }}>
          <h3>Automatic Processing</h3>

          <p style={{ color: '#9ca3af' }}>
            Generated codes are automatically transferred to the
            Check Queue and checked against the B2H endpoint.
          </p>

          <p style={{ color: '#9ca3af' }}>
            Checked this session: {automaticChecked.toLocaleString()}
          </p>

          <p style={{ color: '#4ade80' }}>
            Matches found: {automaticMatches.toLocaleString()}
          </p>

          <p style={{ color: '#f87171' }}>
            Failed checks: {automaticFailed.toLocaleString()}
          </p>

          <p style={{ color: running ? '#4ade80' : '#9ca3af' }}>
            {running
              ? 'GENERATION, TRANSFER AND CHECKING ACTIVE'
              : 'AUTOMATIC PROCESSING STOPPED'}
          </p>
        </div>
      </section>

      <section style={sectionStyle}>
        <h3>Check Section</h3>

        <p style={{ color: '#9ca3af' }}>
          Enter a code to check its redirect manually.
        </p>

        <form onSubmit={checkCode}>
          <input
            type="text"
            value={code}
            onChange={event => {
              setCode(event.target.value);
              setCheckError('');
            }}
            placeholder="Enter 7-character code"
            maxLength={7}
            style={inputStyle}
          />

          <button
            type="submit"
            disabled={checking}
            style={{
              ...buttonStyle,
              background: '#2563eb',
              color: '#fff'
            }}
          >
            {checking ? 'CHECKING...' : 'CHECK CODE'}
          </button>

          <button
            type="button"
            onClick={clearCheck}
            disabled={checking}
            style={{
              ...buttonStyle,
              background: '#4b5563',
              color: '#fff'
            }}
          >
            CLEAR
          </button>
        </form>

        {checkError && (
          <p style={{ color: '#f87171' }}>{checkError}</p>
        )}

        {checkResult && (
          <div style={{
            marginTop: 15,
            padding: 15,
            borderRadius: 8,
            background: '#111827',
            overflowWrap: 'anywhere'
          }}>
            {checkResult.match ? (
              <>
                <h3 style={{ color: '#4ade80' }}>
                  MATCH FOUND
                </h3>
                <p>Code: {checkResult.code}</p>
                <p>Destination:</p>
                <a
                  href={checkResult.destination}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#60a5fa' }}
                >
                  {checkResult.destination}
                </a>
              </>
            ) : (
              <>
                <h3 style={{ color: '#fbbf24' }}>
                  NO MATCH
                </h3>
                <p>Code: {checkResult.code}</p>
              </>
            )}
          </div>
        )}
      </section>

      <CodeImporter onMatchFound={handleQueueMatch} />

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
        Generated codes and checking records are stored in Neon.
      </p>

      <AccountControls />
    </main>
  );
}