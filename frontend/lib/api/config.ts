/**
 * Single source of truth for the Hepfol API origin.
 *
 * `NEXT_PUBLIC_API_BASE_URL` must be used (not `SERVER_BASE_URL`) so the value
 * is inlined into the browser bundle — server-only env vars are `undefined`
 * inside client components.
 */
const DEFAULT_API_BASE_URL = "http://localhost:4000";

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

export const API_BASE_URL = normalizeBaseUrl(
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL,
);

/** Poll cadence for background jobs (uploads + BullMQ AI jobs). */
export const JOB_POLL_INTERVAL_MS = 1_500;

/** Hard ceiling so a stalled worker cannot poll forever. */
export const JOB_POLL_TIMEOUT_MS = 10 * 60_000;
