# Daily Expense Manager — Backend API

Production-ready Node.js + Express + TypeScript backend for the **Daily Expense Manager** React Native app. Uses the **exact same Firebase Firestore collection paths** (`users/{userId}/transaction_modes` and `users/{userId}/transactions`) with an isolated Firebase provider ready for future API key / Secret Manager controls.

## Features Implemented

- **Authentication & JWT Security**
  - Short-lived access JWTs (`15m`, HS256, `iss`/`aud`/`jti`/`sub`).
  - Rotating refresh JWTs (`30d`) stored hashed (SHA-256) with **reuse detection** (replaying a revoked token revokes the entire token family).
  - `/api/v1/auth/firebase-exchange` bridge so the React Native app can sign in with Firebase Auth and exchange its ID token for backend JWTs.
  - Generic forgot-password response (prevents email enumeration).
- **Server-Side Financial Calculations** (decimal-safe integer minor-unit math — no floating-point drift)
  - Atomic balance updates on transaction create / update / delete (including changing accounts or flipping `in`/`out`).
  - Atomic account transfers (linked outgoing + incoming entries with `isExcluded: true` and shared `transferId`).
  - Automatic `currentBalance` adjustment when `initialBalance` changes, plus `/modes/:id/recalculate` and `/modes/recalculate-all`.
  - Real Dashboard summary (net balance, excluded balance, monthly income/expense/net, real month-over-month delta %, real 7-day vs previous 7-day spending insight).
  - Monthly spending limit checks returning `spend_limit_warning` (≥90%) and `spend_limit_exceeded` (≥100%) alerts.
  - Analysis endpoint (`weekly`, `rolling7`, `monthly`, `yearly`, `custom`, `tzOffsetMinutes`, `fillGaps`, breakdowns by mode, date/week/month, and category, savings rate, avg daily expense).
  - Account Insights (current month vs previous month spend per account + top account).
  - Frequent Notes suggestions.
- **Lazy Loading, Pagination & Chunking**
  - Stable opaque base64url cursor pagination (`sortValue + id`) for transactions (with optional `groupByDate=true` sections).
  - Offset pagination + search for accounts.
  - Chunked Firestore `WriteBatch` operations (`SYNC_CHUNK_SIZE`, safely under Firestore's 500-op limit).
  - Chunked delta sync (`pull`, `push` with last-write-wins conflict detection + tombstones, `bidirectional`).
  - Chunked bulk transaction creation (`/transactions/bulk`) with per-item error isolation & balance recalculation.
  - Chunked streaming exports (`/export/transactions?format=csv|json`) with CSV formula-injection neutralization.
- **Caching & Performance**
  - Bounded LRU + TTL cache with singleflight request coalescing (prevents cache stampede) and automatic per-user invalidation on writes.
  - Conditional HTTP `ETag` / `If-None-Match` (`304 Not Modified`) on read endpoints.
  - gzip/deflate compression and request timeout protection.
- **Security & Validation**
  - `helmet` security headers, strict `cors` allowlist, body size limits (`1mb` default, `2mb` sync/bulk).
  - Tiered rate limiting (global, auth brute-force, write, sync/bulk/export, analysis) with standard `RateLimit-*` headers.
  - Strict Zod schemas (`.strict()` rejects unknown fields, safe Firestore doc ID regex blocks path traversal / reserved `__*__` names).
  - `Idempotency-Key` header support on POST create/transfer/bulk routes to prevent duplicate debits on mobile retries.
  - Structured `pino` logging with sensitive field redaction and `X-Request-Id` correlation IDs.
  - Strict JWT `sub` user scoping on every query (no IDOR).

## Quick Start

```bash
cd daily-expense-manager-backend
cp .env.example .env
npm install
npm run dev
```

For local development or automated tests without Firebase credentials, `.env.example` defaults to `DATA_STORE=memory`. In production (`NODE_ENV=production`), `DATA_STORE=firebase` and strong unique JWT secrets are strictly enforced on startup.

## Scripts

- `npm run dev` — Start dev server with hot reload (`tsx watch`)
- `npm run build` — Compile TypeScript to `dist/`
- `npm start` — Run compiled production server (`node dist/server.js`)
- `npm run typecheck` — Strict TypeScript check
- `npm test` — Run integration test suite (`node:test` + native `fetch`)

## Connecting to Firebase Later (Secure Key Management)

All Firebase initialization is isolated in [src/config/firebaseProvider.ts](./src/config/firebaseProvider.ts):

- Set `DATA_STORE=firebase`.
- Provide service account credentials via `FIREBASE_SERVICE_ACCOUNT_PATH` OR `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` (never commit keys to git!).
- Set `FIREBASE_WEB_API_KEY` (server-side only) if you want `/auth/login` and `/auth/forgot-password` to talk to Firebase Auth REST API.
- Later, plug Google Secret Manager / KMS / App Check directly inside `firebaseProvider.ts` without modifying any services or routes.

## API Endpoints (`/api/v1`)

| Group | Method | Path | Notes |
| --- | --- | --- | --- |
| Health | `GET` | `/health/live`, `/health/ready` | Probes (unthrottled) |
| Auth | `POST` | `/auth/register`, `/auth/login`, `/auth/firebase-exchange` | Strict rate limit |
| Auth | `POST` | `/auth/refresh`, `/auth/forgot-password` | Token rotation & reuse detection |
| Auth | `POST` | `/auth/logout`, `/auth/logout-all` | Auth required |
| Auth | `GET/PATCH/DELETE` | `/auth/me` | Profile & account deletion |
| Dashboard | `GET` | `/dashboard` | Hero balance, monthly summary, insight, recent, alerts (`ETag`) |
| Accounts | `GET/POST` | `/modes` | Search, pagination, optional `?includeSpending=true` |
| Accounts | `GET/PATCH/DELETE` | `/modes/:id` | CRUD with `initialBalance` delta handling |
| Accounts | `GET` | `/modes/:id/monthly-spending` | Spend limit progress |
| Accounts | `POST` | `/modes/:id/recalculate`, `/modes/recalculate-all` | Rebuild balances from ledger |
| Transactions | `GET/POST` | `/transactions` | Filters, search, cursor lazy load, `?groupByDate=true`, `Idempotency-Key` |
| Transactions | `GET/PATCH/DELETE` | `/transactions/:id` | Atomic balance update/revert |
| Transactions | `POST` | `/transactions/transfer` | Atomic paired transfer (`isExcluded: true`) |
| Transactions | `POST` | `/transactions/bulk` | Chunked bulk create/upsert |
| Transactions | `GET` | `/transactions/frequent-notes` | Suggestions by frequency |
| Analysis | `GET` | `/analysis` | Charts & breakdowns (`weekly|rolling7|monthly|yearly|custom`) |
| Analysis | `GET` | `/analysis/account-insights` | Current vs previous month per account |
| Sync | `GET` | `/sync/pull` | Delta pull + cursor chunking + tombstones |
| Sync | `POST` | `/sync/push`, `/sync/bidirectional` | Chunked push + LWW conflict detection |
| Export | `GET` | `/export/transactions?format=csv\|json` | Chunked streaming export |
