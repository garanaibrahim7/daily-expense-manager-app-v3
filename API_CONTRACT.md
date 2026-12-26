# Daily Expense Manager — Frontend Integration & Exact API Contract

This document answers every integration question for connecting the React Native (Expo) app to `daily-expense-manager-backend`. All request/response schemas match the backend's strict Zod validators (`src/validators/*.ts`) exactly.

---

## Answers to Integration Questions

### 1. Exact Backend API Request/Response Schemas
- **Option selected: 1 — Exact contract provided below.** Every request body uses Zod `.strict()`, so **do not send extra/unknown keys** (including `undefined` stripped cleanly, no `synced` flag on regular CRUD endpoints, no extra client metadata).
- Complete schemas, headers, query params, and response envelopes are documented in [API Contract](#api-contract) below.

### 2. Which Auth Flow Is Used?
- **Option selected: 1 (Backend email/password auth + token refresh)** — *with optional Option 3 support if needed later.*
  - Primary flow: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`.
  - Backend also exposes `POST /api/v1/auth/firebase-exchange` (exchanges a Firebase Auth ID token for backend JWTs when `DATA_STORE=firebase`).
- **Token lifecycle (critical):**
  - `accessToken`: short-lived JWT (`15m`), sent as `Authorization: Bearer <accessToken>`.
  - `refreshToken`: rotating JWT (`30d`). Store securely (e.g., `expo-secure-store` or secure storage).
  - On `401` with `error.code === "TOKEN_EXPIRED"`, call `POST /api/v1/auth/refresh` once (use a single-flight lock so concurrent requests don't race!), **replace BOTH `accessToken` and `refreshToken`** with the new pair.
  - **Reuse detection warning:** Replaying an already-rotated `refreshToken` triggers `TOKEN_REUSE_DETECTED` and revokes the entire token family, forcing re-login. Never retry a failed refresh with the same old token.

### 3. How Should the Backend API Base URL Be Configured?
- **Option selected: 1 — `EXPO_PUBLIC_API_URL` env var with local dev fallback.**
  - Base URL includes the API prefix `/api/v1` (except health probes at `/health/live` and `/health/ready`).
  - Recommended resolver:
    ```ts
    import { Platform } from 'react-native';

    const DEFAULT_DEV_API_URL =
      Platform.OS === 'android'
        ? 'http://10.0.2.2:4000/api/v1'
        : 'http://localhost:4000/api/v1';

    export const API_BASE_URL =
      (process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '')) || DEFAULT_DEV_API_URL;
    ```
  - Note: For physical devices on LAN, set `EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:4000/api/v1` in `.env`. In production, set it to your deployed HTTPS URL.

### 4. Which Backend Features Should Be Exposed in the UI?
- **Option selected: 1 — Full backend integration.**
  - Replace local store & client-side calculations with the backend API.
  - Expose:
    - Auth (register, login, forgot password, profile update with `themePreference` & `currency`, logout, logout-all)
    - Dashboard (`/dashboard` — real balance, excluded balance, monthly delta %, week-over-week insight, limit alerts, recent transactions)
    - Accounts (`/modes` — CRUD, search, monthly spending progress, recalculate single / all)
    - Transactions (`/transactions` — cursor lazy loading, filters, search, `groupByDate=true`, atomic CRUD)
    - Transfers (`/transactions/transfer` — atomic paired transfer)
    - Frequent Notes (`/transactions/frequent-notes`)
    - Analysis & Account Insights (`/analysis`, `/analysis/account-insights`)
    - Spend Limit Alerts (returned on `POST/PATCH /transactions` and in `/dashboard`)
    - Export CSV / JSON (`/export/transactions?format=csv|json`)
    - Sync (`/sync/pull`, `/sync/push`, `/sync/bidirectional`) if keeping offline-first SQLite sync.

---

## Global Conventions

### Headers
| Header | Required | Description |
| --- | --- | --- |
| `Content-Type` | On JSON bodies | `application/json` |
| `Authorization` | Protected routes | `Bearer <accessToken>` |
| `Idempotency-Key` | Optional (recommended on POST create/transfer/bulk) | `8–128` chars matching `/^[a-zA-Z0-9._:-]{8,128}$/`. Prevents double debits on retries. Replayed responses include `X-Idempotent-Replay: true`. |
| `If-None-Match` | Optional on GET | Pass previous `ETag` to receive `304 Not Modified`. |
| `X-Request-Id` | Optional | Correlation ID (`8–128` chars matching `/^[a-zA-Z0-9._-]{8,128}$/`). Always echoed in response. |

### Response Envelopes

**Success:**
```json
{
  "success": true,
  "data": { },
  "meta": { }
}
```
`meta` is optional; for paginated endpoints it contains:
```json
{
  "pagination": {
    "limit": 20,
    "count": 20,
    "hasMore": true,
    "nextCursor": "eyJ2IjoxNzY...",
    "totalCount": 120
  }
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "path": "amount", "message": "Amount must be greater than 0", "code": "too_small" }
    ],
    "requestId": "req_..."
  }
}
```

Common error codes: `VALIDATION_ERROR` (400), `INVALID_JSON` (400), `INVALID_CURSOR` (400), `INVALID_IDEMPOTENCY_KEY` (400), `SAME_ACCOUNT_TRANSFER` (400), `MISSING_AUTH_HEADER` (401), `INVALID_AUTH_HEADER` (401), `TOKEN_EXPIRED` (401), `INVALID_TOKEN` (401), `REFRESH_TOKEN_EXPIRED` (401), `INVALID_REFRESH_TOKEN` (401), `TOKEN_REUSE_DETECTED` (401), `INVALID_CREDENTIALS` (401), `INVALID_FIREBASE_TOKEN` (401), `ROUTE_NOT_FOUND` (404), `MODE_NOT_FOUND` (404), `TRANSACTION_NOT_FOUND` (404), `SOURCE_MODE_NOT_FOUND` (404), `TARGET_MODE_NOT_FOUND` (404), `EMAIL_IN_USE` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429), `SERVICE_UNAVAILABLE` (503), `REQUEST_TIMEOUT` (503).

### Common Field Constraints
- **`safeId`**: string, length `1–128`, regex `/^[a-zA-Z0-9_-]{1,128}$/`, cannot both start and end with `__`.
- **`hexColor`**: regex `/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/`.
- **`positiveMoney`**: finite number `> 0` and `<= 999999999999.99`.
- **`nonNegativeMoney`**: finite number `>= 0` and `<= 999999999999.99`.
- **`signedMoney`**: finite number between `-999999999999.99` and `999999999999.99`.
- **`timestampMs`**: integer ms epoch, `0 <= ts <= 4102444800000`.
- **`tzOffsetMinutes`**: integer `-840` to `840` (JS `new Date().getTimezoneOffset()` convention, e.g., IST UTC+5:30 = `-330`). Default `0`.
- **`currency`**: 3-letter ISO code (auto-uppercased, e.g. `"INR"`).
- **`booleanQuery`**: accepts `true`, `false`, `"true"`, `"false"`, `"1"`, `"0"`.

### Core Domain Types
```ts
type TransactionType = 'in' | 'out';
type ThemePreference = 'light' | 'dark' | 'system';

