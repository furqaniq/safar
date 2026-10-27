# Safar: Ride-Hailing MVP

*Fair fares for riders, fair pay for drivers.* A ride-hailing app with passenger, driver and admin web apps.
"Safar" is a placeholder name.

- **Frontend:** Next.js 15 (React 19, TypeScript), Leaflet + OpenStreetMap, Socket.IO client
- **Backend:** NestJS 11 (TypeScript), TypeORM, Socket.IO, JWT auth, Swagger docs
- **Database:** PostgreSQL 16 + PostGIS; **Redis 7** for live driver locations (GEO) and price quotes
- **Routing:** OSRM public demo server (falls back to a straight-line estimate if unreachable)
- **QA:** Playwright end-to-end tests (14 tests)

## Quick start

Requires Docker with the Compose plugin.

```bash
docker compose up -d --build
```

| What | URL |
|---|---|
| App | http://localhost:3000 |
| API | http://localhost:4000 |
| API docs (Swagger) | http://localhost:4000/docs |

Demo accounts are created automatically on first start. The password for all of them is `Demo@1234`.

| Role | Email | Notes |
|---|---|---|
| Passenger | passenger@demo.com | Ayesha Khan, PKR 5,000 in wallet |
| Driver | driver@demo.com | Ali Raza (male), Toyota Corolla, approved |
| Driver | driver2@demo.com | Sara Ahmed (female), Suzuki Cultus, approved (for women-rider mode) |
| Driver | pending@demo.com | Usman Tariq, waiting for admin approval |
| Admin | admin@demo.com | |

See **[TESTING.md](TESTING.md)** for how to test every feature by hand and how to run the automated tests.

## Project layout

```
backend/    NestJS API
  src/entities.ts        database tables (TypeORM)
  src/auth.ts            sign-up, login, JWT guard, roles
  src/rides.ts           ride lifecycle, dispatch/matching, driver online + location, share link
  src/pricing-wallet.ts  fare estimates (OSRM), wallet ledger
  src/admin.ts           admin endpoints
  src/infra.ts           Redis (GEO index, quotes) and Socket.IO gateway
  src/seed.service.ts    demo data
frontend/   Next.js app
  app/passenger, app/driver, app/admin, app/history, app/share/[token], app/login, app/signup
  components/MapView.tsx Leaflet map
  lib/api.ts             API client, session, shared types
e2e/        Playwright tests
docs/phase1/  research: competitors, strategy, features, architecture, roadmap
```

## How it works

- **Booking:** the passenger picks pickup and drop-off (map tap, address search, or popular places). The backend gets a road route from OSRM and returns fares for Car, Mini and Bike, with a **quote ID that locks the price for 15 minutes**. The passenger may raise or lower the offer by up to ±20%.
- **Matching:** online drivers' positions live in a Redis GEO set. The backend searches within 3 km, then 5 km, then 8 km for the nearest free, approved driver with the right vehicle type (female drivers only when women-rider mode is on). The ride is offered to one driver at a time for 15 s; on decline or timeout it moves to the next driver. After 90 s with no driver the ride ends as "No drivers found".
- **Trip:** Requested → Accepted → Driver arrived → In progress → Completed (or Cancelled). Updates are pushed over Socket.IO, and the apps also poll every few seconds as a fallback.
- **Money:** 10% commission (configurable per vehicle type). For wallet rides the passenger is charged and the driver credited the fare minus commission. For cash rides the driver keeps the cash and the commission is charged to the driver's wallet. Tips go from the passenger's wallet to the driver's.
- **Safety:** an SOS button notifies admins live, a share-trip link gives public read-only live tracking, and women-rider mode is available.
- **Driver location:** in this demo the driver app **simulates driving** toward the pickup and then the drop-off. Drivers can tick "Use my phone's GPS" to send real locations instead.

## Configuration

Copy `.env.example` to `.env` to override:

| Variable | Default | Meaning |
|---|---|---|
| `JWT_SECRET` | dev-secret-change-me | **Change in production** |
| `OSRM_URL` | https://router.project-osrm.org | Routing server (self-host for production) |
| `OFFER_TIMEOUT_MS` | 15000 | How long a driver has to accept |
| `NO_DRIVER_TIMEOUT_MS` | 90000 | When to give up searching |

## Known limitations (MVP)

- The database schema is auto-synced from the code (`synchronize: true`). Switch to migrations before production.
- OTP/SMS, card payments and JazzCash/Easypaisa are not integrated. Wallet top-up is a demo button.
- The public OSM tile, Nominatim and OSRM servers are for light use only. Self-host them or use a paid provider before launch.
- Drivers can't counter-bid yet (passengers can). No cancellation fees and no change-to-wallet for cash rides.
- No native mobile apps. The web app is responsive and works on phones.
- Dispatch timers live in one backend process. Running several backend instances needs a shared job queue (e.g. BullMQ).
