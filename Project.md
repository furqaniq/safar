# Project: Ride-Hailing Platform (MVP in 6 months)

I'm building a ride-hailing app that connects passengers with drivers. It will compete with **Uber, Careem, Yango, and inDrive**. The long-term goal is a venture-scale business. The near-term goal is a **production-ready MVP within 6 months** that I can launch in one city and show to investors.

## Phase 1: Research & Planning (deliver before writing code)
1. **Competitive analysis** of Uber, Careem, Yango, and inDrive covering pricing model (fixed vs. bidding), commission rates, driver incentives, safety features, payment methods, target markets, and known user complaints.
2. **Differentiation strategy**: 3–5 concrete gaps we can exploit, such as lower driver commission, cash plus wallet payments, women-only rides, or fare negotiation.
3. **Prioritized feature list** split into **MVP (must-have)**, **V2 (post-launch)**, and **Future**, for three apps: Passenger, Driver, and Admin dashboard.
4. **System architecture**: services, database schema (ERD), real-time location flow, and matching/dispatch logic.
5. **6-month roadmap** with milestones broken into 2-week sprints.

## Phase 2: Build
**Stack (free and open-source only):**
- Frontend: **Next.js** (TypeScript, Tailwind)
- Backend: **NestJS** (TypeScript, REST + WebSockets for live tracking)
- Database: **PostgreSQL + PostGIS** (geospatial queries for nearby drivers)
- Cache/realtime: **Redis** (driver locations, pub/sub)
- Maps/routing: **OpenStreetMap + Leaflet/MapLibre + OSRM** (no paid Google Maps)
- Payments: **Stripe test mode** or a mock wallet for the MVP

**Infrastructure:**
- Separate Docker containers for **frontend, backend, PostgreSQL, and Redis**, orchestrated with `docker-compose`
- `.env.example`, database migrations, and seed data
- A README with one-command setup (`docker compose up`)

**MVP features:**
- Sign-up/login for Passenger and Driver (phone/email + JWT)
- Request a ride: pickup/drop-off on a map, fare estimate
- Driver matching (nearest available driver) and accept/reject
- Live trip tracking and trip status lifecycle
- Fare calculation, payment (cash or mock wallet), trip history
- Ratings for both sides
- Admin dashboard: users, drivers, trips, pricing config
- Basic safety: SOS button, share-trip link

## Phase 3: QA
- **Playwright** end-to-end tests covering the full ride flow: passenger requests, driver accepts, trip completes, both sides rate
- Seeded **demo accounts** with credentials documented in the README:
  - Passenger: `passenger@demo.com` / `Demo@1234`
  - Driver: `driver@demo.com` / `Demo@1234`
  - Admin: `admin@demo.com` / `Demo@1234`

## Rules
- Use only free/open-source tools and free tiers.
- You may install packages, skills, and tools as needed. **Ask before installing system-level apps.**
- **Never delete** files, containers, volumes, or data.
- Work phase by phase and pause for my review after Phase 1.
