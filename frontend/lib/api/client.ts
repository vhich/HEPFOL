import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { API_BASE_URL } from "./config";
import type { ApiErrorBody } from "./types";

/**
 * Error thrown for every failed API call.
 *
 * `status === 0` means the request never reached the server (network/CORS).
 * `status === 401` means the user needs to sign in again.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    options?: { code?: string; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = options?.code;
    this.details = options?.details;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Normalizes any thrown value into a message safe to render in the UI. */
export function getErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "success" in value &&
    (value as { success: unknown }).success === false
  );
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

async function getAccessToken(): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new ApiError(
      "Your session could not be verified. Sign in again.",
      401,
    );
  }

  if (!session) {
    throw new ApiError("You must be signed in to continue.", 401);
  }

  return session.access_token;
}

type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: BodyInit | null;
  signal?: AbortSignal;
  /** Set to `false` for public endpoints. Defaults to `true`. */
  auth?: boolean;
};

/**
 * Authenticated JSON/multipart fetch against the Hepfol API.
 *
 * Adds the Supabase bearer token, unwraps the `{ success, error }` envelope and
 * throws `ApiError` for every failure mode (network, non-JSON, HTTP, `success: false`).
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { method = "GET", body, signal, auth = true } = options;

  const headers: Record<string, string> = {};

  if (auth) {
    headers.Authorization = `Bearer ${await getAccessToken()}`;
  }

  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      body,
      headers,
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (isAbortError(error)) throw error;

    throw new ApiError(
      `Cannot reach the Hepfol API at ${API_BASE_URL}. Check that the backend is running.`,
      0,
    );
  }

  const payload = await readJson(response);

  if (isApiErrorBody(payload)) {
    throw new ApiError(
      response.status === 401
        ? "Your session expired. Please sign in again."
        : payload.error,
      response.status,
      {
      code: payload.code,
      details: payload.details,
      },
    );
  }

  if (!response.ok) {
    throw new ApiError(
      response.status === 401
        ? "Your session expired. Please sign in again."
        : `Request failed with status ${response.status}.`,
      response.status,
    );
  }

  if (payload === undefined) {
    throw new ApiError(
      "The server returned an invalid response.",
      response.status,
    );
  }

  return payload as T;
}

/** Serializes a plain object body as JSON. */
export function toJsonBody(value: unknown): BodyInit {
  return JSON.stringify(value);
}
