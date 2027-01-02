# CoBuy — Phase 12 Production Readiness Audit Report

**Audit Date:** 2026-12-29  
**Application:** CoBuy (v1.0.0 — Phases 1–11 complete; UI inspired by SplitMate)  
**Overall Launch Verdict:** **NOT READY FOR UNCONTROLLED PRODUCTION LAUNCH** — Application code, RBAC, pricing math, and security controls pass automated verification (`47/47` backend tests, `10/10` frontend tests, production build green), **but live infrastructure (MongoDB Atlas replica set, Redis, Razorpay, Cloudinary, SMTP) and real end-to-end transaction/UI wiring remain unverified or manual.** Suitable for **staging / controlled internal pilot** after resolving the CRITICAL deployment blockers below.

---

## Fixes Applied During This Audit (Verified by Regression Tests)

1. **`HIGH` — Cross-site cookie configuration fixed** (`server/src/config/env.js`, `server/src/utils/cookies.js`, `server/.env.example`, `render.yaml`)
   - Previous code hardcoded `sameSite: 'strict'` in production, which blocks cookies across Vercel (`*.vercel.app`) ↔ Render (`*.onrender.com`).
   - Added `COOKIE_SAMESITE` (`lax` | `strict` | `none`, defaulting to `none` with `secure: true` in production) and `assertProductionConfig()` fail-fast validation on startup for missing `MONGODB_URI`, weak/missing JWT secrets, or missing `REDIS_URL` when `REDIS_ENABLED=true`.
2. **`HIGH` — Multi-quantity BOGO / 1+1 / B2G1 pricing fixed** (`shared/src/money.js`, `server/src/services/pricing.service.js`)
   - Previous code multiplied `unitPrice * quantity` before running `calculateEligibleDiscountPaise`, causing bundled multi-quantity orders to count as a single unit instead of individual items.
   - Now expands `unitValuesPaise` per item unit while keeping proportional allocation across participant totals with largest-remainder paise reconciliation.
3. **`HIGH` — `optionalAuth` added on mixed public/admin read routes** (`server/src/middleware/auth.js`, `offer.routes.js`, `category.routes.js`)
   - Previous code left `req.user` undefined on `GET /api/v1/offers`, `GET /api/v1/offers/:id`, and `GET /api/v1/categories`, blocking authenticated admins from seeing inactive/unverified items via those endpoints.
4. **`HIGH` — Webhook amount & currency verification enforced** (`server/src/modules/payments/payment.controller.js`)
   - `handleWebhook` now verifies `entity.amount === payment.amountPaise` and `entity.currency === payment.currency` before marking a payment `CAPTURED`, logging `PAYMENT_WEBHOOK_AMOUNT_MISMATCH` on discrepancies.
5. **`MEDIUM` — Cumulative partial refund status fixed** (`server/src/modules/payments/payment.controller.js`)
   - Sequential partial refunds summing to `payment.amountPaise` now transition `payment.status` to `REFUNDED` instead of remaining stuck at `PARTIALLY_REFUNDED`.
6. **`MEDIUM` — Offer participant limits enforced on pool creation** (`server/src/modules/pools/pool.controller.js`)
   - `createPool` now rejects pools whose `minParticipants` or `maxParticipants` violate the linked `Offer` bounds.
7. **`MEDIUM` — CORS & Mongoose error codes fixed** (`server/src/app.js`, `server/src/middleware/errorHandler.js`)
   - Disallowed CORS origins now return `403 CORS_BLOCKED` instead of `500`.
   - Mongoose `CastError` maps to `400 INVALID_ID`; Mongo duplicate key `11000` maps to `409 DUPLICATE_KEY`.
8. **`MEDIUM` — Prototype-pollution hardening** (`server/src/middleware/sanitize.js`)
   - Added `'prototype'` stripping alongside `$`, `.`, `__proto__`, and `constructor`.

---

## 1. Features Successfully Verified (Automated)