interface UserProfile {
  id: string;
  email: string;
  displayName: string | null;
  currency: string;
  themePreference: ThemePreference;
  createdAt: number;
  updatedAt: number;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string; // e.g. "15m"
}

interface MonthlySpendingInfo {
  year: number;
  month: number; // 1..12
  spent: number;
  limit: number;
  remaining: number | null;
  percentUsed: number | null;
  status: 'ok' | 'warning' | 'exceeded' | 'no_limit';
}

interface TransactionMode {
  id: string;
  name: string;
  initialBalance: number;
  currentBalance: number;
  color: string;
  icon: string;
  createdAt: number;
  updatedAt: number;
  synced: boolean;
  spendLimit: number;
  isExcludedFromTotal: boolean;
  monthlySpending?: MonthlySpendingInfo; // present when includeSpending=true or in /dashboard
}

interface Transaction {
  id: string;
  modeId: string;
  amount: number;
  type: TransactionType;
  category: string | null;
  note: string | null;
  date: number;
  createdAt: number;
  updatedAt: number;
  synced: boolean;
  isExcluded: boolean;
  transferId: string | null;
  transferRole: 'source' | 'target' | null;
}

interface SpendLimitAlert {
  type: 'spend_limit_warning' | 'spend_limit_exceeded';
  modeId: string;
  modeName: string;
  year: number;
  month: number;
  spent: number;
  limit: number;
  remaining: number;
  percentUsed: number;
  message: string;
}
```

---

## API Contract

### Health (no auth, no `/api/v1` prefix, unthrottled)
- **`GET /health`** / **`GET /health/live`**
  - `200`: `{ success: true, data: { status: "ok", service: string, uptimeSeconds: number, timestamp: number } }`
- **`GET /health/ready`**
  - `200` (or `503`): `{ success: true, data: { status: "ready" | "degraded", store: "memory" | "firebase", database: "connected" | "unreachable", cache?: CacheStats, timestamp: number } }`

---

### Auth (`/api/v1/auth`)

#### `POST /auth/register` (public, strict rate limit)
- Body (`.strict()`):
  ```ts
  {
    email: string;        // valid email, max 254
    password: string;     // min 8, max 128
    displayName?: string; // 1..80
    currency?: string;    // 3-letter ISO code (default "INR")
  }
  ```
- `201`: `{ success: true, data: { user: UserProfile, tokens: AuthTokens } }`

#### `POST /auth/login` (public, strict rate limit)
- Body (`.strict()`): `{ email: string, password: string }`
- `200`: `{ success: true, data: { user: UserProfile, tokens: AuthTokens } }`

#### `POST /auth/firebase-exchange` (public, strict rate limit, requires `DATA_STORE=firebase`)
- Body (`.strict()`): `{ idToken: string }` (length `20..4096`)
- `200`: `{ success: true, data: { user: UserProfile, tokens: AuthTokens } }`

#### `POST /auth/refresh` (public, strict rate limit)
- Body (`.strict()`): `{ refreshToken: string }` (length `20..4096`)
- `200`: `{ success: true, data: { tokens: AuthTokens } }`

#### `POST /auth/forgot-password` (public, strict rate limit)
- Body (`.strict()`): `{ email: string }`
- `200`: `{ success: true, data: { message: string } }` *(always generic to prevent email enumeration)*

#### `POST /auth/logout` (auth required)
- Body (`.strict()`): `{ refreshToken?: string }` *(if omitted, revokes all sessions)*
- `200`: `{ success: true, data: { message: "Logged out successfully" } }`

#### `POST /auth/logout-all` (auth required)
- `200`: `{ success: true, data: { message: "Logged out from all devices" } }`

#### `GET /auth/me` (auth required)
- `200`: `{ success: true, data: UserProfile }`

#### `PATCH /auth/me` (auth required, at least 1 field)
- Body (`.strict()`):
  ```ts
  {
    displayName?: string | null; // 1..80 or null
    currency?: string;           // 3-letter ISO code
    themePreference?: 'light' | 'dark' | 'system';
  }
  ```
- `200`: `{ success: true, data: UserProfile }`

#### `DELETE /auth/me` (auth required)
- `200`: `{ success: true, data: { message: "Account and associated data deleted" } }`

---

### Dashboard (`/api/v1/dashboard`, auth required, `ETag`)

#### `GET /dashboard`
- Query:
  - `recentLimit?: number` (`1..25`, default `5`)
  - `accountPreviewLimit?: number` (`1..25`, default `5`)
  - `tzOffsetMinutes?: number` (`-840..840`, default `0`)
- `200`:
  ```ts
  {
    success: true,
    data: {
      totalBalance: number;
      totalExcludedBalance: number;
      accountCount: number;
      monthlySummary: {
        income: number;
        expense: number;
        net: number;
        previousNet: number;
        previousExpense: number;
        deltaPercent: number;
        expenseDeltaPercent: number;
        transactionCount: number;
      };
      spendingInsight: {
        currentWeekExpense: number;
        previousWeekExpense: number;
        diff: number;
        percentChange: number;
        direction: 'up' | 'down' | 'flat';
        message: string;
        progressPercent: number; // 0..100
      };
      accounts: TransactionMode[]; // includes monthlySpending
      recentTransactions: Array<Transaction & { modeName: string | null; modeColor: string | null }>;
      alerts: SpendLimitAlert[];
      generatedAt: number;
    }
  }
  ```

---

### Accounts / Modes (`/api/v1/modes`, auth required)

#### `GET /modes` (`ETag`)
- Query:
  - `search?: string` (max `80`)
  - `includeExcluded?: boolean`
  - `includeSpending?: boolean` (default `false`)
  - `tzOffsetMinutes?: number` (default `0`)
  - `offset?: number` (default `0`)
  - `limit?: number` (`1..100`, default `50`)
- `200`: `{ success: true, data: TransactionMode[], meta: { pagination } }`

#### `POST /modes` (supports `Idempotency-Key`)
- Body (`.strict()`):
  ```ts
  {
    id?: string;                  // safeId, optional
    name: string;                 // 1..80
    initialBalance: number;       // signedMoney
    color?: string;               // hexColor, default "#10b981"
    icon?: string;                // 1..40, default "wallet"
    spendLimit?: number;          // nonNegativeMoney, default 0
    isExcludedFromTotal?: boolean;// default false
  }
  ```
- `201`: `{ success: true, data: TransactionMode }`

#### `GET /modes/:id` (`ETag`)
- Params: `id` (`safeId`)
- Optional query: `includeSpending?: boolean`, `tzOffsetMinutes?: number`
- `200`: `{ success: true, data: TransactionMode }`

#### `PATCH /modes/:id` (at least 1 field)
- Body (`.strict()`):
  ```ts
  {
    name?: string;
    initialBalance?: number;
    currentBalance?: number;
    color?: string;
    icon?: string;
    spendLimit?: number;
    isExcludedFromTotal?: boolean;
    adjustBalanceForInitialDelta?: boolean; // default true on server
  }
  ```
- `200`: `{ success: true, data: TransactionMode }`

#### `DELETE /modes/:id`
- `200`: `{ success: true, data: { id: string, deleted: true } }`

#### `GET /modes/:id/monthly-spending` (`ETag`)
- Query: `year?: number` (`2000..2100`), `month?: number` (`1..12`), `tzOffsetMinutes?: number`
- `200`: `{ success: true, data: { modeId: string, modeName: string } & MonthlySpendingInfo }`

#### `POST /modes/:id/recalculate`
- `200`: `{ success: true, data: { mode: TransactionMode, previousBalance: number, recalculatedBalance: number, corrected: boolean } }`

#### `POST /modes/recalculate-all`
- `200`:
  ```ts
  {
    success: true,
    data: {
      checked: number;
      corrected: number;
      results: Array<{
        modeId: string;
        modeName: string;
        previousBalance: number;
        recalculatedBalance: number;
        corrected: boolean;
      }>;
    }
  }
  ```

---

### Transactions (`/api/v1/transactions`, auth required)

#### `GET /transactions` (`ETag`)
- Query:
  - `modeId?: string` (`safeId`)
  - `modeIds?: string` (comma-separated `safeId`s, max 50)
  - `type?: 'in' | 'out'`
  - `category?: string` (max `60`)
  - `search?: string` (max `120` — matches `note`, `category`, or `amount`)
  - `startDate?: number` (ms epoch)
  - `endDate?: number` (ms epoch)
  - `includeExcluded?: boolean`
  - `sort?: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'` (default `'date_desc'`)
  - `cursor?: string` (opaque base64url from previous `meta.pagination.nextCursor`)
  - `limit?: number` (`1..100`, default `20`)
  - `groupByDate?: boolean` (default `false`)
  - `tzOffsetMinutes?: number` (default `0`)
