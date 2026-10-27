'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import AuthAside from '@/components/AuthAside';
import { api, homeFor, Role, saveSession, SessionUser } from '@/lib/api';

export default function Signup() {
  const router = useRouter();
  const [role, setRole] = useState<Role>('PASSENGER');
  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '', gender: 'male',
    vehicleType: 'CAR', vehicleMake: '', vehicleModel: '', vehicleColor: '', plate: '', licenseNo: '', cnicNo: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const base = { name: form.name, email: form.email, phone: form.phone || undefined, password: form.password, gender: form.gender, role };
    const body = role === 'DRIVER'
      ? { ...base, vehicleType: form.vehicleType, vehicleMake: form.vehicleMake, vehicleModel: form.vehicleModel, vehicleColor: form.vehicleColor, plate: form.plate, licenseNo: form.licenseNo, cnicNo: form.cnicNo }
      : base;
    try {
      const res = await api<{ token: string; user: SessionUser }>('/auth/register', { body });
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
      {role === 'DRIVER' ? (
        <AuthAside title="Drive with Safar" text="Keep 90% of every fare and see where each passenger is going before you accept." />
      ) : (
        <AuthAside title="Ride with Safar" text="See your fare before you book, and adjust it if you want." />
      )}
      <div className="auth">
      <form className="card" onSubmit={submit}>
        <h1>Create account</h1>
        <div className="seg" style={{ margin: '10px 0' }}>
          <button type="button" className={role === 'PASSENGER' ? 'on' : ''} onClick={() => setRole('PASSENGER')}>I want to ride</button>
          <button type="button" className={role === 'DRIVER' ? 'on' : ''} onClick={() => setRole('DRIVER')}>I want to drive</button>
        </div>
        <label htmlFor="name">Full name</label>
        <input id="name" value={form.name} onChange={set('name')} required minLength={2} />
        <label htmlFor="email">Email</label>
        <input id="email" type="email" value={form.email} onChange={set('email')} required />
        <label htmlFor="phone">Phone</label>
        <input id="phone" type="tel" placeholder="03xx xxxxxxx" value={form.phone} onChange={set('phone')} />
        <label htmlFor="gender">Gender</label>
        <select id="gender" value={form.gender} onChange={set('gender')}>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
        <label htmlFor="password">Password (min 6 characters)</label>
        <input id="password" type="password" value={form.password} onChange={set('password')} required minLength={6} />
        {role === 'DRIVER' && (
          <>
            <label htmlFor="vehicleType">Vehicle type</label>
            <select id="vehicleType" value={form.vehicleType} onChange={set('vehicleType')}>
              <option value="CAR">Car</option>
              <option value="MINI">Mini</option>
              <option value="BIKE">Bike</option>
            </select>
            <div className="row">
              <div style={{ flex: 1 }}><label htmlFor="make">Make</label><input id="make" value={form.vehicleMake} onChange={set('vehicleMake')} required /></div>
              <div style={{ flex: 1 }}><label htmlFor="model">Model</label><input id="model" value={form.vehicleModel} onChange={set('vehicleModel')} required /></div>
            </div>
            <div className="row">
              <div style={{ flex: 1 }}><label htmlFor="color">Color</label><input id="color" value={form.vehicleColor} onChange={set('vehicleColor')} /></div>
              <div style={{ flex: 1 }}><label htmlFor="plate">Plate number</label><input id="plate" value={form.plate} onChange={set('plate')} required /></div>
            </div>
            <label htmlFor="license">Driving license no.</label>
            <input id="license" value={form.licenseNo} onChange={set('licenseNo')} required />
            <label htmlFor="cnic">CNIC</label>
            <input id="cnic" placeholder="35202-1234567-1" value={form.cnicNo} onChange={set('cnicNo')} required />
            <p className="muted" style={{ marginTop: 8 }}>An admin will review your details before you can go online.</p>
          </>
        )}
        {error && <p className="error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
        <button className="btn block" style={{ marginTop: 14 }} disabled={busy} data-testid="signup-submit">
          {busy ? 'Creating…' : 'Create account'}
        </button>
        <p className="muted" style={{ marginTop: 12 }}>
          Already have an account? <Link href="/login">Log in</Link>
        </p>
      </form>
      </div>
    </div>
  );
}