| Domain | Verified Capabilities |
|---|---|
| Authentication | Customer signup (forced `CUSTOMER` role), customer login, admin/super-admin portal separation, `bcryptjs` hashing, JWT validation, SHA-256 refresh-token rotation with **family revocation on replay**, logout, email verification, password reset (revokes active sessions), `AuditLog` entries |
| Authorization (RBAC) | Backend middleware independently blocks `CUSTOMER` from admin/catalog/offer-verify/order/analytics routes and blocks `ADMIN` from `SUPER_ADMIN` routes (`audit-logs`, `/users/:id/role`) |
| Multi-Category Catalog | Dedicated Zod + Mongoose validation for `eyewear`, `fashion`, and `movies` (including future `bookingExpiresAt`), plus extensible `extensibleAttributes` for future categories |
| Offers | Customer offers always enter `PENDING_REVIEW`, public feed hides non-verified offers, admin approve/reject records `verifiedBy` + `verifiedAt` + `AuditLog` |
| Pooling Engine | Unverified offer rejection, category mismatch check, offer min/max participant ceiling, duplicate join prevention, concurrent last-slot join race protection (`1` wins / `2` receive `409`), `OPEN -> FULL -> AWAITING_PAYMENT`, immutable `pricingSnapshot` on lock |
| Pricing Engine | Exact integer paise, largest-remainder reconciliation for odd paise splits (`33%`, 3-way splits, tax/shipping/fees), multi-quantity `1+1` unit expansion |
| Payments & Webhooks | Server-locked amounts, timing-safe HMAC-SHA256 verification on Checkout & raw-body webhooks, webhook amount/currency check, refund balance cap |
| Fulfillment | Master `Order` creation from `CONFIRMED` pool, separate `SHIPPING` vs `DIGITAL_TICKET` schemas, refusal to mark `TICKET_ISSUED` without `verifiedWithRetailer=true` + `bookingReference`, auto-completion |
| Admin & Notifications | Real aggregate overview metrics, `SUPER_ADMIN`-only role updates, complaint submission, notification read receipts |
| Build & Syntax | `node --check src/server.js src/app.js` passed; Vite production bundle (`424.72 kB`, gzip `121.48 kB`) passed |

---

## 2. Features Partially Implemented

- **`MEDIUM` — Checkout UI Trigger**: `PaymentsPage.jsx` displays payments/refunds, and backend `/payments/orders` + `/payments/verify` exist, but `SplitDetailsPage.jsx` does not yet render the live Razorpay Checkout modal button for `PAYMENT_PENDING` participants.
- **`MEDIUM` — Admin Fulfillment / Users / Complaints / Refunds UI**: Backend APIs exist for all modules, while the Admin frontend currently has dedicated pages for `Dashboard`, `Catalog`, and `Offers`. Dedicated tables for `Orders`, `Users`, `Complaints`, and `Refunds` remain to be built.
- **`MEDIUM` — Customer Address Book UI & Partial Order Cancellation Endpoint**: `Address` model exists; CRUD UI and `PATCH /api/v1/orders/items/:itemId/cancel` (partial cancellation inside a confirmed master order) are not yet wired.
- **`LOW` — Scheduled Pool Expiration Enqueueing**: BullMQ worker (`pool-expiration`) exists in `server/src/queues/workers.js`, but `createPool` does not yet enqueue delayed expiration jobs automatically when Redis is enabled.
- **`LOW` — Live Feed `maxBudgetPaise` Filtering**: Uses a heuristic pre-filter (`estimatedOriginalTotalPaise <= maxBudget * 10`) plus in-memory post-filtering, which can skew `pagination.total` on multi-page feeds.

---

## 3. Critical Bugs & Security Findings