- `200`:
  - When `groupByDate=false`: `{ success: true, data: Transaction[], meta: { pagination } }`
  - When `groupByDate=true`:
    ```ts
    {
      success: true,
      data: {
        items: Transaction[];
        sections: Array<{
          date: string; // "YYYY-MM-DD"
          dayIncome: number;
          dayExpense: number;
          net: number;
          items: Transaction[];
        }>;
      },
      meta: { pagination }
    }
    ```

#### `POST /transactions` (supports `Idempotency-Key`)
- Body (`.strict()`):
  ```ts
  {
    id?: string;              // safeId
    modeId: string;           // safeId
    amount: number;           // positiveMoney (> 0)
    type: 'in' | 'out';
    category?: string | null; // max 60
    note?: string | null;     // max 300
    date?: number;            // timestampMs (default now)
    isExcluded?: boolean;     // default false
    tzOffsetMinutes?: number; // -840..840
  }
  ```
- `201`: `{ success: true, data: { transaction: Transaction, updatedMode: TransactionMode, alerts: SpendLimitAlert[] } }`

#### `GET /transactions/:id` (`ETag`)
- `200`: `{ success: true, data: Transaction }`

#### `PATCH /transactions/:id` (at least 1 field)
- Body (`.strict()`): any subset of `{ modeId, amount, type, category, note, date, isExcluded, tzOffsetMinutes }`
- `200`: `{ success: true, data: { transaction: Transaction, updatedModes: TransactionMode[], alerts: SpendLimitAlert[] } }`

