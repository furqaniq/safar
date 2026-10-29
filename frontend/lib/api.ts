'use client';

export type Role = 'PASSENGER' | 'DRIVER' | 'ADMIN';
export type SessionUser = { id: string; name: string; email: string; role: Role; gender: string; ratingAvg: number; walletBalance: number };
export type VehicleType = 'CAR' | 'MINI' | 'BIKE';
export type RideStatus =
  | 'REQUESTED' | 'ACCEPTED' | 'DRIVER_ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_DRIVERS_FOUND';

export type Ride = {
  id: string;
  status: RideStatus;
  passengerId: string;
  driverId: string | null;
  passenger: SessionUser;
  driver: SessionUser | null;
  vehicleType: VehicleType;
  pickupLat: number; pickupLng: number; pickupAddress: string;
  dropoffLat: number; dropoffLng: number; dropoffAddress: string;
  distanceM: number; durationS: number;
  estFare: number; offeredFare: number; finalFare: number; commission: number;
  paymentMethod: 'CASH' | 'WALLET';
  womenOnly: boolean;
  shareToken: string;
  cancelledBy: string | null;
  requestedAt: string; completedAt: string | null;
  vehicle: { type: VehicleType; make: string; model: string; color: string; plate: string } | null;
  driverLat: number | null; driverLng: number | null;
  offerExpiresAt?: string | null;
};

const TOKEN_KEY = 'safar.token';
const USER_KEY = 'safar.user';

/** Backend lives on port 4000 of whatever host served the page (works on phones on the same Wi-Fi too). */
export function apiBase() {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window === 'undefined') return 'http://localhost:4000';
  return `${window.location.protocol}//${window.location.hostname}:4000`;
}

export function getSession(): { token: string; user: SessionUser } | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const user = localStorage.getItem(USER_KEY);
    return token && user ? { token, user: JSON.parse(user) } : null;
  } catch {
    return null;
  }
}

export function saveSession(token: string, user: SessionUser) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function homeFor(role: Role) {
  return role === 'ADMIN' ? '/admin' : role === 'DRIVER' ? '/driver' : '/passenger';
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const session = getSession();
  const res = await fetch(apiBase() + path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      // Skips ngrok's free-plan warning page; ignored by every other host.
      'ngrok-skip-browser-warning': '1',
      ...(session ? { authorization: `Bearer ${session.token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && session) {
    clearSession();
    window.location.href = '/login';
  }
  if (!res.ok) {
    const msg = data?.message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : msg || `Request failed (${res.status})`);
  }
  return data as T;
}

export const pkr = (n: number) => `PKR ${Math.round(n).toLocaleString('en-PK')}`;
export const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
export const mins = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;

export const STATUS_TEXT: Record<RideStatus, string> = {
  REQUESTED: 'Finding a driver…',
  ACCEPTED: 'Driver is on the way',
  DRIVER_ARRIVED: 'Your driver has arrived',
  IN_PROGRESS: 'On trip',
  COMPLETED: 'Trip completed',
  CANCELLED: 'Ride cancelled',
  NO_DRIVERS_FOUND: 'No drivers found',
};

/** Popular Lahore places for quick testing and demos. */
export const PLACES = [
  { name: 'Liberty Market, Gulberg', lat: 31.5104, lng: 74.3416 },
  { name: 'Emporium Mall, Johar Town', lat: 31.4673, lng: 74.2659 },
  { name: 'Gaddafi Stadium', lat: 31.5131, lng: 74.3335 },
  { name: 'Packages Mall', lat: 31.4713, lng: 74.3562 },
  { name: 'Badshahi Mosque', lat: 31.5879, lng: 74.3096 },
  { name: 'LUMS, DHA', lat: 31.4704, lng: 74.4097 },
  { name: 'Allama Iqbal Airport', lat: 31.5216, lng: 74.4036 },
  { name: 'Mall of Lahore, Cantt', lat: 31.5233, lng: 74.3817 },
];

export const LAHORE = { lat: 31.5204, lng: 74.3587 };
