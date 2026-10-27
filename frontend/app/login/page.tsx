'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import AuthAside from '@/components/AuthAside';
import { api, homeFor, saveSession, SessionUser } from '@/lib/api';

const DEMO = [
  ['Ayesha', 'passenger', 'passenger@demo.com'],
  ['Ali', 'driver', 'driver@demo.com'],
  ['Sara', 'driver', 'driver2@demo.com'],
  ['Admin', 'dashboard', 'admin@demo.com'],
];

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api<{ token: string; user: SessionUser }>('/auth/login', { body: { email, password } });
      saveSession(res.token, res.user);
      router.push(homeFor(res.user.role));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <AuthAside title="Welcome back" text="Log in to book a ride, start driving, or check your trips." />
      <div className="auth">
      <form className="card" onSubmit={submit}>
        <h1>Log in</h1>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="error" role="alert" data-testid="login-error" style={{ marginTop: 10 }}>{error}</p>}
        <button className="btn block" style={{ marginTop: 14 }} disabled={busy} data-testid="login-submit">
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        <p className="muted" style={{ marginTop: 12 }}>
          New here? <Link href="/signup">Create an account</Link>
        </p>
      </form>
      <div className="demo">
        <p className="muted">Trying the demo? Pick an account to fill in the form.</p>
        <div className="demo-list">
          {DEMO.map(([name, role, demoEmail]) => (
            <button
              key={demoEmail}
              type="button"
              className="demo-pick"
              onClick={() => {
                setEmail(demoEmail);
                setPassword('Demo@1234');
              }}
            >
              <strong>{name}</strong> <span>{role}</span>
            </button>
          ))}
        </div>
      </div>
      </div>
    </div>
  );
}
