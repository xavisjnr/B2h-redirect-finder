
'use client';

import { useState } from 'react';

export default function RegisterPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleRegister(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Registration failed');
      }

      window.location.href = '/';
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.page}>
      <form onSubmit={handleRegister} style={styles.card}>
        <h1>Theoracle</h1>
        <p>Create your account</p>

        <input
          style={styles.input}
          placeholder="Choose a username"
          value={username}
          onChange={e => setUsername(e.target.value)}
          minLength={3}
          maxLength={30}
          required
        />

        <input
          style={styles.input}
          type="password"
          placeholder="Choose a password (minimum 10 characters)"
          value={password}
          onChange={e => setPassword(e.target.value)}
          minLength={10}
          maxLength={200}
          required
        />

        {error && <p style={styles.error}>{error}</p>}

        <button style={styles.button} disabled={loading}>
          {loading ? 'Creating account...' : 'CREATE ACCOUNT'}
        </button>

        <p>
          Already registered?{' '}
          <a href="/login" style={styles.link}>Login</a>
        </p>
      </form>
    </main>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    background: '#111827',
    color: '#fff',
    fontFamily: 'Arial',
    padding: 20
  },
  card: {
    background: '#1f2937',
    padding: 28,
    borderRadius: 12,
    width: '100%',
    maxWidth: 380
  },
  input: {
    width: '100%',
    padding: 13,
    marginTop: 14,
    boxSizing: 'border-box',
    borderRadius: 6,
    border: 'none'
  },
  button: {
    width: '100%',
    padding: 14,
    marginTop: 16,
    cursor: 'pointer'
  },
  error: { color: '#f87171' },
  link: { color: '#60a5fa' }
};
