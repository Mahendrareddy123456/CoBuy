# CoBuy System Architecture

> UI inspired by the collaborative SplitMate concept. All brand strings are centralized in `client/src/config/brand.js` and `VITE_BRAND_NAME`.

## 1. High-Level Topology

```
                     ┌────────────────────────────────┐
                     │   React + Vite + Tailwind SPA  │
                     │   Redux Toolkit · React Router │
                     │   Axios (cookies) · Socket.IO  │
                     └───────────────┬────────────────┘
                                     │ HTTPS / WSS
                     ┌───────────────▼────────────────┐
                     │   Express.js API + Socket.IO   │
                     │  Helmet · CORS · Rate Limit    │
                     │  Sanitize · Zod · RBAC (Ph 2)  │
                     └───┬───────────┬────────────┬───┘
                         │           │            │
             ┌───────────▼──┐  ┌─────▼─────┐  ┌──▼───────────────┐
             │ MongoDB Atlas│  │   Redis   │  │ External Services│
             │  (Mongoose)  │  │  (BullMQ) │  │ Razorpay (test)  │
             │ Transactions │  │  Queues   │  │ Cloudinary       │
             └──────────────┘  └───────────┘  │ Nodemailer SMTP  │
                                              └──────────────────┘
```

## 2. Monorepo Workspaces

- `shared/` (`@cobuy/shared`): Single source of truth for domain enums, pool FSM transitions, and integer-paise proportional pricing (`calculatePoolPricing`, `allocateProportionally`).
- `server/` (`@cobuy/server`): Express API, Socket.IO server, BullMQ queue factory, 19 Mongoose models, Zod config, security middleware, Jest + Supertest test suite.
- `client/` (`@cobuy/client`): React 18 + Vite + Tailwind CSS + Redux Toolkit + Vitest + React Testing Library.

## 3. Multi-Category Domain Model

Primary categories implemented in schemas and UI:
1. **Eyewear** (`eyewear`): `eyewearDetails` subdocument — `productType` (`eyeglasses`, `sunglasses`, `computer_glasses`, `frames`, `lens`), `frameShape`, `frameMaterial`, `frameSize`, `lensType`, `lensPowerSupported`, `onePlusOneEligible`. Fulfillment mode: `SHIPPING`.
2. **Fashion** (`fashion`): `fashionDetails` subdocument — `productType` (`mens_clothing`, `womens_clothing`, `shoes`, `bags`, `accessories`), `size`, `color`, `material`, `gender`, `sku`. Fulfillment mode: `SHIPPING`.
3. **Movies** (`movies`): `movieDetails` subdocument — `movieTitle`, `cinemaChain`, `theaterName`, `screen`, `showDate`, `showTime`, `seatCategory`, `language`, `format`, `bogoEligible`, `bookingExpiresAt`. Fulfillment mode: `DIGITAL_TICKET`.

Future extensibility (`restaurants`, `electronics`, `travel`, `entertainment`):
- Adding a new category requires inserting a `Category` document with its `fulfillmentMode` and `attributeSchemaKey`, plus storing category-specific metadata in `Product.extensibleAttributes` (and optionally registering a Zod validator for that `attributeSchemaKey`).

## 4. Reusable Multi-Customer Pooling Engine (FSM)

All categories share one pooling state machine (`POOL_TRANSITIONS` in `@cobuy/shared`):

```
DRAFT -> OPEN -> FULL -> LOCKED -> AWAITING_PAYMENT -> CONFIRMED -> IN_FULFILLMENT -> COMPLETED
          │       │        │              │                 │              │
          ▼       ▼        ▼              ▼                 ▼              ▼
       EXPIRED  EXPIRED  OPEN/CANCEL   OPEN/EXPIRED     CANCELLED      CANCELLED
```

Key invariants (enforced in Phase 5 with MongoDB transactions):
- Atomic slot reservation (`findOneAndUpdate` with capacity guard inside transaction + `version` check).
- Unique compound index `{ poolId, userId }` on `PoolParticipant` prevents duplicate joins.
- `InventoryReservation` tracks temporary stock / ticket holds with `expiresAt` cleaned up by BullMQ `pool-expiration` jobs.
- Immutable `pricingSnapshot` stored on both `Pool` and `PoolParticipant` when transitioning to `CONFIRMED`.
- Append-only `PoolEvent` records every transition and actor.

## 5. Value-Based Proportional Pricing Engine

All monetary values are stored strictly as **integer paise** (`1 INR = 100 paise`).

