# Overnight Build Log

Resume point for the overnight MVP build. Update after each step.

## Decisions
- App name: **Safar** (placeholder, easy to rename)
- Ports: frontend 3000, backend 4000 (Swagger at /docs), Postgres+PostGIS 5432, Redis 6379
- Docker commands run via `sg docker -c "..."` (session predates docker group)
- Backend: NestJS 11 + TypeORM (synchronize in MVP) + ioredis GEO + Socket.IO; compiled with plain `tsc`
- Frontend: Next.js 15 (app router, standalone output), plain CSS, Leaflet (imperative), socket.io-client; API URL = `http://<host>:4000` at runtime
- Launch city in seed/presets: Lahore
- Demo: passenger@ / driver@ (Ali, male, CAR) / driver2@ (Sara, female, CAR) / pending@ (unapproved driver) / admin@ — all `Demo@1234`
- `npm run seed` in backend container = idempotent demo seed; auto-seed on boot when DB empty
- Out of MVP scope (report in morning): driver counter-bids, change-to-wallet, cancellation fees, real OTP/payments

## Progress
- [x] Backend (API smoke-tested end to end)
- [x] Frontend (passenger, driver, admin, history, wallet, share-trip, login/signup)
- [x] Docker compose up (4 containers healthy)
- [x] Playwright e2e passing (14/14, 6 consecutive clean runs)
- [x] README + TESTING.md updated
- [x] Morning report

## Bugs found and fixed during QA
- Fare shown vs fare charged could differ (OSRM returned different routes) → price-locking quote IDs (Redis, 15 min)
- Map didn't zoom to the full route after picking both points → disabled overlapping zoom animations
- Wallet e2e test drained the demo wallet over many runs → test tops up first
