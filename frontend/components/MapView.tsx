'use client';

import type * as Leaflet from 'leaflet';
import { useEffect, useRef } from 'react';

export type MapMarker = { id: string; lat: number; lng: number; kind: 'pickup' | 'dropoff' | 'car' | 'me' | 'alert'; label?: string };

const ICONS: Record<MapMarker['kind'], string> = {
  pickup: '<div class="pin pin-pickup"></div>',
  dropoff: '<div class="pin pin-dropoff"></div>',
  car: '<div class="pin-car">🚗</div>',
  me: '<div class="pin-car">🚘</div>',
  alert: '<div class="pin-car">🚨</div>',
};

type Props = {
  center: { lat: number; lng: number };
  markers: MapMarker[];
  route?: [number, number][] | null;
  /** Shown as a dashed straight line when no road route is available. */
  fallbackLine?: [[number, number], [number, number]] | null;
  onClick?: (lat: number, lng: number) => void;
  /** Change this value to re-fit the view to all markers. */
  fitKey?: string;
};

export default function MapView({ center, markers, route, fallbackLine, onClick, fitKey }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    let cancelled = false;
    import('leaflet').then((mod) => {
      if (cancelled || !el.current || map.current) return;
      L.current = mod;
      const m = mod.map(el.current, { zoomControl: true }).setView([center.lat, center.lng], 13);
      mod.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(m);
      m.on('click', (e: Leaflet.LeafletMouseEvent) => clickRef.current?.(e.latlng.lat, e.latlng.lng));
      layer.current = mod.layerGroup().addTo(m);
      map.current = m;
      draw();
      fit();
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const lf = L.current;
    if (!lf || !layer.current) return;
    layer.current.clearLayers();
    if (route?.length) lf.polyline(route, { color: '#0a6b47', weight: 5, opacity: 0.85 }).addTo(layer.current);
    else if (fallbackLine) lf.polyline(fallbackLine, { color: '#0a6b47', weight: 4, opacity: 0.8, dashArray: '8 10' }).addTo(layer.current);
    for (const mk of markers) {
      const marker = lf.marker([mk.lat, mk.lng], {
        icon: lf.divIcon({ html: ICONS[mk.kind], className: 'map-icon', iconSize: [28, 28], iconAnchor: [14, 14] }),
      });
      if (mk.label) marker.bindTooltip(mk.label, { direction: 'top', offset: [0, -12] });
      marker.addTo(layer.current);
    }
  }

  function fit() {
    const lf = L.current;
    if (!lf || !map.current) return;
    const pts: [number, number][] = [...markers.map((m) => [m.lat, m.lng] as [number, number]), ...(route ?? [])];
    if (pts.length > 1) map.current.fitBounds(lf.latLngBounds(pts), { padding: [40, 40], maxZoom: 16, animate: false });
    else if (pts.length === 1) map.current.setView(pts[0], 15, { animate: false });
  }

  useEffect(draw, [markers, route, fallbackLine]);
  useEffect(fit, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="map" data-testid="map" />;
}
