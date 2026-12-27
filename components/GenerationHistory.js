
'use client';

import { useEffect, useState } from 'react';

export default function GenerationHistory() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadHistory() {
    try {
      setLoading(true);
      setError('');

      const response = await fetch('/api/generate/history', {
        cache: 'no-store'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load history');
      }

      setJobs(data.jobs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHistory();
  }, []);

  return (
    <section style={{
      marginTop: 24,
      padding: 16,
      border: '1px solid #333',
      borderRadius: 12
    }}>
      <h2>Generation History</h2>

      <button onClick={loadHistory}>
        Refresh History
      </button>

      {loading && <p>Loading history...</p>}
      {error && <p>{error}</p>}

      {!loading && !error && jobs.length === 0 && (
        <p>No previous generation sessions.</p>
      )}

      {jobs.map(job => (
        <div
          key={job.id}
          style={{
            padding: 12,
            marginTop: 12,
            border: '1px solid #444',
            borderRadius: 8
          }}
        >
          <strong>Session #{job.id}</strong>
          <p>Generated: {Number(job.generated_count).toLocaleString()}</p>
          <p>Status: {job.status}</p>
          <p>
            Created: {new Date(job.created_at).toLocaleString()}
          </p>
        </div>
      ))}
    </section>
  );
}