#### `DELETE /transactions/:id`
- `200`: `{ success: true, data: { deleted: Transaction, updatedMode: TransactionMode | null } }`

#### `POST /transactions/transfer` (supports `Idempotency-Key`)
- Body (`.strict()`):
  ```ts
  {
    sourceModeId: string; // safeId (must differ from targetModeId)
    targetModeId: string; // safeId
    amount: number;       // positiveMoney (> 0)
    note?: string | null; // max 200
    date?: number;        // timestampMs (default now)
  }
  ```
- `201`: `{ success: true, data: { outgoing: Transaction, incoming: Transaction, sourceMode: TransactionMode, targetMode: TransactionMode } }`

#### `POST /transactions/bulk` (supports `Idempotency-Key`, body limit `2mb`, max `1000` items)
- Body (`.strict()`):
  ```ts
  {
    items: Array<{
      id?: string;
      modeId: string;
      amount: number;
      type: 'in' | 'out';
      category?: string | null;
      note?: string | null;
      date?: number;
      isExcluded?: boolean;
    }>;
  }
  ```
- `200`: `{ success: true, data: { total, succeeded, failed, chunksProcessed, errors: Array<{ index, id?, message }>, recalculatedModeIds: string[] } }`

#### `GET /transactions/frequent-notes` (`ETag`)
- Query: `minCount?: number` (`1..500`, default `2`), `limit?: number` (`1..25`, default `5`)
- `200`: `{ success: true, data: Array<{ note: string, count: number, lastUsedAt: number }> }`

