'use client';

import { useMemo, useRef, useState } from 'react';
import MapView, { MapMarker } from '@/components/MapView';
import RatePanel from '@/components/RatePanel';
import RideStages from '@/components/RideStages';
import { PassengerTestMode, SimDriver } from '@/components/TestMode';
import { api, km, LAHORE, mins, PLACES, pkr, Ride, STATUS_TEXT, VehicleType } from '@/lib/api';
import { useInterval, useRequireRole, useSocket } from '@/lib/hooks';

type Place = { lat: number; lng: number; address: string };
type Estimate = { quoteId: string; distanceM: number; durationS: number; geometry: [number, number][] | null; fares: Record<VehicleType, number> };
type Active = { ride: Ride | null; pendingRating: Ride | null };

const VEHICLES: { type: VehicleType; label: string; note: string }[] = [
  { type: 'CAR', label: 'Car', note: 'Comfortable, 4 seats' },
  { type: 'MINI', label: 'Mini', note: 'Small car, cheaper' },
  { type: 'BIKE', label: 'Bike', note: 'Fastest, 1 rider' },
];
const ENDED_TEXT: Record<string, string> = {
  CANCELLED: 'Your ride was cancelled.',
  NO_DRIVERS_FOUND: 'No drivers are available right now. Please try again in a few minutes.',
};

