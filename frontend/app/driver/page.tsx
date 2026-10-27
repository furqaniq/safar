'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import MapView, { MapMarker } from '@/components/MapView';
import RatePanel from '@/components/RatePanel';
import RideStages from '@/components/RideStages';
import { DriverTestMode } from '@/components/TestMode';
import { api, km, LAHORE, mins, pkr, Ride, STATUS_TEXT } from '@/lib/api';
import { useInterval, useRequireRole, useSocket } from '@/lib/hooks';

type Me = { driver: { status: string; isOnline: boolean; lat: number | null; lng: number | null; vehicleType: string; plate: string } };
type Active = { ride: Ride | null; offer: Ride | null; pendingRating: Ride | null };
type Earnings = { today: { trips: number; net: number; commission: number }; week: { trips: number; net: number }; walletBalance: number };
type Loc = { lat: number; lng: number };

const STEP_M = 120; // simulated driving distance per tick

/** Move `from` toward `to` by up to STEP_M metres. */
function stepToward(from: Loc, to: Loc): Loc {
  const dLat = (to.lat - from.lat) * 111320;
  const dLng = (to.lng - from.lng) * 111320 * Math.cos((from.lat * Math.PI) / 180);
  const dist = Math.hypot(dLat, dLng);
  if (dist <= STEP_M) return to;
  const f = STEP_M / dist;
  return { lat: from.lat + (to.lat - from.lat) * f, lng: from.lng + (to.lng - from.lng) * f };
}