---

### Analysis (`/api/v1/analysis`, auth required, `ETag`)

#### `GET /analysis`
- Query:
  - `durationType?: 'weekly' | 'rolling7' | 'monthly' | 'yearly' | 'custom'` (default `'monthly'`)
  - `startDate?: number` (required if `durationType=custom`)
  - `endDate?: number` (required if `durationType=custom`)
  - `modeIds?: string` (comma-separated `safeId`s)
  - `type?: 'in' | 'out'`
  - `category?: string`
  - `includeExcluded?: boolean` (default `false`)
  - `granularity?: 'day' | 'week' | 'month'` (defaults to `'month'` for `yearly`, else `'day'`)
  - `fillGaps?: boolean` (default `false`)
  - `tzOffsetMinutes?: number` (default `0`)
- `200`:
  ```ts
  {
    success: true,
    data: {
      period: { durationType, startDate, endDate, dayCount, granularity };
      totalIncome: number;
      totalExpense: number;
      balance: number;
      transactionCount: number;
      averageDailyExpense: number;
      savingsRate: number;
      transactionsByMode: Array<{ modeId, modeName, income, expense, balance, count, color, shareOfExpensePercent }>;
      transactionsByDate: Array<{ date: string, income, expense, net }>;
      transactionsByCategory: Array<{ category: string, income, expense, count, shareOfExpensePercent }>;
    }
  }
  ```

