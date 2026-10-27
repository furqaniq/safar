'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, getSession, km, pkr, Ride, STATUS_TEXT } from '@/lib/api';

const BADGE: Record<string, string> = { COMPLETED: 'ok', CANCELLED: 'bad', NO_DRIVERS_FOUND: 'bad' };

export default function HistoryPage() {
  const router = useRouter();
  const [rides, setRides] = useState<Ride[] | null>(null);
  const [isDriver, setIsDriver] = useState(false);

  useEffect(() => {
    const s = getSession();
    if (!s) return router.replace('/login');
    setIsDriver(s.user.role === 'DRIVER');
    api<Ride[]>('/rides/history').then(setRides).catch(() => setRides([]));
  }, [router]);

  if (!rides) return null;

  return (
    <div className="narrow">
      <h1>Your trips</h1>
      {rides.length === 0 ? (
        <div className="card empty">
          <p>No trips yet.</p>
          <Link className="btn" href={isDriver ? '/driver' : '/passenger'}>{isDriver ? 'Go online to get rides' : 'Book a ride'}</Link>
        </div>
      ) : (
        <ul className="trip-list" data-testid="trip-list">
          {rides.map((r) => {
            const other = isDriver ? r.passenger?.name : r.driver?.name;
            const fare = r.status === 'COMPLETED' ? r.finalFare : r.offeredFare;
            const when = new Date(r.requestedAt);
            return (
              <li key={r.id} className="trip-row" data-testid="trip">
                <div className="trip-when">
                  <strong>{when.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</strong>
                  <span>{when.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</span>
                </div>
                <div className="trip-route">
                  <div className="points">
                    <div className="point"><span className="dot pickup" /><span>{r.pickupAddress}</span></div>
                    <div className="point"><span className="dot dropoff" /><span>{r.dropoffAddress}</span></div>
                  </div>
                  <p className="muted">
                    {r.vehicleType === 'BIKE' ? 'Bike' : r.vehicleType === 'MINI' ? 'Mini' : 'Car'}, {km(r.distanceM)}, {r.paymentMethod === 'CASH' ? 'cash' : 'wallet'}
                    {other ? `. ${isDriver ? 'Passenger' : 'Driver'}: ${other}` : ''}
                  </p>
                  {isDriver && r.status === 'COMPLETED' && (
                    <p className="muted">You earned {pkr(r.finalFare - r.commission)} after {pkr(r.commission)} commission</p>
                  )}
                </div>
                <div className="trip-fare">
                  <strong>{pkr(fare)}</strong>
                  <span className={`badge ${BADGE[r.status] ?? 'warn'}`}>{STATUS_TEXT[r.status].replace('…', '')}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