| Severity | Finding | Status |
|---|---|---|
| **CRITICAL** | **No live environment / MongoDB Atlas replica-set verification executed yet.** `server/.env` and `client/.env` do not exist locally; all Phases 2–10 tests ran against in-memory Mongoose doubles rather than real MongoDB transactions. | Open (Deployment Blocker) |
| **CRITICAL** | **No live Razorpay test-mode payment or webhook delivery tested end-to-end.** | Open (Deployment Blocker) |
| **HIGH** | Production cookie `SameSite=Strict` would break Vercel ↔ Render auth. | **Fixed** (`COOKIE_SAMESITE`) |
| **HIGH** | Multi-quantity `1+1` / `BOGO` / `B2G1` bundled unit discount bug. | **Fixed** (`unitValuesPaise`) |
| **HIGH** | Webhook lacked captured `amount` / `currency` verification against DB order. | **Fixed** |
| **HIGH** | Public GET routes with admin extensions lacked `optionalAuth`. | **Fixed** |
| **MEDIUM** | Concurrent pools against the same product do not sum existing active `InventoryReservation` holds inside `validateProductEligibility` (only checking raw `product.stockQuantity`). | Open |
| **MEDIUM** | `npm install` reported 17 audit advisories across transitive dev dependencies (primarily legacy `jest`/test sub-deps); run `npm audit` review before CI enforcement. | Open |
| **MEDIUM** | Socket.IO `pool:subscribe` allows joining any valid ObjectId pool room without verifying auth/ownership (safe for public pools, risky if private participant data is later emitted). | Open |
| **MEDIUM** | Sequential partial refunds did not check cumulative total to set `REFUNDED`. | **Fixed** |
| **MEDIUM** | CORS error returned `500` instead of `403`. | **Fixed** |
| **LOW** | `pool.controller.js` `lockPool` skips persisting `LOCKED` directly to `AWAITING_PAYMENT` (still logged as `POOL_LOCKED` event). | Documented |
| **LOW** | `client` emits React Router v7 future-flag warnings during Vitest runs. | Documented |

---

## 4. Missing Production Configurations

1. **Backend (`server/.env` / Render env vars)**: `MONGODB_URI` (Atlas replica set), `CLIENT_ORIGIN` (exact Vercel production URL), `JWT_ACCESS_SECRET` (>= 32 chars), `JWT_REFRESH_SECRET` (>= 32 chars), `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CLOUDINARY_*`, `SMTP_*`, and optional `REDIS_ENABLED=true` + `REDIS_URL`.
2. **Frontend (`client/.env` / Vercel env vars)**: `VITE_API_BASE_URL` (Render URL ending in `/api/v1`), `VITE_SOCKET_URL` (Render origin), `VITE_BRAND_NAME=CoBuy`.
3. **Seed Data**: Run `seed:categories` and `seed:super-admin` once against production MongoDB Atlas.
4. **Error Monitoring / Alerting**: Add Sentry or structured log drain on Render and Vercel before public traffic.

---

## 5. Manual / Simulated Integrations

- **Retailer Order Placement & Movie Ticket Issuance**: Explicitly uses `adapterType: 'ADMIN_MANUAL'` in `order.controller.js`. Admins must place combined retailer orders externally and record `externalRetailerOrderRef` / `bookingReference` with `verifiedWithRetailer: true`. No automated Lenskart / fashion retailer / cinema ticketing API adapter is integrated yet.
- **Email Delivery**: Gracefully skips sending when SMTP env vars are unset.
- **Media Uploads**: Signed direct-upload endpoint is real, returning `503 CLOUDINARY_NOT_CONFIGURED` until Cloudinary credentials are provided.
- **BullMQ Background Workers**: Standby cleanly when `REDIS_ENABLED=false`.

---

## 6. Deployment Blockers (Must Complete Before Public Launch)

1. Provision MongoDB Atlas replica set and run real integration tests against it (including multi-document transaction rollback tests).
2. Configure Razorpay webhook URL (`https://<render-api>/api/v1/payments/webhook`) with matching `RAZORPAY_WEBHOOK_SECRET` and verify one live test-mode capture + refund end-to-end.
3. Wire Razorpay Checkout JS button into `SplitDetailsPage.jsx` for `PAYMENT_PENDING` participants.
4. Verify cross-origin HTTP-only cookie round-trip (`Vercel` → `Render`) in Chrome/Safari with `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true` (or colocate under a shared parent domain with `COOKIE_DOMAIN` + `SameSite=Lax` for optimal Safari ITP compatibility).
5. Enforce active `InventoryReservation` summation in `validateProductEligibility` before enabling high-concurrency limited-seat movie ticket pools.
6. Set up automated CI running `npm test`, `npm run build`, and `npm audit --omit=dev`.

