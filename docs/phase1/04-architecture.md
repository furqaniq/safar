# 04 — System Architecture

## 1. Components

```
 ┌──────────────────────┐        ┌──────────────────────────────┐
 │ frontend (Next.js)    │  REST  │ backend (NestJS)              │
 │  /passenger /driver   ├───────►│  Auth · Users · Drivers       │
 │  /admin   (PWA)       │◄──────►│  Rides · Matching · Pricing   │
 └──────────────────────┘   WS    │  Payments/Wallet · Ratings    │
                                  │  Safety · Admin               │
                                  └───────┬─────────────┬─────────┘
                                          │             │
                                ┌─────────▼───┐   ┌─────▼──────┐
                                │ PostgreSQL   │   │ Redis       │
                                │ + PostGIS    │   │ GEO + pub/sub│
                                └─────────────┘   └────────────┘
  External (free): OSM tiles · Nominatim (geocoding) · OSRM (routing/ETA)
```

Docker containers: `frontend`, `backend`, `db` (postgis/postgis), `redis`. OSRM self-hosted as an optional container in V2.

## 2. Backend Modules (NestJS)
| Module | Responsibility |
|---|---|
| `auth` | Register/login, JWT access + refresh, roles (PASSENGER, DRIVER, ADMIN) |
| `users` / `drivers` | Profiles, vehicles, documents, approval status |
| `location` | Driver location ingest via WebSocket → Redis GEO |
| `pricing` | Fare estimate from OSRM distance/duration + config |
| `rides` | Ride state machine |
| `matching` | Find nearest available drivers, offer, timeout, re-offer |
| `wallet` | Balance, ledger entries, cash-change top-ups |
| `ratings` | Two-way ratings |
| `safety` | SOS events, share-trip tokens |
| `admin` | Dashboards, pricing config, approvals |
| `realtime` | Socket.IO gateway (rooms per ride / per driver) |

## 3. Ride State Machine
```
REQUESTED → OFFERED → ACCEPTED → DRIVER_ARRIVED → IN_PROGRESS → COMPLETED
     │          │          │             │
     └──────────┴──────────┴─────────────┴──► CANCELLED (by passenger/driver/system)
REQUESTED → NO_DRIVERS_FOUND (timeout)
```

## 4. Matching / Dispatch (MVP)
1. Passenger requests → ride `REQUESTED`.
2. `GEOSEARCH` in Redis for ONLINE, approved, idle drivers within 3 km (expand to 5 km, then 8 km).
3. Rank by ETA (straight-line in MVP, OSRM in V2), rating, and acceptance rate.
4. Offer to the top driver for 15 s (or broadcast to top 3 for counter-offers); the first to accept wins via a Redis lock.
5. On timeout or reject → next driver; after ~90 s → `NO_DRIVERS_FOUND`.

## 5. Real-time Location Flow
- Driver app sends GPS every 3–5 s over WebSocket → `GEOADD drivers:online`.
- During a trip, location is published to the ride room → passenger sees the car move.
- Path points persisted to Postgres in batches (for trip replay and disputes).

## 6. Database Schema (ERD summary)

```
users(id, role, name, phone, email, password_hash, gender, rating_avg, created_at)
drivers(user_id PK/FK, status[PENDING|APPROVED|SUSPENDED], is_online, license_no, cnic_no)
vehicles(id, driver_id FK, type[CAR|BIKE|MINI], make, model, plate, color, year)
driver_documents(id, driver_id FK, type, file_url, verified)
saved_places(id, user_id FK, label, location GEOGRAPHY(Point))
rides(id, passenger_id FK, driver_id FK NULL, vehicle_type, status,
      pickup GEOGRAPHY(Point), pickup_address, dropoff GEOGRAPHY(Point), dropoff_address,
      est_distance_m, est_duration_s, est_fare, offered_fare, final_fare, commission,
      payment_method[CASH|WALLET], women_only, requested_at, accepted_at, started_at,
      completed_at, cancelled_at, cancelled_by, cancel_reason)
ride_offers(id, ride_id FK, driver_id FK, fare, status[PENDING|ACCEPTED|REJECTED|EXPIRED], created_at)
ride_locations(id, ride_id FK, location GEOGRAPHY(Point), recorded_at)
ratings(id, ride_id FK, from_user FK, to_user FK, stars, comment, tip)
wallets(user_id PK/FK, balance)
wallet_transactions(id, user_id FK, ride_id FK NULL, type, amount, created_at)
pricing_config(id, vehicle_type, base_fare, per_km, per_min, min_fare, commission_pct, active)
sos_events(id, ride_id FK, user_id FK, location, status, created_at)
share_links(token PK, ride_id FK, expires_at)
```

Indexes: GIST on geography columns; `(status, requested_at)` on rides; `(driver_id, status)`.

## 7. Key Technical Choices
- **ORM:** Prisma or TypeORM (TypeORM has better PostGIS support → recommended).
- **Auth:** JWT + bcrypt; phone OTP mocked in MVP (free SMS doesn't exist at scale).
- **Validation:** class-validator DTOs; OpenAPI via `@nestjs/swagger`.
- **Maps:** MapLibre GL / Leaflet with OSM tiles. Respect the Nominatim/OSM usage policy (free tiers forbid heavy production use, so plan to self-host or use a paid tier at scale).
- **Testing:** Jest (unit), Supertest (API), Playwright (E2E).
