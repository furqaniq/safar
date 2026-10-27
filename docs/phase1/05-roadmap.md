# 05 — 6-Month Roadmap (12 × 2-week sprints)

| Sprint | Weeks | Goal | Deliverables |
|---|---|---|---|
| 1 | 1–2 | Foundation | Monorepo, Docker Compose (frontend/backend/db/redis), CI lint+test, DB migrations |
| 2 | 3–4 | Auth & profiles | Register/login, roles, JWT, passenger/driver profiles, demo seed accounts |
| 3 | 5–6 | Maps & pricing | Map UI, geocoding search, OSRM route, fare estimate, pricing config |
| 4 | 7–8 | Ride request & matching | Ride state machine, Redis GEO, driver online/offline, offer/accept |
| 5 | 9–10 | Live trip | WebSocket tracking, trip lifecycle screens, cancel flows |
| 6 | 11–12 | Payments & ratings | Cash flow, wallet + ledger, commission calc, ratings, trip history |
| 7 | 13–14 | Counter-offer & safety | ±20% counter-offer, SOS, share-trip, women-rider mode |
| 8 | 15–16 | Admin dashboard | Driver approvals, live map, trips, pricing editor, SOS queue |
| 9 | 17–18 | QA hardening | Playwright E2E full flow, load test (k6), bug bash |
| 10 | 19–20 | Security & ops | Rate limiting, audit logs, backups, monitoring (free tier), PWA install |
| 11 | 21–22 | Pilot | Closed beta with 50 drivers / 200 riders in one zone, fix issues |
| 12 | 23–24 | Launch | Public launch in one city, investor demo, metrics dashboard |

## Milestones
- **M1 (week 8):** a ride can be requested and accepted end-to-end (internal demo).
- **M2 (week 16):** feature-complete MVP.
- **M3 (week 20):** production-ready (tests green, monitoring, backups).
- **M4 (week 24):** public launch in one city.

## Risks
| Risk | Mitigation |
|---|---|
| Not enough drivers at launch | Pre-recruit, 0% commission for 30 days, single-zone launch |
| Free map/geocoding limits | Self-host OSRM/Nominatim/tiles before scale |
| Regulatory (PTA, provincial transport licensing, SECP registration) | Legal review by month 3 |
| Payments licensing | Cash + wallet in MVP; partner with a licensed PSP for V2 |
| Solo-dev bandwidth | Strict MVP scope; V2 items stay out of MVP |
