# CoBuy — Multi-Category Group Buying & Offer-Sharing Platform

> *"Don't Buy Alone. Split the Deal."*  
> Collaborative deal-sharing marketplace across **Eyewear**, **Fashion**, and **Movies** (extensible to Restaurants, Electronics, Travel, and Entertainment). UI concept inspired by SplitMate.

## Status: All 11 Phases Implemented (v1.0.0)

### Implemented Modules
- **Shared Domain & Pricing Engine (`@cobuy/shared`)**: Enums, pool FSM transitions, and integer-paise proportional pricing (`1+1`, `BOGO`, `B2G1`, `PERCENTAGE`, `FLAT`, `THEATER_PROMO`) with largest-remainder allocation.
- **Backend API (`/api/v1`)**:
  - `GET /health` & `GET /health/ready` — runtime status & MongoDB readiness probe
  - `GET /meta/overview` & `POST /meta/pricing/preview` — honest DB stats & server-side pricing preview
  - `/auth` — signup (strictly `CUSTOMER`), login, admin login, rotating SHA-256 refresh tokens with reuse family revocation, logout, email verification, password reset/change, profile, and `SUPER_ADMIN` audit logs
  - `/categories` & `/products` — multi-category CRUD (`eyewear`, `fashion`, `movies` + extensible future categories), strict category-specific validation, signed Cloudinary uploads
  - `/offers` — offer submission (`PENDING_REVIEW`), public verified feed, admin verification workflow
  - `/pools` — transactional pooling engine, atomic capacity guards, duplicate join prevention, shareable links, live feed search/filter/pagination/sort, immutable `pricingSnapshot` on lock
  - `/payments` — Razorpay test-mode orders from locked snapshots, timing-safe HMAC verification, raw-body webhooks, idempotency, refunds, reconciliation
  - `/orders` — centralized master orders, separate `SHIPPING` vs `DIGITAL_TICKET` fulfillments, retailer confirmation enforcement, auto-completion
  - `/notifications` — in-app notification inbox & read receipts (plus BullMQ workers in `server/src/queues/workers.js`)
  - `/admin` — real aggregated analytics, user offer-holder verification, `SUPER_ADMIN`-only role management, complaints & refund tracking
- **Frontend SPA (`client/`)**: React 18, Vite, Tailwind CSS, Redux Toolkit, React Router, Axios with single-flight silent cookie refresh, Socket.IO client wrapper, and full customer + admin workflows.
- **Deployment Configs**: [render.yaml](./render.yaml) (Render Web Service) and [client/vercel.json](./client/vercel.json) (Vercel SPA routing).

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the complete system design, pooling FSM, fulfillment model, security architecture, and deployment blueprint.

## Prerequisites
- **Node.js** `>= 20` (tested on `v26`)
- **npm** `>= 10`
- **MongoDB Atlas** cluster (or local MongoDB replica set) for persistence & transactions
- **Redis** (optional in Phase 1; required for BullMQ background workers in later phases)

## Quick Start

1. **Install dependencies** (from repo root):
   ```bash
   npm install
   ```

2. **Configure environment files**:
   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```
   Fill in `MONGODB_URI`, strong random JWT secrets, and optional integration keys in `server/.env`. Never commit `.env` files.

   > **Branding Note:** The UI brand name is centralized in `client/.env` (`VITE_BRAND_NAME=CoBuy`). Set it to `SplitMate` if you prefer that display name.

3. **Run development servers**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api/v1/health`

4. **Run tests & build**:
   ```bash
   npm test
   npm run build
   ```

## Environment Variables

### Server (`server/.env.example`)
- `NODE_ENV`, `PORT`, `APP_NAME`, `CLIENT_ORIGIN`
- `MONGODB_URI`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `COOKIE_DOMAIN`, `COOKIE_SECURE`
- `REDIS_ENABLED`, `REDIS_URL`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `AUTH_RATE_LIMIT_MAX_REQUESTS`

### Client (`client/.env.example`)
- `VITE_BRAND_NAME`
- `VITE_BRAND_TAGLINE`
- `VITE_API_BASE_URL`
- `VITE_SOCKET_URL`

## Scripts
| Command | Purpose |
|---|---|
| `npm run dev` | Run backend and frontend concurrently |
| `npm run dev:server` | Run backend with `node --watch` |
| `npm run dev:client` | Run Vite dev server |
| `npm run build` | Production build of React client |
| `npm test` | Run backend (Jest) + frontend (Vitest) tests |
| `npm run test:server` | Run backend tests only |
| `npm run test:client` | Run frontend tests only |

## Development Phases
1. **Phase 1**: Project setup, architecture, core models, shared pricing engine, UI shell *(done)*
2. **Phase 2**: Authentication, refresh-token rotation, email verification, password reset, RBAC, audit logs *(done)*
3. **Phase 3**: Multi-category product catalog & Cloudinary uploads *(done)*
4. **Phase 4**: Offer management & admin verification *(done)*
5. **Phase 5**: Multi-customer transactional pooling engine & live feed search APIs *(done)*
6. **Phase 6**: Immutable value-based pricing snapshots on pool lock *(done)*
7. **Phase 7**: Razorpay test-mode payments, HMAC verification, webhooks, idempotency & refunds *(done)*
8. **Phase 8**: Centralized fulfillment (shipping vs movie ticket issuance) *(done)*
9. **Phase 9**: Admin & Super Admin analytics, role management & complaints *(done)*
10. **Phase 10**: Real-time Socket.IO events, notifications & BullMQ workers *(done)*
11. **Phase 11**: Security hardening, deployment configs (`render.yaml`, `client/vercel.json`) & final tests *(done)*