export default function DriverPage() {
  const user = useRequireRole('DRIVER');
  const [me, setMe] = useState<Me | null>(null);
  const [online, setOnline] = useState(false);
  const [loc, setLoc] = useState<Loc>(LAHORE);
  const [useGps, setUseGps] = useState(false);
  const [active, setActive] = useState<Active>({ ride: null, offer: null, pendingRating: null });
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const locRef = useRef(loc);
  locRef.current = loc;

  const { ride, offer } = active;
  const pending = me?.driver.status !== 'APPROVED';

  useEffect(() => {
    if (!user) return;
    api<Me>('/auth/me').then((m) => {
      setMe(m);
      setOnline(m.driver.isOnline);
      if (m.driver.lat != null && m.driver.lng != null) setLoc({ lat: m.driver.lat, lng: m.driver.lng });
    });
  }, [user]);

  async function sync() {
    try {
      const [a, e] = await Promise.all([api<Active>('/rides/active'), api<Earnings>('/drivers/earnings')]);
      setActive(a);
      setEarnings(e);
    } catch {
      /* retry on next poll */
    }
  }

  useInterval(sync, 3000, !!user);
  useInterval(() => setNow(Date.now()), 1000, !!offer);
  useSocket(!!user, {
    'ride:offer': () => sync(),
    'ride:offer-expired': () => sync(),
    'ride:update': (r: Ride) => {
      if (r.status === 'CANCELLED' && r.cancelledBy === 'PASSENGER') setMessage('The passenger cancelled the ride.');
      sync();
    },
  });

  // Real GPS when enabled; otherwise the position is simulated (drives toward the next stop).
  useEffect(() => {
    if (!useGps || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {
        setError('Could not read your GPS location. Using simulated location.');
        setUseGps(false);
      },
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [useGps]);

  const target = ride
    ? ride.status === 'ACCEPTED'
      ? { lat: ride.pickupLat, lng: ride.pickupLng }
      : ride.status === 'IN_PROGRESS'
        ? { lat: ride.dropoffLat, lng: ride.dropoffLng }
        : null
    : null;

  useInterval(
    () => {
      let next = locRef.current;
      if (!useGps && target) {
        next = stepToward(locRef.current, target);
        setLoc(next);
      }
      api('/drivers/location', { body: next }).catch(() => {});
    },
    ride ? 2000 : 10000,
    online,
  );

  async function toggleOnline() {
    setError('');
    try {
      await api('/drivers/online', { body: { online: !online, ...loc } });
      setOnline(!online);
      sync();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function act(id: string, path: string, body: unknown = {}) {
    setError('');
    setMessage('');
    try {
      await api(`/rides/${id}/${path}`, { body });
      await sync();
    } catch (e) {
      setError((e as Error).message);
      sync();
    }
  }

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [{ id: 'me', kind: 'me', ...loc, label: 'You' }];
    const r = ride ?? offer;
    if (r) {
      list.push({ id: 'p', kind: 'pickup', lat: r.pickupLat, lng: r.pickupLng, label: `Pickup: ${r.pickupAddress}` });
      list.push({ id: 'd', kind: 'dropoff', lat: r.dropoffLat, lng: r.dropoffLng, label: `Drop-off: ${r.dropoffAddress}` });
    }
    return list;
  }, [loc, ride, offer]);

  if (!user || !me) return null;

  const offerLeft = offer?.offerExpiresAt ? Math.max(0, Math.round((new Date(offer.offerExpiresAt).getTime() - now) / 1000)) : 0;
  const navUrl = (lat: number, lng: number) => `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${loc.lat},${loc.lng};${lat},${lng}`;

  return (
    <div className="ride-layout">
      <MapView
        center={loc}
        markers={markers}
        fallbackLine={(ride ?? offer) ? [[(ride ?? offer)!.pickupLat, (ride ?? offer)!.pickupLng], [(ride ?? offer)!.dropoffLat, (ride ?? offer)!.dropoffLng]] : null}
        fitKey={`${ride?.id ?? ''}${ride?.status ?? ''}${offer?.id ?? ''}`}
        onClick={!online && !useGps ? (lat, lng) => setLoc({ lat, lng }) : undefined}
      />

      <div>
        {pending && (
          <div className="warn" data-testid="pending-approval">
            {me.driver.status === 'PENDING'
              ? 'Your account is waiting for admin approval. You can go online once approved.'
              : 'Your account is suspended. Please contact support.'}
          </div>
        )}
        {message && <div className="notice" data-testid="message">{message}</div>}
        {error && <p className="error" role="alert" data-testid="error">{error}</p>}

        <div className={online ? 'card duty on' : 'card duty'}>
          <div className="toggle">
            <div>
              <div className="status-big" data-testid="online-status">{online ? 'Online' : 'Offline'}</div>
              <p className="muted">{online ? (ride ? 'On a ride' : 'Waiting for ride requests') : 'Go online to receive rides'}</p>
            </div>
            <button className={online ? 'btn secondary' : 'btn'} onClick={toggleOnline} disabled={pending || !!ride} data-testid="online-toggle">
              {online ? 'Go offline' : 'Go online'}
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={useGps} onChange={(e) => setUseGps(e.target.checked)} />
            Use my phone&apos;s GPS (otherwise location is simulated{!online ? '; tap the map to move' : ''})
          </label>
        </div>

        {offer && !ride && (
          <div className="card offer" data-testid="ride-offer">
            <div className="spread"><h3 className="sub">New ride request</h3><span className="secs">{offerLeft}s left</span></div>
            <div className="countdown"><div style={{ width: `${(offerLeft / 15) * 100}%` }} /></div>
            <div className="spread">
              <h2 data-testid="offer-fare">{pkr(offer.offeredFare)}</h2>
              <span className="badge">{offer.paymentMethod === 'CASH' ? 'Cash' : 'Wallet'}</span>
            </div>
            {offer.offeredFare !== offer.estFare && (
              <p className="muted">Passenger offer ({offer.offeredFare > offer.estFare ? 'above' : 'below'} the {pkr(offer.estFare)} estimate)</p>
            )}
            <div className="points" style={{ margin: '8px 0' }}>
              <div className="point"><span className="dot pickup" /><span>{offer.pickupAddress}</span></div>
              <div className="point"><span className="dot dropoff" /><span data-testid="offer-destination">{offer.dropoffAddress}</span></div>
            </div>
            <p className="muted">
              {km(offer.distanceM)} trip, about {mins(offer.durationS)}. Passenger: {offer.passenger.name} <span className="rating">★ {offer.passenger.ratingAvg.toFixed(1)}</span>
            </p>
            <p className="muted">You keep {pkr(offer.offeredFare * 0.9)} after 10% commission.</p>
            {offer.womenOnly && <p><span className="badge pink">Women rider</span></p>}
            <div className="row">
              <button className="btn secondary" onClick={() => act(offer.id, 'reject')} data-testid="reject-offer">Decline</button>
              <button className="btn" onClick={() => act(offer.id, 'accept')} data-testid="accept-offer">Accept</button>
            </div>
          </div>
        )}

        {ride && (
          <div className="card" data-testid="active-ride">
            <div className="status-big" data-testid="ride-status">
              {ride.status === 'ACCEPTED' ? 'Head to pickup' : ride.status === 'DRIVER_ARRIVED' ? 'Waiting for passenger' : STATUS_TEXT[ride.status]}
            </div>
            <RideStages status={ride.status} />
            <div className="driver-card">
              <div className="avatar">{ride.passenger.name[0]}</div>
              <div>
                <strong data-testid="passenger-name">{ride.passenger.name}</strong> <span className="rating">★ {ride.passenger.ratingAvg.toFixed(1)}</span>
                <div className="muted">{ride.paymentMethod === 'CASH' ? `Collect ${pkr(ride.offeredFare)} cash` : `${pkr(ride.offeredFare)} paid by wallet`}</div>
              </div>
            </div>
            <div className="points" style={{ marginBottom: 10 }}>
              <div className="point"><span className="dot pickup" /><span>{ride.pickupAddress}</span></div>
              <div className="point"><span className="dot dropoff" /><span>{ride.dropoffAddress}</span></div>
            </div>
            {target && (
              <p>
                <a href={navUrl(target.lat, target.lng)} target="_blank" rel="noreferrer">Open navigation ↗</a>
              </p>
            )}
            <div className="row">
              {ride.status === 'ACCEPTED' && <button className="btn" onClick={() => act(ride.id, 'arrive')} data-testid="arrived">I&apos;ve arrived</button>}
              {ride.status === 'DRIVER_ARRIVED' && <button className="btn" onClick={() => act(ride.id, 'start')} data-testid="start-trip">Start trip</button>}
              {ride.status === 'IN_PROGRESS' && <button className="btn" onClick={() => act(ride.id, 'complete')} data-testid="complete-trip">Complete trip</button>}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              {ride.status !== 'IN_PROGRESS' && (
                <button className="btn ghost-danger" onClick={() => act(ride.id, 'cancel', { reason: 'Cancelled by driver' })} data-testid="driver-cancel">
                  Cancel ride
                </button>
              )}
              <button
                className="btn danger"
                data-testid="sos"
                onClick={() => {
                  if (confirm('Send an SOS alert to Safar safety team?')) act(ride.id, 'sos', loc).then(() => setMessage('SOS sent. Our safety team has been alerted.'));
                }}
              >
                SOS
              </button>
            </div>
          </div>
        )}

        {active.pendingRating && !ride && (
          <RatePanel ride={active.pendingRating} asPassenger={false} onDone={() => { setMessage('Thanks for rating the passenger!'); sync(); }} />
        )}

        {!pending && <DriverTestMode at={loc} online={online} busy={!!ride || !!offer} />}

        {earnings && (
          <div className="card" data-testid="earnings">
            <h2>Earnings</h2>
            <div className="stat-grid">
              <div className="stat"><div className="num" data-testid="earnings-today">{pkr(earnings.today.net)}</div><div className="lbl">Today ({earnings.today.trips} trips)</div></div>
              <div className="stat"><div className="num">{pkr(earnings.week.net)}</div><div className="lbl">Last 7 days ({earnings.week.trips})</div></div>
              <div className="stat"><div className="num">{pkr(earnings.today.commission)}</div><div className="lbl">Commission today</div></div>
              <div className="stat"><div className="num">{pkr(earnings.walletBalance)}</div><div className="lbl">Wallet balance</div></div>
            </div>
            <p className="muted" style={{ marginTop: 8 }}>
              Cash rides: you keep the cash and the 10% commission is charged to your wallet.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
