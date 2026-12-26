import { API_BASE_URL, EXPORT_TIMEOUT_MS, HEALTH_BASE_URL, REQUEST_TIMEOUT_MS } from "./config";
import type { ApiErrorBody, ApiErrorDetail, ApiErrorEnvelope, ApiMeta, ApiSuccessEnvelope, AuthTokens, RefreshResponse } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[];
  readonly requestId?: string;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message || "Request failed");
    this.name = "ApiError";
    this.status = status;
    this.code = body.code || "UNKNOWN_ERROR";
    this.details = body.details;
    this.requestId = body.requestId;
  }

  get userMessage(): string {
    if (this.details && this.details.length > 0) {
      return this.details.map((d) => d.message).join(" ");
    }
    return this.message;
  }
}

export interface ApiResult<T> {
  data: T;
  meta?: ApiMeta;
  etag?: string | null;
  fromCache?: boolean;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  auth?: boolean;
  idempotencyKey?: string;
  skipCache?: boolean;
  timeoutMs?: number;
  baseUrl?: string;
}

type TokenReader = () => AuthTokens | null;
type TokenUpdater = (tokens: AuthTokens) => Promise<void>;
type SessionExpiredHandler = (reason: string) => Promise<void>;

interface CacheEntry {
  etag: string | null;
  data: unknown;
  meta?: ApiMeta;
}

const MAX_ETAG_ENTRIES = 100;
const etagCache = new Map<string, CacheEntry>();

let readTokens: TokenReader = () => null;
let writeTokens: TokenUpdater = async () => {};
let onSessionExpired: SessionExpiredHandler = async () => {};
let refreshInFlight: Promise<AuthTokens> | null = null;
let sessionGeneration = 0;

export function bumpSessionGeneration(): void {
  sessionGeneration += 1;
}

export function configureApiClient(handlers: {
  getTokens: TokenReader;
  onTokensRefreshed: TokenUpdater;
  onSessionExpired: SessionExpiredHandler;
}): void {
  readTokens = handlers.getTokens;
  writeTokens = handlers.onTokensRefreshed;
  onSessionExpired = handlers.onSessionExpired;
}

export function clearApiCache(): void {
  etagCache.clear();
}

export function generateRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `req_${Date.now().toString(36)}_${rand}`;
}

export function generateIdempotencyKey(prefix = "idem"): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9._:-]/g, "").slice(0, 20) || "idem";
  const rand = Math.random().toString(36).slice(2, 12);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `${safePrefix}_${Date.now().toString(36)}_${rand}${rand2}`;
}

function setCacheEntry(key: string, entry: CacheEntry): void {
  if (etagCache.size >= MAX_ETAG_ENTRIES && !etagCache.has(key)) {
    const oldest = etagCache.keys().next().value;
    if (oldest !== undefined) etagCache.delete(oldest);
  }
  etagCache.set(key, entry);
}

