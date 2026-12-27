
'use client';

import { useEffect, useState } from 'react';

export default function AccountControls() {
  const [users, setUsers] = useState([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  async function loadUsers() {
    try {
      const response = await fetch('/api/admin/users', {
        cache: 'no-store'
      });

      if (response.status === 403) {
        setIsOwner(false);
        return;
      }

      if (!response.ok) {
        throw new Error('Unable to load accounts');
      }

      const data = await response.json();
      setUsers(data.users || []);
      setIsOwner(true);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function updateUser(id, active) {
    setMessage('');

    try {
      const response = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to update account');
      }

      await loadUsers();
      setMessage('Account updated successfully');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function deleteUser(id, username) {
    if (!window.confirm(`Delete the account "${username}" permanently?`)) {
      return;
    }

    setMessage('');

    try {
      const response = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to delete account');
      }

      await loadUsers();
      setMessage('Account deleted successfully');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function logout() {
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST'
      });

      if (!response.ok) {
        throw new Error('Unable to log out');
      }

      window.location.href = '/login';
    } catch (error) {
      setMessage(error.message);
    }
  }

  if (loading) {
    return <p>Loading account controls...</p>;
  }

  return (
    <section style={{ marginTop: 30 }}>
      <button onClick={logout}>
        Log out
      </button>

      {isOwner && (
        <div style={{ marginTop: 25 }}>
          <h2>User Management</h2>
          <p>
            Public accounts: {users.filter(u => u.role === 'user').length} / 7
          </p>

          {users.map(account => (
            <div
              key={account.id}
              style={{
                border: '1px solid #888',
                borderRadius: 8,
                padding: 12,
                marginBottom: 12
              }}
            >
              <strong>{account.username}</strong>
              <p>Role: {account.role}</p>
              <p>Status: {account.active ? 'Active' : 'Inactive'}</p>

              {account.role === 'user' && (
                <>
                  <button
                    onClick={() =>
                      updateUser(account.id, !account.active)
                    }
                  >
                    {account.active ? 'Deactivate' : 'Reactivate'}
                  </button>

                  <button
                    onClick={() =>
                      deleteUser(account.id, account.username)
                    }
                    style={{ marginLeft: 8 }}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {message && <p>{message}</p>}
    </section>
  );
}