---

## 7. Automated Test Summary (Post-Phase 13)

- **Backend (`npm run test:server`)**: `12/12` suites, `50/50` tests passed (including `audit_regression.test.js` and `phase13_staging.test.js`).
- **Frontend (`npm run test:client`)**: `7/7` suites, `12/12` tests passed (including `AdminPhase13Pages.test.jsx`).
- **Backend syntax (`npm run lint --workspace=server`)**: Passed.
- **Production build (`npm run build`)**: Passed (`dist/assets/index-G51nMJPx.js`, `441.85 kB`, gzip `124.34 kB`).

---

## 8. Phase 13 Staging Preparation & Verification Update

### Implemented in Phase 13 (Code & Automated Tests Verified)
1. **Inventory Reservation Concurrency (`server/src/modules/pools/pool.controller.js`)**:
   - `validateProductEligibility` now expires stale `RESERVED` holds (`expiresAt <= now`) and subtracts active `RESERVED` `InventoryReservation` quantities from `product.stockQuantity` before allowing pool creation or join.
2. **Partial Order Item Cancellation (`server/src/modules/orders/order.controller.js`, `order.routes.js`, `order.validators.js`)**:
   - Added `PATCH /api/v1/orders/items/:itemId/cancel` enforcing ownership (or admin), blocking cancellation after `SHIPPED`/`OUT_FOR_DELIVERY`/`DELIVERED`/`TICKET_ISSUED`/`CANCELLED`, transitioning `OrderItem`/`Fulfillment`/`PoolParticipant` to `CANCELLED`, updating `Order` (`PARTIALLY_CANCELLED` or `CANCELLED`), creating a deduplicated integer-paise `Refund` request from captured payments, and logging `AuditLog` (`ORDER_ITEM_CANCELLED`).
3. **Razorpay Checkout Modal (`client/src/pages/SplitDetailsPage.jsx`)**:
   - Loads `https://checkout.razorpay.com/v1/checkout.js` lazily on **Pay My Share** click for `PAYMENT_PENDING` participants, uses strictly the server-returned `amountPaise`, forwards Checkout signatures to `POST /api/v1/payments/verify`, and refreshes pool state from the backend rather than trusting frontend callbacks alone.
4. **Admin Dashboard Completion (`client/src/pages/`)**:
   - Implemented `AdminOrdersPage.jsx` (`/admin/orders`), `AdminUsersPage.jsx` (`/admin/users`), `AdminComplaintsPage.jsx` (`/admin/complaints`), and `AdminRefundsPage.jsx` (`/admin/refunds`), linked from `AdminDashboardPage.jsx` and guarded by `RequireAuth` + backend RBAC.
5. **Staging Probe CLI (`server/src/scripts/verifyStaging.js`)**:
   - Added `npm run verify:staging --workspace=server` to non-destructively verify env config, MongoDB Atlas replica-set status, real transaction execution, and Redis status without printing secrets.

### External Infrastructure Checks NOT Yet Executed in This Environment
Because no `server/.env`, `client/.env`, MongoDB Atlas URI, Razorpay test keys, Redis URL, Vercel URL, or Render URL exist locally in this workspace:
- **MongoDB Atlas replica-set multi-document transaction commit/rollback**: **NOT VERIFIED** (run `npm run verify:staging --workspace=server` once `MONGODB_URI` is configured).
- **Razorpay test-mode Checkout modal, webhook delivery, duplicate webhook replay, and live test refunds**: **NOT VERIFIED** (requires test-mode keys + public HTTPS webhook endpoint).
- **Vercel ↔ Render cross-origin cookie round-trip (`COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`)**: **NOT VERIFIED** (requires deployed staging URLs).