/** Strips `undefined` keys so strict Zod `.strict()` schemas never reject unintended properties. */
export function stripUndefined<T extends object>(input: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

export function buildQueryString(query?: Record<string, string | number | boolean | undefined | null>): string {
  if (!query) return "";
  const params = new URLSearchParams();
  const keys = Object.keys(query).sort();
  for (const key of keys) {
    const val = query[key];
    if (val === undefined || val === null || val === "") continue;
    params.append(key, String(val));
  }
  const str = params.toString();
  return str ? `?${str}` : "";
}

function buildUrl(baseUrl: string, path: string, query?: RequestOptions["query"]): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${baseUrl}${cleanPath}${buildQueryString(query)}`;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    if (isAbort) {
      throw new ApiError(503, {
        code: "REQUEST_TIMEOUT",
        message: "The server took too long to respond. Please try again.",
      });
    }
    throw new ApiError(0, {
      code: "NETWORK_ERROR",
      message: "Unable to reach the server. Check your connection and API URL.",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const json = (await res.json()) as Partial<ApiErrorEnvelope>;
    if (json?.error?.code || json?.error?.message) {
      return new ApiError(res.status, {
        code: json.error.code || "HTTP_ERROR",
        message: json.error.message || `Request failed (${res.status})`,
        details: json.error.details,
        requestId: json.error.requestId ?? res.headers.get("X-Request-Id") ?? undefined,
      });
    }
  } catch {
    // Non-JSON error response.
  }
  return new ApiError(res.status, {
    code: res.status === 429 ? "RATE_LIMITED" : "HTTP_ERROR",
    message:
      res.status === 429
        ? "Too many requests. Please wait a moment and try again."
        : `Request failed with status ${res.status}.`,
    requestId: res.headers.get("X-Request-Id") ?? undefined,
  });
}

const FORCE_LOGOUT_CODES = new Set([
  "MISSING_AUTH_HEADER",
  "INVALID_AUTH_HEADER",
  "INVALID_TOKEN",
  "REFRESH_TOKEN_EXPIRED",
  "INVALID_REFRESH_TOKEN",
  "TOKEN_REUSE_DETECTED",
]);

/** Single-flight token refresh. Never retries a failed refresh with the same token. */
async function refreshTokensSingleFlight(): Promise<AuthTokens> {
  if (refreshInFlight) return refreshInFlight;

  const current = readTokens();
  if (!current?.refreshToken) {
    await onSessionExpired("MISSING_REFRESH_TOKEN");
    throw new ApiError(401, { code: "INVALID_REFRESH_TOKEN", message: "Please sign in again." });
  }

  refreshInFlight = (async () => {
    const startGen = sessionGeneration;
    try {
      const url = buildUrl(API_BASE_URL, "/auth/refresh");
      const res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Request-Id": generateRequestId(),
          },
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        },
        REQUEST_TIMEOUT_MS,
      );

      if (!res.ok) {
        const error = await parseErrorResponse(res);
        // Any failed refresh invalidates the session immediately to prevent reuse-detection replays.
        if (sessionGeneration === startGen) {
          clearApiCache();
          await onSessionExpired(error.code);
        }
        throw error;
      }

      const payload = (await res.json()) as ApiSuccessEnvelope<RefreshResponse>;
      const nextTokens = payload.data.tokens;
      if (sessionGeneration === startGen) {
        await writeTokens(nextTokens);
      }
      return nextTokens;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const {
    method = "GET",
    query,
    body,
    auth = true,
    idempotencyKey,
    skipCache = false,
    timeoutMs = REQUEST_TIMEOUT_MS,
    baseUrl = API_BASE_URL,
  } = options;

  const url = buildUrl(baseUrl, path, query);
  const cacheKey = `${method}:${url}`;

  const attempt = async (allowRefresh: boolean): Promise<ApiResult<T>> => {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Request-Id": generateRequestId(),
    };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }

    if (auth) {
      const tokens = readTokens();
      if (!tokens?.accessToken) {
        throw new ApiError(401, { code: "MISSING_AUTH_HEADER", message: "Please sign in to continue." });
      }
      headers.Authorization = `Bearer ${tokens.accessToken}`;
    }

    const cached = method === "GET" && !skipCache ? etagCache.get(cacheKey) : undefined;
    if (cached?.etag) {
      headers["If-None-Match"] = cached.etag;
    }

    const serializedBody = body !== undefined ? JSON.stringify(body) : undefined;
    if (__DEV__) {
      const safeBody =
        body && typeof body === "object" && !Array.isArray(body)
          ? Object.fromEntries(
              Object.entries(body as Record<string, unknown>).map(([k, v]) => [
                k,
                /password|token/i.test(k) ? "***" : v,
              ]),
            )
          : serializedBody;
      console.log("[API]", method, url, safeBody !== undefined ? safeBody : "");
    }

    const res = await fetchWithTimeout(
      url,
      {
        method,
        headers,
        body: serializedBody,
      },
      timeoutMs,
    );

    if (__DEV__) {
      console.log("[API]", res.status, method, url);
    }

    if (res.status === 304 && cached) {
      return {
        data: cached.data as T,
        meta: cached.meta,
        etag: cached.etag,
        fromCache: true,
      };
    }

    if (!res.ok) {
      const error = await parseErrorResponse(res);
      if (__DEV__) {
        console.warn("[API ERR]", res.status, error.code, error.message, error.details ?? "");
      }
      if (auth && res.status === 401) {
        if (error.code === "TOKEN_EXPIRED" && allowRefresh) {
          await refreshTokensSingleFlight();
          return attempt(false);
        }
        if (FORCE_LOGOUT_CODES.has(error.code) || error.code === "TOKEN_EXPIRED") {
          clearApiCache();
          await onSessionExpired(error.code);
        }
      }
      throw error;
    }

    const json = (await res.json()) as ApiSuccessEnvelope<T>;
    const etag = res.headers.get("ETag");

    if (method === "GET" && !skipCache && etag) {
      setCacheEntry(cacheKey, { etag, data: json.data, meta: json.meta });
    }

    if (method !== "GET") {
      clearApiCache();
    }

    return {
      data: json.data,
      meta: json.meta,
      etag,
      fromCache: false,
    };
  };

  return attempt(true);
}

export async function apiRequestRawText(
  path: string,
  options: Omit<RequestOptions, "skipCache" | "body"> = {},
): Promise<{ text: string; headers: Headers }> {
  const { query, auth = true, timeoutMs = EXPORT_TIMEOUT_MS, baseUrl = API_BASE_URL } = options;
  const url = buildUrl(baseUrl, path, query);

  const attempt = async (allowRefresh: boolean): Promise<{ text: string; headers: Headers }> => {
    const headers: Record<string, string> = {
      "X-Request-Id": generateRequestId(),
    };

    if (auth) {
      const tokens = readTokens();
      if (!tokens?.accessToken) {
        throw new ApiError(401, { code: "MISSING_AUTH_HEADER", message: "Please sign in to continue." });
      }
      headers.Authorization = `Bearer ${tokens.accessToken}`;
    }

    const res = await fetchWithTimeout(url, { method: "GET", headers }, timeoutMs);
    if (!res.ok) {
      const error = await parseErrorResponse(res);
      if (__DEV__) {
        console.warn("[API ERR]", res.status, error.code, error.message, error.details ?? "");
      }
      if (auth && res.status === 401) {
        if (error.code === "TOKEN_EXPIRED" && allowRefresh) {
          await refreshTokensSingleFlight();
          return attempt(false);
        }
        if (FORCE_LOGOUT_CODES.has(error.code) || error.code === "TOKEN_EXPIRED") {
          clearApiCache();
          await onSessionExpired(error.code);
        }
      }
      throw error;
    }

    const text = await res.text();
    return { text, headers: res.headers };
  };

  return attempt(true);
}

export function healthUrlBase(): string {
  return HEALTH_BASE_URL;
}
