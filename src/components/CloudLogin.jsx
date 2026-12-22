import { useState } from 'react';
import { Brand } from './VaultUI';
import DeviceSettings from './DeviceSettings';

export default function CloudLogin({ account, onReady }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function login(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    form.reset();
    setBusy(true);
    try {
      const res = await fetch('/api/auth/owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        onReady();
        return;
      }
      setMessage(
        res.status === 429
          ? 'Too many attempts. Try again in a minute.'
          : res.status === 503
            ? 'Cloud service unavailable.'
            : 'Owner credentials not accepted.',
      );
    } catch {
      setMessage('Cannot reach the vault. Check your connection.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="gateway">
      <Brand />
      <section className="login panel tools stack">
        <small>Cloud vault · Step 1 of 2</small>
        <h1>Verify owner</h1>
        <p>Sign in here, then confirm on the paired ESP32 within three minutes.</p>
        <form onSubmit={login} className="stack">
          {account && (
            <label>
              Email
              <input type="email" name="email" autoComplete="username" required />
            </label>
          )}
          <label>
            {account ? 'Account password' : 'Cloud access key'}
            <input
              required
              type="password"
              name="password"
              autoComplete="current-password"
              maxLength={512}
            />
          </label>
          <button className="btn primary" disabled={busy}>
            {busy ? 'Checking…' : 'Continue to keypad'}
          </button>
        </form>
        <small>Do not enter your keypad PIN or encryption password here.</small>
        {message && <p role="alert">{message}</p>}
        <DeviceSettings />
      </section>
    </main>
  );
}
