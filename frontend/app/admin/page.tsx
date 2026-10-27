'use client';

import { useMemo, useState } from 'react';
import MapView, { MapMarker } from '@/components/MapView';
import { api, LAHORE, pkr, Ride, SessionUser, STATUS_TEXT } from '@/lib/api';
import { useInterval, useRequireRole, useSocket } from '@/lib/hooks';

type Tab = 'overview' | 'drivers' | 'live' | 'trips' | 'users' | 'pricing' | 'sos';
type Stats = Record<'passengers' | 'drivers' | 'pendingDrivers' | 'onlineDrivers' | 'activeRides' | 'completedToday' | 'totalRides' | 'gmv' | 'revenue' | 'openSos', number>;
type DriverRow = { userId: string; status: string; isOnline: boolean; vehicleType: string; vehicleMake: string; vehicleModel: string; plate: string; licenseNo: string; cnicNo: string; user: SessionUser };
type Live = {
  drivers: { id: string; name: string; lat: number | null; lng: number | null; plate: string; busy: boolean }[];
  rides: { id: string; status: string; passenger: string; driver: string | null; pickupLat: number; pickupLng: number; pickupAddress: string; dropoffAddress: string }[];
};
type Pricing = { vehicleType: string; baseFare: number; perKm: number; perMin: number; minFare: number; commissionPct: number };
type Sos = { id: string; status: string; createdAt: string; lat: number; lng: number; userId: string; ride: Ride };

const TABS: [Tab, string][] = [
  ['overview', 'Overview'], ['drivers', 'Drivers'], ['live', 'Live map'], ['trips', 'Trips'], ['users', 'Users'], ['pricing', 'Pricing'], ['sos', 'SOS'],
];