### Exact Steps for Controlled Staging Pilot
1. Provision a **MongoDB Atlas M0/M10 replica set** and copy `server/.env.example` → `server/.env` (plus configure Render env vars from `render.yaml`) with `CLIENT_ORIGIN=https://<your-vercel-staging-url>`, `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, strong `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` (>= 32 chars), and **Razorpay test-mode** keys (`rzp_test_...`).
2. Run `npm run verify:staging --workspace=server` and confirm `[OK] Real MongoDB multi-document transaction verified`.
3. Seed primary categories and initial Super Admin:
   - `npm run seed:categories --workspace=server`
   - `SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... npm run seed:super-admin --workspace=server`
4. Deploy `client/` to Vercel with `VITE_API_BASE_URL=https://<render-api>/api/v1` and `VITE_SOCKET_URL=https://<render-api>`, then verify signup, login, refresh rotation on page reload, logout, and blocked CORS from an unapproved origin.
5. Point Razorpay test-mode webhook to `https://<render-api>/api/v1/payments/webhook` (`payment.captured`, `payment.failed`) and complete one end-to-end pool lifecycle: Create → Join → Lock → Pay (test card) → Webhook → Master Order → Partial Item Cancel → Refund.
6. Only after all 5 checks pass against staging should you promote to controlled production traffic.

---

## 9. Phase 14 Staging Deployment Inspection & Status

### Deployment Config Inspection Results
- **Git status**: `.git` is **not initialized** yet in this workspace.
- **Secrets scan**: **PASS** — Zero `.env`, `.pem`, `.key`, `.crt`, `rzp_live_`, `sk_live_`, or populated `mongodb+srv://` credentials found in source code.
- **Config defects fixed during Phase 14 inspection**:
  1. **`render.yaml`**: Switched `buildCommand` to `npm install --omit=dev`, pinned `NODE_VERSION: "20"`, added `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `SMTP_PORT`, and `SMTP_FROM`.
  2. **Root `vercel.json` added**: Monorepo builds from repo root (`.`) running `npm run build` and outputting `client/dist` so `@cobuy/shared` resolves cleanly, plus security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) and SPA rewrites.
  3. **`.nvmrc` added (`20`)** to keep local/Render/Vercel Node versions aligned.
  4. **`server/src/config/env.js`**: `assertProductionConfig()` now additionally enforces `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET` and requires `RAZORPAY_WEBHOOK_SECRET` whenever Razorpay keys are configured.

### Live Deployment & E2E Verification Status (Honest — No Fabricated Results)
| Step | Status | Reason / Required Action |
|---|---|---|
| Deployed Frontend URL (Vercel) | **VERIFIED LIVE** | `https://cobuy-five.vercel.app` (`200`, `nosniff`, `DENY`, SPA routes `200`) |
| Deployed Backend URL (Render) | **VERIFIED LIVE** | `https://cobuy-api.onrender.com` (`200`, `phase: 11`, `production`, `mongodb: connected`) |
| MongoDB Atlas Replica-Set & Transaction Verification | **VERIFIED LIVE** | Connected to `atlas-9ul922-shard-0`; commit + rollback (`ROLLBACK_VERIFIED: true`), `READY_HTTP: 200`, `categories: eyewear,fashion,movies` seeded |
| Cross-Origin Auth & Cookie Verification (Vercel ↔ Render) | **VERIFIED LIVE** | `OPTIONS` preflight `204` (`ACAO: https://cobuy-five.vercel.app`, `ACAC: true`); blocked evil origin `403`; live Chrome `GET /api/v1/auth/me` returned `200` with persisted HTTP-only cookie session! |
| Razorpay Test-Mode Checkout, Webhook, Replay & Refund | **PARTIAL / OPEN** | Forged webhook signature verified returning `400` live; live `rzp_test_*` Checkout capture + real webhook delivery + refund NOT yet configured |
| Full 12-Step E2E Customer Journey | **OPEN** | Requires Razorpay test-mode keys + webhook registered against `https://cobuy-api.onrender.com/api/v1/payments/webhook` |

