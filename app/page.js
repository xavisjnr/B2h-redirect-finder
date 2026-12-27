
'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import AccountControls from '../components/AccountControls';
import CodeImporter from '../components/CodeImporter';

export default function Home() {
  const [job, setJob] = useState(null);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [transferring, setTransferring] = useState(false);
  const [transferMessage, setTransferMessage] = useState('');
  const [transferError, setTransferError] = useState('');

  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [checkError, setCheckError] = useState('');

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
      cache: 'no-store',
      credentials: 'same-origin'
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

        if (data.job?.status === 'paused' || data.completed) {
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
    if (loading || running || transferring) return;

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

  async function resetGeneration() {
    if (runningRef.current || loading || transferring) return;

    if (jobRef.current && jobRef.current.status !== 'paused') {
      setError('Pause generation before resetting.');
      return;
    }

    const confirmed = window.confirm(
      'Start a fresh generation session? Previously generated codes will remain saved in Neon.'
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
      setTransferMessage('');
      setTransferError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function transferGeneratedCodes() {
    const currentJob = jobRef.current;

    if (!currentJob?.id) {
      setTransferError('There is no generation job to transfer.');
      return;
    }

    if (Number(currentJob.generated_count || 0) === 0) {
      setTransferError('No generated codes are available to transfer.');
      return;
    }

    if (runningRef.current || running) {
      setTransferError('Pause generation before transferring its codes.');
      return;
    }

    if (transferring) return;

    const confirmed = window.confirm(
      `Send ${Number(currentJob.generated_count).toLocaleString()} generated codes from this job to the Check Section queue? Existing queue codes will be skipped. Checking will not start automatically.`
    );

    if (!confirmed) return;

    setTransferring(true);
    setTransferMessage('Preparing generated codes for transfer...');
    setTransferError('');

    let offset = 0;
    let totalSaved = 0;
    let totalDuplicates = 0;

    try {
      let done = false;

      while (!done) {
        const data = await requestJSON('/api/generate/queue', {
          method: 'POST',
          body: JSON.stringify({
            jobId: currentJob.id,
            offset
          })
        });

        totalSaved += Number(data.saved || 0);
        totalDuplicates += Number(data.duplicates || 0);

        offset = Number(data.nextOffset || offset);
        done = Boolean(data.done);

        setTransferMessage(
          `Transferring... ${offset.toLocaleString()} codes processed. ${totalSaved.toLocaleString()} added and ${totalDuplicates.toLocaleString()} duplicates skipped.`
        );

        if (!done && Number(data.processed || 0) === 0) {
          throw new Error(
            'Transfer stopped because no additional generated codes were found.'
          );
        }
      }

      setTransferMessage(
        `Transfer complete. ${totalSaved.toLocaleString()} codes added to the Check Section queue. ${totalDuplicates.toLocaleString()} duplicates skipped. You can start checking from the Check Queue when ready.`
      );

    } catch (err) {
      setTransferError(err.message || 'Unable to transfer generated codes.');
      setTransferMessage(
        `${totalSaved.toLocaleString()} codes were added before the transfer stopped. You can safely run the transfer again; existing queue codes will be skipped.`
      );
    } finally {
      setTransferring(false);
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
          Batch size: 500 codes
        </p>

        <p>Job ID: {job?.id || 'Not created'}</p>

        <button
          onClick={startGeneration}
          disabled={loading || running || transferring || job?.status === 'completed'}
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
          disabled={!running || transferring}
          style={{
            ...buttonStyle,
            background: '#dc2626',
            color: '#fff'
          }}
        >
          PAUSE
        </button>

        <button
          onClick={resetGeneration}
          disabled={loading || running || transferring || !job || job.status === 'completed'}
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
          disabled={loading || transferring}
          style={{
            ...buttonStyle,
            background: '#374151',
            color: '#fff'
          }}
        >
          REFRESH
        </button>

        <div style={{
          borderTop: '1px solid #374151',
          marginTop: 20,
          paddingTop: 15
        }}>
          <h3>Send Generated Codes to Check Section</h3>

          <p style={{ color: '#9ca3af' }}>
            Transfer the codes from this generation job into the shared
            Check Queue. Existing codes are skipped. This action does not
            start checking.
          </p>

          <button
            onClick={transferGeneratedCodes}
            disabled={
              !job ||
              generated === 0 ||
              running ||
              loading ||
              transferring
            }
            style={{
              ...buttonStyle,
              width: '100%',
              background: transferring ? '#4b5563' : '#2563eb',
              color: '#fff',
              fontWeight: 'bold',
              cursor: transferring ? 'wait' : 'pointer'
            }}
          >
            {transferring
              ? 'TRANSFERRING CODES...'
              : 'SEND GENERATED CODES TO CHECK QUEUE'}
          </button>

          {transferMessage && (
            <p style={{
              color: '#4ade80',
              marginTop: 12,
              overflowWrap: 'anywhere'
            }}>
              {transferMessage}
            </p>
          )}

          {transferError && (
            <p style={{
              color: '#f87171',
              marginTop: 12,
              overflowWrap: 'anywhere'
            }}>
              {transferError}
            </p>
          )}
        </div>

        {error && (
          <p style={{ color: '#f87171' }}>{error}</p>
        )}
      </section>

      <section style={sectionStyle}>
        <h3>Check Section</h3>

        <p style={{ color: '#9ca3af' }}>
          Enter a code to check its redirect.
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
        Generated test codes are stored separately in Neon.
      </p>

      <AccountControls />
    </main>
  );
}
