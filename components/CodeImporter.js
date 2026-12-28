
'use client';

import { useState } from 'react';
import JSZip from 'jszip';
import CheckQueue from './CheckQueue';

const CODE_PATTERN = /\b[A-Za-z0-9]{7}\b/g;
const BATCH_SIZE = 500;

export default function CodeImporter({ onMatchFound }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function selectFiles(event) {
    setFiles(Array.from(event.target.files || []));
    setMessage('');
    setError('');
  }

  async function readFile(file) {
    const name = file.name.toLowerCase();

    if (name.endsWith('.zip')) {
      const zip = await JSZip.loadAsync(file);
      const contents = [];

      for (const entry of Object.values(zip.files)) {
        if (
          !entry.dir &&
          /\.(txt|csv|log)$/i.test(entry.name)
        ) {
          contents.push(await entry.async('string'));
        }
      }

      return contents.join('\n');
    }

    if (/\.(txt|csv|log)$/i.test(name)) {
      return await file.text();
    }

    return '';
  }

  async function importCodes() {
    if (!files.length || loading) return;

    setLoading(true);
    setMessage('');
    setError('');

    try {
      const extracted = [];

      for (const file of files) {
        const content = await readFile(file);
        const matches = content.match(CODE_PATTERN) || [];
        extracted.push(...matches);
      }

      const uniqueCodes = [...new Set(extracted)];

      if (!uniqueCodes.length) {
        throw new Error(
          'No valid 7-character codes were found in the selected files.'
        );
      }

      let saved = 0;
      let duplicates = 0;

      for (let i = 0; i < uniqueCodes.length; i += BATCH_SIZE) {
        const batch = uniqueCodes.slice(i, i + BATCH_SIZE);

        const response = await fetch('/api/queue', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            codes: batch,
            source: 'uploaded'
          })
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || 'Unable to add codes to the queue.'
          );
        }

        saved += Number(data.saved || 0);
        duplicates += Number(data.duplicates || 0);
      }

      setMessage(
        `Import complete. ${saved.toLocaleString()} codes added to the Check Section queue. ${duplicates.toLocaleString()} duplicates skipped.`
      );

      setFiles([]);

      const input = document.getElementById(
        'theoracle-code-files'
      );

      if (input) input.value = '';

      window.dispatchEvent(
        new Event('theoracle:queue-updated')
      );

    } catch (err) {
      setError(err.message || 'Import failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={{
      background: '#1f2937',
      padding: 20,
      borderRadius: 12,
      marginTop: 20
    }}>
      <h3>Authorized Code Import</h3>

      <p style={{ color: '#9ca3af' }}>
        Upload authorized codes from TXT, CSV, ZIP files or a folder.
        Valid 7-character codes will be extracted and added to the Check Section queue.
      </p>

      <input
        id="theoracle-code-files"
        type="file"
        multiple
        accept=".txt,.csv,.zip,.log"
        onChange={selectFiles}
        style={{
          display: 'block',
          width: '100%',
          marginTop: 15,
          color: '#fff'
        }}
      />

      <input
        type="file"
        multiple
        webkitdirectory=""
        onChange={selectFiles}
        style={{
          display: 'block',
          width: '100%',
          marginTop: 15,
          color: '#9ca3af'
        }}
      />

      <p style={{ color: '#9ca3af', fontSize: 13 }}>
        {files.length
          ? `${files.length} file(s) selected`
          : 'No files selected'}
      </p>

      <button
        onClick={importCodes}
        disabled={!files.length || loading}
        style={{
          padding: 13,
          borderRadius: 7,
          border: 'none',
          marginTop: 8,
          background: loading ? '#4b5563' : '#2563eb',
          color: '#fff',
          fontWeight: 'bold',
          cursor: loading ? 'wait' : 'pointer',
          width: '100%'
        }}
      >
        {loading
          ? 'IMPORTING CODES...'
          : 'IMPORT TO CHECK SECTION'}
      </button>

      {message && (
        <p style={{
          color: '#4ade80',
          marginTop: 15,
          overflowWrap: 'anywhere'
        }}>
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

      <CheckQueue onMatchFound={onMatchFound} />
    </section>
  );
}