- `Individual Share = Individual Original Value / Total Original Value`
- `Individual Payable = Pool Payable × Individual Share`
- Discounts, taxes, shipping, and platform fees are each distributed via **largest-remainder allocation** (`allocateProportionally`) so that `sum(participant amounts) === exact total` to the single paisa with zero rounding drift.
- Client-side calculations are strictly previews; backend recalculates and locks authoritative snapshots.

## 6. Centralized Fulfillment Architecture

- When a pool reaches `CONFIRMED` with verified captured payments, the platform creates a master `Order` (`PENDING_ADMIN_FULFILLMENT`) and individual `OrderItem` records referencing each participant.
- Physical product categories (`eyewear`, `fashion`) create `Fulfillment` documents populating `shipping` fields (carrier, tracking number/URL, delivery timestamps).
- Digital ticket categories (`movies`) populate `ticket` fields (booking reference, theater, showtime, seats, `verifiedWithRetailer`) completely separate from shipping.
- External retailer confirmation is **never** claimed unless `retailerConfirmedAt` / `verifiedWithRetailer` is explicitly recorded via an authorized adapter or verified admin action.
- MVP adapter: `ADMIN_MANUAL` behind a clean adapter interface ready for future authorized retailer APIs.

## 7. Security Architecture

- Public signup strictly creates `CUSTOMER` accounts (`ADMIN` / `SUPER_ADMIN` only provisioned via secure seed/super-admin route).
- JWT access tokens (short-lived) + rotating hashed `RefreshToken` documents in secure HTTP-only cookies (Phase 2).
- Server-side RBAC middleware on every protected endpoint (never frontend-only).
- Express hardening: `helmet`, strict `cors` allowlist with `credentials: true`, `express-rate-limit`, recursive NoSQL key sanitizer, `X-Request-Id` correlation, Zod env/payload validation.
- Payments (Phase 7): Razorpay server-side order creation, HMAC signature verification, raw-body webhook verification, unique `idempotencyKey`, reconciliation queue. No unregulated wallet/escrow.
- `AuditLog`: Immutable record of sensitive mutations, RBAC changes, offer verifications, refunds, and order state transitions.

## 8. Mongoose Data Models (19 Collections)

| Domain | Models |
|---|---|
| Identity & Access | `User`, `RefreshToken`, `Address` |
| Catalog & Offers | `Category`, `Product`, `Offer` |
| Pooling Engine | `Pool`, `PoolParticipant`, `PoolEvent`, `InventoryReservation` |
| Fulfillment | `Order`, `OrderItem`, `Fulfillment` |
| Payments | `Payment`, `Refund` |
| Trust, Support & Ops | `Notification`, `Review`, `Complaint`, `AuditLog` |

## 9. Deployment Blueprint

- **Frontend (`client/`)**: Vercel (build `npm run build`, output `client/dist`, configure `VITE_API_BASE_URL` and `VITE_SOCKET_URL`).
- **Backend (`server/`)**: Render Web Service (start `npm start --workspace=server`, health check `/api/v1/health`, readiness `/api/v1/health/ready`).
- **Database**: MongoDB Atlas (replica set required for multi-document transactions).
- **Queue / Cache**: Managed Redis (Upstash / Render Redis) for BullMQ workers.
- **Media & Payments**: Cloudinary + Razorpay test mode + SMTP provider.

## 10. Delivery Phases

1. **Phase 1 (Complete)**: Monorepo architecture, Express/Socket.IO/Redis/BullMQ foundation, 19 Mongoose models, shared integer-paise pricing engine, SplitMate-inspired React shell, interactive Deal Calculator, env docs, tests.
2. **Phase 2**: Auth (signup/login/logout/refresh rotation/email verify/password reset), RBAC, audit logging.
3. **Phase 3**: Multi-category catalog CRUD, Cloudinary uploads, category-specific forms & validation.
4. **Phase 4**: Offer management & admin verification workflow.
5. **Phase 5**: Transactional pooling engine, live feed search/filter/pagination/sort, shareable links.
6. **Phase 6**: Server-locked pricing snapshots integrated into pool confirmation.
7. **Phase 7**: Razorpay test-mode payments, webhook verification, idempotency, refunds, reconciliation.
8. **Phase 8**: Centralized fulfillment (`Order`, `OrderItem`, `Fulfillment`), physical vs movie ticket tracks.
9. **Phase 9**: Full Admin & Super Admin dashboard + analytics + complaints + reports.
10. **Phase 10**: Real-time Socket.IO event broadcasts, Nodemailer templates, BullMQ workers, notifications UI.
11. **Phase 11**: Full E2E/integration/security audit, CI pipeline, deployment configs.
