'use client';

import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import MapView, { MapMarker } from '@/components/MapView';
import RideStages from '@/components/RideStages';
import { api, LAHORE, RideStatus, STATUS_TEXT } from '@/lib/api';
import { useInterval } from '@/lib/hooks';

type Shared = {
  status: RideStatus;
  pickupAddress: string; dropoffAddress: string;
  pickupLat: number; pickupLng: number; dropoffLat: number; dropoffLng: number;
  passengerName: string;
  driver: { name: string; make: string; model: string; color: string; plate: string; lat: number | null; lng: number | null } | null;
};

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [trip, setTrip] = useState<Shared | null>(null);
  const [error, setError] = useState('');

  useInterval(() => {
    api<Shared>(`/share/${token}`).then(setTrip).catch((e) => setError((e as Error).message));
  }, 3000);

  const markers = useMemo<MapMarker[]>(() => {
    if (!trip) return [];
    const list: MapMarker[] = [
      { id: 'p', kind: 'pickup', lat: trip.pickupLat, lng: trip.pickupLng, label: trip.pickupAddress },
      { id: 'd', kind: 'dropoff', lat: trip.dropoffLat, lng: trip.dropoffLng, label: trip.dropoffAddress },
    ];
    if (trip.driver?.lat != null && trip.driver.lng != null)
      list.push({ id: 'car', kind: 'car', lat: trip.driver.lat, lng: trip.driver.lng, label: trip.driver.name });
    return list;
  }, [trip]);

  if (error) return <div className="card auth"><p className="error">{error}</p></div>;
  if (!trip) return null;

  return (
    <div className="ride-layout">
      <MapView
        center={LAHORE}
        markers={markers}
        fallbackLine={[[trip.pickupLat, trip.pickupLng], [trip.dropoffLat, trip.dropoffLng]]}
        fitKey={trip.status}
      />
      <div className="card" data-testid="shared-trip">
        <p className="muted">Following {trip.passengerName}&apos;s ride live</p>
        <div className="status-big" data-testid="shared-status">{STATUS_TEXT[trip.status]}</div>
        {['REQUESTED', 'ACCEPTED', 'DRIVER_ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(trip.status) && <RideStages status={trip.status} />}
        <div className="points" style={{ margin: '10px 0' }}>
          <div className="point"><span className="dot pickup" /><span>{trip.pickupAddress}</span></div>
          <div className="point"><span className="dot dropoff" /><span>{trip.dropoffAddress}</span></div>
        </div>
        {trip.driver && (
          <div className="driver-card">
            <div className="avatar">{trip.driver.name[0]}</div>
            <div>
              <strong>{trip.driver.name}</strong>
              <div className="muted">{trip.driver.color} {trip.driver.make} {trip.driver.model} <span className="plate">{trip.driver.plate}</span></div>
            </div>
          </div>
        )}
        <p className="muted">This page updates automatically every few seconds.</p>
      </div>
    </div>
  );
}
