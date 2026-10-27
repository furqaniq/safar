'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useInterval } from '@/lib/hooks';

export type SimDriver = { id: string; name: string; vehicleType: string; lat: number | null; lng: number | null };
type Status = { available: boolean; driversOn: boolean; drivers: SimDriver[] };
type Pt = { lat: number; lng: number };

/** Passenger view: switch simulated drivers on near the pickup; they accept and drive your ride. */
export function PassengerTestMode({ near, onDrivers }: { near: Pt; onDrivers: (d: SimDriver[]) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');

  const load = () =>
    api<Status>('/sim/status')
      .then((s) => {
        setStatus(s);
        onDrivers(s.drivers);
      })
      .catch(() => undefined);
  useInterval(load, status?.driversOn ? 3000 : 15000);

  async function toggle() {
    setError('');
    try {
      const s = await api<Status>('/sim/drivers', { body: { enabled: !status?.driversOn, ...near } });
      setStatus(s);
      onDrivers(s.drivers);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!status?.available) return null;
  return (
    <div className="card test-mode" data-testid="test-mode">
      <h3 className="sub">Test mode</h3>
      <p className="muted">
        {status.driversOn
          ? `${status.drivers.length} test drivers are near your pickup. Book a ride and one of them will accept it, drive to you, take you to the drop-off and rate you.`
          : 'Add simulated drivers near your pickup to try the whole ride on your own.'}
      </p>
      {error && <p className="error">{error}</p>}
      <button className="btn secondary block" onClick={toggle} data-testid="sim-drivers-toggle">
        {status.driversOn ? 'Remove test drivers' : 'Add test drivers near me'}
      </button>
    </div>
  );
}

/** Driver view: a simulated passenger requests a ride about 1 km away, offered to you first. */
export function DriverTestMode({ at, online, busy }: { at: Pt; online: boolean; busy: boolean }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function request() {
    setError('');
    setMessage('');
    try {
      await api('/sim/ride', { body: at });
      setMessage('Test passenger Sana is requesting a ride near you. Watch for the request above.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="card test-mode" data-testid="test-mode">
      <h3 className="sub">Test mode</h3>
      <p className="muted">
        {online
          ? 'Get a ride request from a simulated passenger about 1 km away. Accept it and drive it like a real trip.'
          : 'Go online, then you can request a ride from a simulated passenger.'}
      </p>
      {message && <div className="notice">{message}</div>}
      {error && <p className="error">{error}</p>}
      <button className="btn secondary block" onClick={request} disabled={!online || busy} data-testid="sim-request-ride">
        Send me a test ride request
      </button>
    </div>
  );
}
