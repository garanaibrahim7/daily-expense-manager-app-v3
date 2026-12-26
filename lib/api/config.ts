import { Platform } from "react-native";

const DEFAULT_DEV_API_URL =
  Platform.OS === "android"
    ? "http://10.0.2.2:4000/api/v1"
    : "http://localhost:4000/api/v1";

/** Base URL including the `/api/v1` prefix. */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "") || DEFAULT_DEV_API_URL;

/** Origin URL for unprefixed health endpoints (`/health`, `/health/live`, `/health/ready`). */
export const HEALTH_BASE_URL = API_BASE_URL.replace(/\/api\/v1$/, "");

export const REQUEST_TIMEOUT_MS = 20_000;
export const EXPORT_TIMEOUT_MS = 60_000;
