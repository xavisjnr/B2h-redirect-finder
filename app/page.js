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
      <p>7-character code generator</p>

      <div style={{
        background: '#1f2937',
        padding: 20,
        borderRadius: 12,
        marginTop: 25
      }}>
        <p>Generator status</p>
        <h2 style={{ color: running ? '#4ade80' : '#fbbf24' }}>
          {running ? 'RUNNING' : 'STOPPED'}
        </h2>

        <h1>{total.toLocaleString()}</h1>
        <p>Unique codes generated</p>

        <button onClick={start} disabled={running}
          style={{ padding: 14, marginRight: 10 }}>
          GO
        </button>

        <button onClick={stop} disabled={!running}
          style={{ padding: 14 }}>
          STOP
        </button>
      </div>

      <h3>Generated codes</h3>

      <div style={{
        background: '#1f2937',
        padding: 15,
        borderRadius: 10,
        maxHeight: 350,
        overflowY: 'auto'
      }}>
        {codes.length === 0 ? 'No codes generated yet' :
          codes.map(code => (
            <p key={code} style={{ margin: '8px 0' }}>{code}</p>
          ))
        }
      </div>

      <p style={{ color: '#fbbf24', marginTop: 20 }}>
        Generator mode only. No B2H links are being checked.
      </p>
    </main>
  );
}
