'use client';

import { useState } from 'react';
import { api, pkr, Ride } from '@/lib/api';
import Stars from './Stars';

/** Shown after a completed trip so each side can rate the other. */
export default function RatePanel({ ride, asPassenger, onDone }: { ride: Ride; asPassenger: boolean; onDone: () => void }) {
  const [stars, setStars] = useState(5);
  const [tip, setTip] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const other = asPassenger ? ride.driver?.name : ride.passenger.name;

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await api(`/rides/${ride.id}/rate`, { body: { stars, comment: comment || undefined, tip: asPassenger ? tip : undefined } });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" data-testid="rate-panel">
      <p className="muted">Trip completed</p>
      <h2 data-testid="final-fare">{pkr(ride.finalFare)}</h2>
      <p className="muted">
        {ride.paymentMethod === 'CASH' ? (asPassenger ? 'Pay the driver in cash.' : 'Collect cash from the passenger.') : 'Paid from wallet.'}
      </p>
      <p>How was your trip with {other}?</p>
      <Stars value={stars} onChange={setStars} />
      {asPassenger && (
        <div className="chips">
          {[0, 50, 100, 200].map((t) => (
            <button key={t} type="button" className={tip === t ? 'chip on' : 'chip'} onClick={() => setTip(t)}>
              {t === 0 ? 'No tip' : `Tip ${t}`}
            </button>
          ))}
        </div>
      )}
      <textarea placeholder="Add a comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="btn" onClick={submit} disabled={busy} data-testid="submit-rating">
          Submit rating
        </button>
      </div>
    </div>
  );
}