export default function PassengerPage() {
  const user = useRequireRole('PASSENGER');
  const [pickup, setPickup] = useState<Place | null>(null);
  const [dropoff, setDropoff] = useState<Place | null>(null);
  const [selecting, setSelecting] = useState<'pickup' | 'dropoff'>('pickup');
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [vehicle, setVehicle] = useState<VehicleType>('CAR');
  const [payment, setPayment] = useState<'CASH' | 'WALLET'>('CASH');
  const [womenOnly, setWomenOnly] = useState(false);
  const [adjust, setAdjust] = useState(0);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [active, setActive] = useState<Active>({ ride: null, pendingRating: null });
  const [driverLoc, setDriverLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastRideId = useRef<string | null>(null);
  const [simDrivers, setSimDrivers] = useState<SimDriver[]>([]);

  const ride = active.ride;

  async function sync() {
    try {
      const a = await api<Active>('/rides/active');
      if (lastRideId.current && !a.ride && a.pendingRating?.id !== lastRideId.current) {
        const ended = await api<Ride>(`/rides/${lastRideId.current}`).catch(() => null);
        if (ended && ENDED_TEXT[ended.status])
          setMessage(ended.status === 'CANCELLED' && ended.cancelledBy === 'DRIVER' ? 'The driver cancelled. You can request again.' : ENDED_TEXT[ended.status]);
      }
      lastRideId.current = a.ride?.id ?? null;
      setActive(a);
      if (a.ride?.driverLat != null && a.ride.driverLng != null) setDriverLoc({ lat: a.ride.driverLat, lng: a.ride.driverLng });
      if (!a.ride) setDriverLoc(null);
    } catch {
      /* transient network error; next poll retries */
    }
  }

  useInterval(sync, ride ? 3000 : 10000, !!user);
  useSocket(!!user, {
    'ride:update': () => sync(),
    'driver:location': (d: { rideId: string; lat: number; lng: number }) => setDriverLoc({ lat: d.lat, lng: d.lng }),
  });

  async function choose(kind: 'pickup' | 'dropoff', place: Place) {
    const next = { pickup: kind === 'pickup' ? place : pickup, dropoff: kind === 'dropoff' ? place : dropoff };
    kind === 'pickup' ? setPickup(place) : setDropoff(place);
    setSelecting(kind === 'pickup' ? 'dropoff' : 'pickup');
    setResults([]);
    setSearch('');
    setAdjust(0);
    setEstimate(null);
    setError('');
    if (next.pickup && next.dropoff) {
      try {
        setEstimate(
          await api<Estimate>('/rides/estimate', {
            body: { pickupLat: next.pickup.lat, pickupLng: next.pickup.lng, dropoffLat: next.dropoff.lat, dropoffLng: next.dropoff.lng },
          }),
        );
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }

  async function runSearch() {
    if (search.trim().length < 3) return;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=pk&q=${encodeURIComponent(search)}`,
      );
      const rows: { lat: string; lon: string; display_name: string }[] = await res.json();
      setResults(rows.map((r) => ({ lat: Number(r.lat), lng: Number(r.lon), address: r.display_name.split(',').slice(0, 3).join(',') })));
      if (!rows.length) setError('No places found. Try another name or tap the map.');
    } catch {
      setError('Search is unavailable right now. Tap the map or use a popular place instead.');
    }
  }

  const baseFare = estimate?.fares[vehicle] ?? 0;
  const offeredFare = Math.round(baseFare * (1 + adjust / 100));

  async function request() {
    if (!pickup || !dropoff) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/rides', {
        body: {
          pickupLat: pickup.lat, pickupLng: pickup.lng, pickupAddress: pickup.address,
          dropoffLat: dropoff.lat, dropoffLng: dropoff.lng, dropoffAddress: dropoff.address,
          vehicleType: vehicle, paymentMethod: payment, offeredFare, womenOnly, quoteId: estimate?.quoteId,
        },
      });
      await sync();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(path: string, body: unknown = {}, okText = '') {
    if (!ride) return;
    setError('');
    try {
      await api(`/rides/${ride.id}/${path}`, { body });
      if (okText) setMessage(okText);
      await sync();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function share() {
    if (!ride) return;
    const url = `${window.location.origin}/share/${ride.shareToken}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Track my Safar ride', url });
      else await navigator.clipboard.writeText(url);
      setMessage('Trip link copied. Anyone with the link can follow your ride live.');
    } catch {
      setMessage(`Share this link: ${url}`);
    }
  }

  // Straight dashed line between the two points; used when the road route isn't available, and during a ride.
  const routeLine = useMemo<[[number, number], [number, number]] | null>(() => {
    if (ride) return [[ride.pickupLat, ride.pickupLng], [ride.dropoffLat, ride.dropoffLng]];
    return pickup && dropoff ? [[pickup.lat, pickup.lng], [dropoff.lat, dropoff.lng]] : null;
  }, [ride, pickup, dropoff]);

  const markers = useMemo<MapMarker[]>(() => {
    const p = ride ? { lat: ride.pickupLat, lng: ride.pickupLng, address: ride.pickupAddress } : pickup;
    const d = ride ? { lat: ride.dropoffLat, lng: ride.dropoffLng, address: ride.dropoffAddress } : dropoff;
    const list: MapMarker[] = [];
    if (p) list.push({ id: 'p', kind: 'pickup', lat: p.lat, lng: p.lng, label: `Pickup: ${p.address}` });
    if (d) list.push({ id: 'd', kind: 'dropoff', lat: d.lat, lng: d.lng, label: `Drop-off: ${d.address}` });
    if (ride && driverLoc) list.push({ id: 'car', kind: 'car', ...driverLoc, label: ride.driver?.name });
    if (!ride)
      for (const s of simDrivers)
        if (s.lat != null && s.lng != null) list.push({ id: s.id, kind: 'car', lat: s.lat, lng: s.lng, label: s.name });
    return list;
  }, [ride, pickup, dropoff, driverLoc, simDrivers]);

  if (!user) return null;

  return (
    <div className="ride-layout">
      <MapView
        center={LAHORE}
        markers={markers}
        route={ride ? null : estimate?.geometry}
        fallbackLine={routeLine}
        fitKey={`${ride?.id ?? ''}${ride?.status ?? ''}${pickup?.lat}${dropoff?.lat}${estimate?.distanceM ?? ''}`}
        onClick={
          ride
            ? undefined
            : (lat, lng) => choose(selecting, { lat, lng, address: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})` })
        }
      />

      <div>
        {message && <div className="notice" data-testid="message">{message}</div>}
        {error && <p className="error" role="alert" data-testid="error">{error}</p>}

        {active.pendingRating && !ride && (
          <RatePanel ride={active.pendingRating} asPassenger onDone={() => { setMessage('Thanks for rating your trip!'); sync(); }} />
        )}

        {ride ? (
          <div className="card" data-testid="active-ride">
            <div className="status-big" data-testid="ride-status">
              {ride.status === 'REQUESTED' && <span className="pulse" />}
              {STATUS_TEXT[ride.status]}
            </div>
            <RideStages status={ride.status} />
            <div className="points">
              <div className="point"><span className="dot pickup" /><span>{ride.pickupAddress}</span></div>
              <div className="point"><span className="dot dropoff" /><span>{ride.dropoffAddress}</span></div>
            </div>
            {ride.driver && ride.vehicle && (
              <div className="driver-card" data-testid="driver-card">
                <div className="avatar">{ride.driver.name[0]}</div>
                <div>
                  <strong data-testid="driver-name">{ride.driver.name}</strong> <span className="rating">★ {ride.driver.ratingAvg.toFixed(1)}</span>
                  <div className="muted">
                    {ride.vehicle.color} {ride.vehicle.make} {ride.vehicle.model} <span className="plate">{ride.vehicle.plate}</span>
                  </div>
                </div>
              </div>
            )}
            <div className="spread" style={{ margin: '10px 0' }}>
              <span className="muted">{km(ride.distanceM)}, paying by {ride.paymentMethod === 'CASH' ? 'cash' : 'wallet'}</span>
              <strong data-testid="ride-fare">{pkr(ride.offeredFare)}</strong>
            </div>
            {ride.womenOnly && <p><span className="badge pink">Women rider</span></p>}
            <div className="row">
              {ride.status !== 'REQUESTED' && (
                <button className="btn secondary" onClick={share} data-testid="share-trip">Share trip</button>
              )}
              {ride.status !== 'REQUESTED' && (
                <button
                  className="btn danger"
                  data-testid="sos"
                  onClick={() => {
                    if (confirm('Send an SOS alert to Safar safety team?'))
                      act('sos', driverLoc ?? {}, 'SOS sent. Our safety team has been alerted. In an emergency, also call 15.');
                  }}
                >
                  SOS
                </button>
              )}
              {ride.status !== 'IN_PROGRESS' && (
                <button className="btn ghost-danger" data-testid="cancel-ride" onClick={() => act('cancel', { reason: 'Cancelled by passenger' })}>
                  Cancel ride
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="card" data-testid="booking">
            <h2>Where to, {user.name.split(' ')[0]}?</h2>
            <div className="seg" style={{ margin: '10px 0' }}>
              <button className={selecting === 'pickup' ? 'on' : ''} onClick={() => setSelecting('pickup')}>Set pickup</button>
              <button className={selecting === 'dropoff' ? 'on' : ''} onClick={() => setSelecting('dropoff')}>Set drop-off</button>
            </div>
            <div className="points">
              <div className="point"><span className="dot pickup" /><span data-testid="pickup-text">{pickup?.address ?? 'Tap the map or pick a place below'}</span></div>
              <div className="point"><span className="dot dropoff" /><span data-testid="dropoff-text">{dropoff?.address ?? 'Where are you going?'}</span></div>
            </div>
            <form
              className="row"
              style={{ marginTop: 10 }}
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
            >
              <input
                style={{ flex: 3 }}
                placeholder={`Search ${selecting === 'pickup' ? 'pickup' : 'drop-off'} address`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search address"
              />
              <button className="btn secondary">Search</button>
            </form>
            {results.length > 0 && (
              <div className="list" style={{ marginTop: 8 }}>
                {results.map((r) => (
                  <button key={`${r.lat}${r.lng}`} className="option" onClick={() => choose(selecting, r)}>{r.address}</button>
                ))}
              </div>
            )}
            <div className="row" style={{ marginTop: 6 }}>
              <div style={{ flex: 1 }}>
                <label htmlFor="pickup-preset">Popular pickup</label>
                <select
                  id="pickup-preset"
                  data-testid="pickup-preset"
                  value=""
                  onChange={(e) => {
                    const p = PLACES[Number(e.target.value)];
                    if (p) choose('pickup', { lat: p.lat, lng: p.lng, address: p.name });
                  }}
                >
                  <option value="">Choose…</option>
                  {PLACES.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label htmlFor="dropoff-preset">Popular drop-off</label>
                <select
                  id="dropoff-preset"
                  data-testid="dropoff-preset"
                  value=""
                  onChange={(e) => {
                    const p = PLACES[Number(e.target.value)];
                    if (p) choose('dropoff', { lat: p.lat, lng: p.lng, address: p.name });
                  }}
                >
                  <option value="">Choose…</option>
                  {PLACES.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
                </select>
              </div>
            </div>

            {estimate && (
              <div data-testid="estimate">
                <p className="muted" style={{ marginTop: 12 }}>{km(estimate.distanceM)}, about {mins(estimate.durationS)}</p>
                <div className="options">
                  {VEHICLES.map((v) => (
                    <button
                      key={v.type}
                      className={vehicle === v.type ? 'option on' : 'option'}
                      onClick={() => { setVehicle(v.type); setAdjust(0); }}
                      data-testid={`vehicle-${v.type}`}
                    >
                      <span><strong>{v.label}</strong><br /><span className="muted">{v.note}</span></span>
                      <strong>{pkr(estimate.fares[v.type])}</strong>
                    </button>
                  ))}
                </div>
                <h3 className="sub">Your offer</h3>
                <div className="fare-adjust">
                  <button className="round" aria-label="Lower fare" data-testid="fare-down" disabled={adjust <= -20} onClick={() => setAdjust(adjust - 5)}>−</button>
                  <div style={{ textAlign: 'center' }}>
                    <div className="value" data-testid="offered-fare">{pkr(offeredFare)}</div>
                    <div className="muted">{adjust === 0 ? 'Recommended fare' : `${adjust > 0 ? '+' : ''}${adjust}%, higher offers find drivers faster`}</div>
                  </div>
                  <button className="round" aria-label="Raise fare" data-testid="fare-up" disabled={adjust >= 20} onClick={() => setAdjust(adjust + 5)}>+</button>
                </div>
                <div className="seg" style={{ margin: '10px 0' }}>
                  <button className={payment === 'CASH' ? 'on' : ''} onClick={() => setPayment('CASH')} data-testid="pay-cash">Cash</button>
                  <button className={payment === 'WALLET' ? 'on' : ''} onClick={() => setPayment('WALLET')} data-testid="pay-wallet">Wallet</button>
                </div>
                <label className="check">
                  <input type="checkbox" checked={womenOnly} onChange={(e) => setWomenOnly(e.target.checked)} data-testid="women-only" />
                  Women rider: match me with female drivers only
                </label>
                <button className="btn block" onClick={request} disabled={busy} data-testid="request-ride">
                  {busy ? 'Requesting…' : `Request ${VEHICLES.find((v) => v.type === vehicle)?.label} for ${pkr(offeredFare)}`}
                </button>
              </div>
            )}
          </div>
        )}
        <PassengerTestMode near={pickup ?? (ride ? { lat: ride.pickupLat, lng: ride.pickupLng } : LAHORE)} onDrivers={setSimDrivers} />
      </div>
    </div>
  );
}