export default function AdminPage() {
  const user = useRequireRole('ADMIN');
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<Stats | null>(null);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [rides, setRides] = useState<Ride[]>([]);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [pricing, setPricing] = useState<Pricing[]>([]);
  const [sos, setSos] = useState<Sos[]>([]);
  const [alert, setAlert] = useState('');
  const [error, setError] = useState('');

  async function load(t: Tab = tab) {
    try {
      setStats(await api<Stats>('/admin/stats'));
      if (t === 'drivers') setDrivers(await api('/admin/drivers'));
      if (t === 'live') setLive(await api('/admin/live'));
      if (t === 'trips') setRides(await api('/admin/rides'));
      if (t === 'users') setUsers(await api('/admin/users'));
      if (t === 'sos') setSos(await api('/admin/sos'));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useInterval(() => load(), tab === 'live' ? 4000 : 10000, !!user);
  useSocket(!!user, {
    'sos:new': (d: { by: string }) => {
      setAlert(`🚨 New SOS alert from ${d.by}`);
      load();
    },
    'ride:update': () => (tab === 'trips' || tab === 'live') && load(),
  });

  function open(t: Tab) {
    setTab(t);
    setError('');
    if (t === 'pricing') api<Pricing[]>('/admin/pricing').then(setPricing);
    load(t);
  }

  async function runTestRide() {
    setError('');
    try {
      await api('/sim/full', { body: LAHORE });
      setAlert('Test ride started near Liberty Market. Both the passenger and the driver are simulated. Open Live map to watch it.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function stopTestDrivers() {
    await api('/sim/drivers', { body: { enabled: false, ...LAHORE } }).catch(() => undefined);
    setAlert('Test drivers are offline.');
    load();
  }

  async function setDriverStatus(id: string, status: string) {
    await api(`/admin/drivers/${id}/status`, { body: { status } });
    load('drivers');
  }

  async function savePricing(p: Pricing) {
    setError('');
    try {
      const { vehicleType, ...body } = p;
      await api(`/admin/pricing/${vehicleType}`, { method: 'PUT', body });
      setAlert(`${vehicleType} pricing saved.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const liveMarkers = useMemo<MapMarker[]>(() => {
    if (!live) return [];
    return [
      ...live.drivers.filter((d) => d.lat != null).map((d) => ({
        id: d.id, kind: 'car' as const, lat: d.lat!, lng: d.lng!, label: `${d.name}, ${d.plate}${d.busy ? ' (on trip)' : ''}`,
      })),
      ...live.rides.filter((r) => r.status === 'REQUESTED').map((r) => ({
        id: r.id, kind: 'pickup' as const, lat: r.pickupLat, lng: r.pickupLng, label: `${r.passenger} waiting`,
      })),
    ];
  }, [live]);

  if (!user) return null;

  return (
    <div>
      <h1>Admin dashboard</h1>
      <div className="tabs" role="tablist">
        {TABS.map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => open(t)} data-testid={`tab-${t}`}>
            {label}
            {t === 'sos' && stats?.openSos ? ` (${stats.openSos})` : ''}
            {t === 'drivers' && stats?.pendingDrivers ? ` (${stats.pendingDrivers})` : ''}
          </button>
        ))}
      </div>
      {alert && <div className="notice" onClick={() => setAlert('')}>{alert}</div>}
      {error && <p className="error">{error}</p>}

      {tab === 'overview' && stats && (
        <div className="stat-grid" data-testid="stats">
          {([
            ['Passengers', stats.passengers], ['Drivers', stats.drivers], ['Pending approval', stats.pendingDrivers], ['Online now', stats.onlineDrivers],
            ['Active rides', stats.activeRides], ['Completed today', stats.completedToday], ['Total rides', stats.totalRides], ['Open SOS', stats.openSos],
            ['Gross bookings', pkr(stats.gmv)], ['Commission revenue', pkr(stats.revenue)],
          ] as [string, string | number][]).map(([l, v]) => (
            <div className="stat" key={l}><div className="num">{v}</div><div className="lbl">{l}</div></div>
          ))}
        </div>
      )}
      {tab === 'overview' && (
        <div className="card test-mode admin-test" data-testid="test-mode">
          <h3 className="sub">Test mode</h3>
          <p className="muted">Run a complete ride where both the passenger and the driver are simulated, then watch it on the live map.</p>
          <div className="row">
            <button className="btn secondary" onClick={runTestRide} data-testid="sim-full-ride">Run a test ride</button>
            <button className="btn secondary" onClick={stopTestDrivers}>Take test drivers offline</button>
          </div>
        </div>
      )}

      {tab === 'drivers' && (
        <div className="table-wrap">
          <table data-testid="drivers-table">
            <thead><tr><th>Name</th><th>Email</th><th>Vehicle</th><th>License / CNIC</th><th>Status</th><th>Online</th><th>Actions</th></tr></thead>
            <tbody>
              {drivers.map((d) => (
                <tr key={d.userId} data-testid={`driver-row-${d.user.email}`}>
                  <td>{d.user.name}</td>
                  <td>{d.user.email}</td>
                  <td>{d.vehicleMake} {d.vehicleModel} ({d.vehicleType.toLowerCase()}) <span className="plate">{d.plate}</span></td>
                  <td>{d.licenseNo} / {d.cnicNo}</td>
                  <td><span className={`badge ${d.status === 'APPROVED' ? 'ok' : d.status === 'PENDING' ? 'warn' : 'bad'}`}>{d.status}</span></td>
                  <td>{d.isOnline ? 'Yes' : 'No'}</td>
                  <td className="row">
                    {d.status !== 'APPROVED' && <button className="btn small" onClick={() => setDriverStatus(d.userId, 'APPROVED')}>Approve</button>}
                    {d.status !== 'SUSPENDED' && <button className="btn small ghost-danger" onClick={() => setDriverStatus(d.userId, 'SUSPENDED')}>Suspend</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'live' && (
        <div className="ride-layout">
          <MapView center={LAHORE} markers={liveMarkers} fitKey={String(liveMarkers.length)} />
          <div className="card">
            <h2>{live?.drivers.length ?? 0} drivers online, {live?.rides.length ?? 0} active rides</h2>
            <div className="list">
              {live?.rides.map((r) => (
                <div key={r.id} className="trip">
                  <strong>{STATUS_TEXT[r.status as Ride['status']]}</strong>
                  <span className="muted">{r.passenger}{r.driver ? ` with ${r.driver}` : ''}</span>
                  <span className="muted">{r.pickupAddress} → {r.dropoffAddress}</span>
                </div>
              ))}
              {live?.rides.length === 0 && <p className="muted">No active rides.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'trips' && (
        <div className="table-wrap">
          <table data-testid="trips-table">
            <thead><tr><th>Requested</th><th>Passenger</th><th>Driver</th><th>From → To</th><th>Type</th><th>Fare</th><th>Commission</th><th>Status</th></tr></thead>
            <tbody>
              {rides.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.requestedAt).toLocaleString()}</td>
                  <td>{r.passenger?.name}</td>
                  <td>{r.driver?.name ?? '—'}</td>
                  <td>{r.pickupAddress} → {r.dropoffAddress}</td>
                  <td>{r.vehicleType.toLowerCase()}, {r.paymentMethod.toLowerCase()}</td>
                  <td>{pkr(r.status === 'COMPLETED' ? r.finalFare : r.offeredFare)}</td>
                  <td>{r.commission ? pkr(r.commission) : '—'}</td>
                  <td>{STATUS_TEXT[r.status].replace('…', '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Rating</th><th>Wallet</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>★ {u.ratingAvg.toFixed(1)}</td><td>{pkr(u.walletBalance)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'pricing' && (
        <div className="table-wrap">
          <table data-testid="pricing-table">
            <thead><tr><th>Vehicle</th><th>Base fare</th><th>Per km</th><th>Per min</th><th>Minimum</th><th>Commission %</th><th /></tr></thead>
            <tbody>
              {pricing.map((p, i) => (
                <tr key={p.vehicleType}>
                  <td><strong>{p.vehicleType}</strong></td>
                  {(['baseFare', 'perKm', 'perMin', 'minFare', 'commissionPct'] as const).map((k) => (
                    <td key={k}>
                      <input
                        type="number"
                        min={0}
                        aria-label={`${p.vehicleType} ${k}`}
                        data-testid={`pricing-${p.vehicleType}-${k}`}
                        value={p[k]}
                        onChange={(e) => setPricing(pricing.map((x, j) => (j === i ? { ...x, [k]: Number(e.target.value) } : x)))}
                      />
                    </td>
                  ))}
                  <td><button className="btn small" onClick={() => savePricing(p)} data-testid={`save-pricing-${p.vehicleType}`}>Save</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'sos' && (
        <div className="list" data-testid="sos-list">
          {sos.length === 0 && <div className="card"><p className="muted">No SOS alerts.</p></div>}
          {sos.map((s) => (
            <div key={s.id} className="card trip">
              <div className="spread">
                <strong>{new Date(s.createdAt).toLocaleString()}</strong>
                <span className={`badge ${s.status === 'OPEN' ? 'bad' : 'ok'}`}>{s.status}</span>
              </div>
              <span>
                Raised by {s.userId === s.ride.passengerId ? `passenger ${s.ride.passenger.name}` : `driver ${s.ride.driver?.name}`} ·
                ride {STATUS_TEXT[s.ride.status].replace('…', '').toLowerCase()}
              </span>
              <span className="muted">{s.ride.pickupAddress} → {s.ride.dropoffAddress}</span>
              <span className="muted">
                Location: <a href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=17/${s.lat}/${s.lng}`} target="_blank" rel="noreferrer">{s.lat?.toFixed(5)}, {s.lng?.toFixed(5)}</a>
              </span>
              {s.status === 'OPEN' && (
                <div><button className="btn small" onClick={() => api(`/admin/sos/${s.id}/resolve`, { body: {} }).then(() => load('sos'))}>Mark resolved</button></div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