### Exact Manual Actions Required to Execute Staging Deployment
1. **Initialize Git & push to GitHub** (do NOT commit `.env` files):
   ```powershell
   git init
   git add .
   git status   # confirm server/.env and client/.env are NOT listed
   git commit -m "CoBuy Phases 1-14 staging-ready release"
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```
2. **Provision MongoDB Atlas (replica set)** — M0/M10 cluster, create a scoped DB user, allow Render egress IPs (or temporary staging IP access), copy URI into `server/.env` and Render env vars.
3. **Run local Atlas transaction probe & seeders**:
   ```powershell
   npm run verify:staging --workspace=server
   npm run seed:categories --workspace=server
   $env:SUPER_ADMIN_EMAIL="admin@yourdomain.com"
   $env:SUPER_ADMIN_PASSWORD="<strong-12+-char-password>"
   npm run seed:super-admin --workspace=server
   ```
4. **Deploy Backend on Render** using root [render.yaml](file:///c:/Users/MAHENDRA%20MALAPATI/OneDrive/Desktop/CoBuy/render.yaml):
   - Populate `MONGODB_URI`, `CLIENT_ORIGIN` (exact Vercel staging URL, no trailing slash), `RAZORPAY_KEY_ID` (`rzp_test_...`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and optional `CLOUDINARY_*` / `SMTP_*` / `REDIS_URL`.
   - Confirm `GET https://<render-url>/api/v1/health/ready` returns `200`.
5. **Deploy Frontend on Vercel** from repo root (`.`) using root [vercel.json](file:///c:/Users/MAHENDRA%20MALAPATI/OneDrive/Desktop/CoBuy/vercel.json):
   - Set `VITE_API_BASE_URL=https://<render-url>/api/v1`, `VITE_SOCKET_URL=https://<render-url>`, `VITE_BRAND_NAME=CoBuy`.
6. **Configure Razorpay Test-Mode Webhook** pointing to `https://<render-url>/api/v1/payments/webhook` subscribed to `payment.captured` and `payment.failed` with the matching `RAZORPAY_WEBHOOK_SECRET`.
7. **Execute the 12-Step Customer Journey** in staging (Customer A creates pool → Customer B joins → Lock → Both pay with Razorpay test card → Confirm webhooks → Admin creates master order → One cancels eligible item → Refund processed & reconciled → Admin verifies pool/order/participants/refund).

### Public-Launch Blockers (Remain Open Until Staging Passes)
- Live MongoDB Atlas replica-set transaction commit & rollback evidence.
- Live Razorpay test-mode capture, duplicate webhook replay, amount mismatch, and sequential partial refund evidence.
- Live Vercel ↔ Render cross-origin cookie persistence & rejected CORS verification (especially Safari/Chrome).
- Retailer order placement & movie ticket issuance remain `ADMIN_MANUAL`.

---

## Complete Cancellation & Refund System (Added 2027-01-02)

### Implemented Capabilities
- **Shared Enums** (`shared/src/constants.js`): `CANCELLATION_TARGET_TYPES`, `CANCELLATION_STATUSES`, `CANCELLATION_REASONS`.
- **Database Models**:
  - `server/src/models/CancellationRequest.js` (immutable pricing snapshot in integer paise, manual review flags, retailer verification fields, sparse unique `idempotencyKey`, audit fields).
  - `server/src/models/Refund.js` extended with `cancellationRequestId`, `nonRefundableFeePaise`, `failureReason`, `retryCount`, `lastAttemptAt`, `webhookVerified`, and `idempotencyKey`.
- **Centralized Policy & Refund Engine** (`server/src/services/cancellation.service.js`):
  - `calculateRefundBreakdown`: exact integer-paise calculation clamping non-refundable fees and remaining captured balance (discounts, taxes, shipping, platform fees).
  - `evaluatePoolCancellationEligibility`: `OPEN`/`FULL` allowed; `LOCKED` blocked for customers (`409 POOL_LOCKED_CANCELLATION_BLOCKED`); `AWAITING_PAYMENT` cancels pending attempts or routes captured payments to manual review; `CONFIRMED`/`IN_FULFILLMENT` require controlled cancellation; `COMPLETED`/`CANCELLED`/`EXPIRED` blocked.
  - `evaluateOrderItemCancellationEligibility` & `evaluateOrderCancellationEligibility`: `SHIPPED`/`OUT_FOR_DELIVERY` blocked (`409 ITEM_SHIPPED_NOT_CANCELLABLE`); `DELIVERED` routed to return policy (`409 USE_RETURN_POLICY`); `TICKET_ISSUED` requires manual review under cinema/provider policy; `RETAILER_CONFIRMED`/`PROCESSING`/`PACKED` require retailer cancellation verification before approval/refund.
- **API Endpoints (extended existing routers without duplicates)**:
  - `GET /api/v1/pools/:id/cancellation-eligibility`
  - `POST /api/v1/pools/:id/cancel` (enforces lifecycle rules, cancels uncaptured pending payments, releases `InventoryReservation`, routes paid/confirmed splits to `202` `CancellationRequest`)
  - `POST /api/v1/pools/:id/leave-match` & `POST /api/v1/pools/:id/leave` & `DELETE /api/v1/pools/:id`
  - `GET /api/v1/orders/cancellations/my`
  - `GET /api/v1/orders/items/:itemId/cancellation-eligibility`
  - `PATCH /api/v1/orders/items/:itemId/cancel` (idempotent, `200` direct cancel or `202` manual review)
  - `GET /api/v1/orders/:id/cancellation-eligibility`
  - `POST /api/v1/orders/:id/cancel` (full order cancellation when all active owned items are eligible)
  - `POST /api/v1/payments/webhook` (extended with HMAC-verified, idempotent `refund.created`, `refund.processed`, `refund.failed` + amount mismatch rejection)
  - `POST /api/v1/payments/refunds/:refundId/retry` (safe retry for `FAILED` refunds)
  - `GET /api/v1/admin/cancellations` & `PATCH /api/v1/admin/cancellations/:id/review` (enforces `retailerCancellationVerified` + `retailerCancellationRef` when required; creates `REQUESTED` refund, never marks `COMPLETED` without Razorpay confirmation)
- **Notifications**: `CANCELLATION_REQUESTED`, `CANCELLATION_APPROVED`, `CANCELLATION_REJECTED`, `POOL_CANCELLED`, `ORDER_CANCELLED`, `REFUND_INITIATED`, `REFUND_COMPLETED`, `REFUND_FAILED`.
- **Frontend UI**:
  - `client/src/components/cancellation/CancellationModal.jsx` (reason selector, refund preview in INR with non-refundable fee breakdown, policy notice).
  - `client/src/pages/OrdersPage.jsx` (`Cancel Item`, `Cancel Order`, disabled/policy messaging for `SHIPPED`/`DELIVERED`, cancellation & refund history).
  - `client/src/pages/AdminRefundsPage.jsx` (cancellation review queue with mandatory retailer verification checkbox/ref, failed refund `Retry Refund` button).

### Verification Results (Automated)
- `npm run test:server`: **20/20 suites passed (76/76 tests)** (including `cancellation_system.test.js` and updated `phase13_staging.test.js`).
- `npm run test:client`: **11/11 files passed (19/19 tests)** (including `OrdersCancellation.test.jsx` and `SplitCancelModal.test.jsx`).
- `npm run lint --workspace=server`: **Passed** (`node --check src/server.js src/app.js`).
- `npm run build`: **Passed** (`dist/assets/index-IpCEGR_u.js`, `532.27 kB`, gzip `149.06 kB`).

### Outstanding External Blockers (Not Claimed as Live-Verified)
- Live Razorpay test-mode keys & refund webhook (`refund.created` / `refund.processed` / `refund.failed`) are not yet configured on Render (`razorpay.configured: false`).
- Retailer order/ticket cancellation verification remains `ADMIN_MANUAL` until authorized retailer APIs are integrated.