#### `GET /analysis/account-insights`
- Query: `tzOffsetMinutes?: number` (default `0`)
- `200`:
  ```ts
  {
    success: true,
    data: {
      currentPeriod: { startDate: number, endDate: number };
      previousPeriod: { startDate: number, endDate: number };
      totalCurrentSpend: number;
      totalPreviousSpend: number;
      topAccountId: string | null;
      topAccountName: string | null;
      insights: Array<{
        modeId, modeName, color, icon,
        curSpend, prevSpend, diff, percentChange,
        shareOfCurrentSpendPercent, isTopAccount
      }>;
    }
  }
  ```

---

### Sync (`/api/v1/sync`, auth required, body limit `2mb` on POST)

#### `GET /sync/pull`
- Query: `since?: number` (default `0`), `cursor?: string`, `limit?: number` (`1..200`, default `100`)
- `200`: `{ success: true, data: { modes: TransactionMode[], transactions: Transaction[], deletedModeIds: string[], deletedTransactionIds: string[], chunk: { limit, count, totalPending, hasMore, nextCursor }, serverTime } }`

#### `POST /sync/push`
- Body (`.strict()`):
  ```ts
  {
    modes?: Array<{ id, name, initialBalance, currentBalance, color, icon, createdAt, updatedAt?, spendLimit?, isExcludedFromTotal? }>; // max 200
    transactions?: Array<{ id, modeId, amount, type, category?, note?, date, createdAt, updatedAt, isExcluded? }>; // max 1000
    deletedModeIds?: string[];        // max 200
    deletedTransactionIds?: string[]; // max 1000
    recalculateBalances?: boolean;    // default true
  }
  ```
- `200`: `{ success: true, data: { uploaded, syncedModeIds, syncedTransactionIds, deletedModesCount, deletedTransactionsCount, conflicts, balancesRecalculated, serverTime } }`

#### `POST /sync/bidirectional`
- Body: same as `/sync/push` plus `{ since?: number, limit?: number }`.
- `200`: `{ success: true, data: { uploaded, downloaded, push, pull, serverTime } }`

---

### Export (`/api/v1/export`, auth required)

#### `GET /export/transactions`
- Query:
  - `format?: 'csv' | 'json'` (default `'csv'`)
  - `startDate?: number`
  - `endDate?: number`
  - `modeId?: string` (`safeId`)
  - `type?: 'in' | 'out'`
  - `includeExcluded?: boolean`
- Response:
  - `format=csv`: streamed `text/csv` attachment with `X-Export-Total-Rows` header (formula-injection cells escaped with leading `'`).
  - `format=json`: streamed JSON `{ success: true, meta: { exportedAt, total, chunkSize }, data: Array<Transaction & { accountName: string | null }> }`.
