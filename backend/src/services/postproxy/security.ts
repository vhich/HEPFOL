import crypto from "node:crypto";
import type Redis from "ioredis";
import { z } from "zod";
import { env } from "../../config/env";
import { createRedisConnection } from "../../lib/redis";
import {
  postproxyPlatformSchema,
  type PostproxyPlatform,
} from "../../lib/postproxy";

const OAUTH_STATE_TTL_SECONDS = 15 * 60; // 15 minutes
const OAUTH_IDEMPOTENT_TTL_SECONDS = 60;
const CONNECT_RATE_LIMIT_MAX = 15;
const CONNECT_RATE_LIMIT_WINDOW_SECONDS = 10 * 60;
const WORKSPACE_CACHE_TTL_SECONDS = 120;

const oauthStatePayloadSchema = z.object({
  nonce: z.string().min(16),
  userId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  platform: postproxyPlatformSchema,
  returnOrigin: z.string().url(),
  returnPath: z.string().startsWith("/"),
  exp: z.number().int(),
});

export type OAuthStatePayload = z.infer<typeof oauthStatePayloadSchema>;

export class PostproxySecurityError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = "security_error") {
    super(message);
    this.name = "PostproxySecurityError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    expiryMode: "EX",
    ttlSeconds: number,
  ): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, ttlSeconds: number): Promise<number>;
}

let sharedRedis: Redis | null = null;

export function getPostproxyRedis(): KeyValueStore {
  if (!sharedRedis) {
    sharedRedis = createRedisConnection("postproxy", "queue");
  }
  return sharedRedis;
}

function signEncodedPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

/**
 * Validates any client-supplied return origin against the configured domain whitelist.
 * Never accepts arbitrary external domains.
 */
export function resolveAllowedReturnOrigin(
  requestedOrigin?: string,
  allowedOrigins: readonly string[] = env.corsOrigins,
  defaultOrigin: string = env.appUrl,
): string {
  if (!requestedOrigin || !requestedOrigin.trim()) {
    return defaultOrigin;
  }

  let parsed: URL;
  try {
    parsed = new URL(requestedOrigin.trim());
  } catch {
    throw new PostproxySecurityError(
      "Invalid return origin URL.",
      400,
      "invalid_redirect_url",
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new PostproxySecurityError(
      "Unsupported redirect protocol.",
      400,
      "invalid_redirect_url",
    );
  }

  if (!allowedOrigins.includes(parsed.origin)) {
    throw new PostproxySecurityError(
      "Redirect origin is not in the allowed whitelist.",
      400,
      "disallowed_redirect_origin",
    );
  }

  return parsed.origin;
}

/** Ensures relative frontend return paths cannot become protocol-relative open redirects. */
export function sanitizeReturnPath(
  requestedPath: string | undefined,
  workspaceId: string,
): string {
  const fallback = `/dashboard/workspaces/${workspaceId}/accounts`;
  if (!requestedPath || !requestedPath.trim()) return fallback;

  const cleaned = requestedPath.trim().replace(/[\u0000-\u001F\u007F]/g, "");
  if (!cleaned.startsWith("/") || cleaned.startsWith("//") || cleaned.includes("\\")) {
    throw new PostproxySecurityError(
      "Invalid relative redirect path.",
      400,
      "invalid_redirect_path",
    );
  }

  return cleaned;
}

export function buildPostproxyCallbackUrl(
  stateToken: string,
  backendBaseUrl: string = env.backendUrl,
): string {
  const callback = new URL("/api/postproxy/callback", backendBaseUrl);
  callback.searchParams.set("state", stateToken);
  return callback.toString();
}

export function buildFrontendRedirectUrl(params: {
  returnOrigin: string;
  returnPath: string;
  status: "connected" | "error";
  platform?: PostproxyPlatform | string;
  workspaceId?: string;
  message: string;
  errorCode?: string;
}): string {
  const target = new URL(params.returnPath, params.returnOrigin);
  target.searchParams.set("postproxy_status", params.status);
  target.searchParams.set("postproxy_message", params.message);
  if (params.errorCode) {
    target.searchParams.set("postproxy_error_code", params.errorCode);
  }
  if (params.platform) {
    target.searchParams.set("platform", params.platform);
  }
  if (params.workspaceId) {
    target.searchParams.set("workspace_id", params.workspaceId);
  }
  return target.toString();
}

export function signOAuthState(
  payload: Omit<OAuthStatePayload, "nonce" | "exp">,
  options?: { secret?: string; ttlSeconds?: number; nowMs?: number },
): { token: string; parsed: OAuthStatePayload } {
  const secret = options?.secret ?? env.postproxyStateSecret;
  const ttlSeconds = options?.ttlSeconds ?? OAUTH_STATE_TTL_SECONDS;
  const nowMs = options?.nowMs ?? Date.now();

  const fullPayload: OAuthStatePayload = {
    ...payload,
    nonce: crypto.randomBytes(16).toString("hex"),
    exp: nowMs + ttlSeconds * 1000,
  };

  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString(
    "base64url",
  );
  const sig = signEncodedPayload(encoded, secret);

  return { token: `${encoded}.${sig}`, parsed: fullPayload };
}

export function verifyOAuthStateSignature(
  token: string,
  options?: { secret?: string; nowMs?: number },
): OAuthStatePayload {
  const secret = options?.secret ?? env.postproxyStateSecret;
  const nowMs = options?.nowMs ?? Date.now();

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new PostproxySecurityError(
      "Invalid OAuth state token.",
      400,
      "invalid_state",
    );
  }

  const [encoded, providedSig] = parts;
  const expectedSig = signEncodedPayload(encoded, secret);

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new PostproxySecurityError(
      "OAuth state signature verification failed.",
      400,
      "invalid_state_signature",
    );
  }

  let decodedJson: unknown;
  try {
    decodedJson = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
  } catch {
    throw new PostproxySecurityError(
      "Malformed OAuth state payload.",
      400,
      "invalid_state",
    );
  }

  const parsed = oauthStatePayloadSchema.safeParse(decodedJson);
  if (!parsed.success) {
    throw new PostproxySecurityError(
      "Invalid OAuth state contents.",
      400,
      "invalid_state",
    );
  }

  if (parsed.data.exp <= nowMs) {
    throw new PostproxySecurityError(
      "OAuth connection session expired. Please try connecting again.",
      400,
      "state_expired",
    );
  }

  return parsed.data;
}

export async function createOAuthStateToken(
  payload: Omit<OAuthStatePayload, "nonce" | "exp">,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<string> {
  const { token, parsed } = signOAuthState(payload);
  await store.set(
    `postproxy:oauth:nonce:${parsed.nonce}`,
    "1",
    "EX",
    OAUTH_STATE_TTL_SECONDS,
  );
  return token;
}

export type ConsumeStateResult =
  | { kind: "fresh"; state: OAuthStatePayload }
  | { kind: "replayed"; redirectUrl: string; state: OAuthStatePayload };

export async function consumeOAuthStateToken(
  token: string,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<ConsumeStateResult> {
  const state = verifyOAuthStateSignature(token);
  const nonceKey = `postproxy:oauth:nonce:${state.nonce}`;
  const deleted = await store.del(nonceKey);

  if (deleted === 1) {
    return { kind: "fresh", state };
  }

  // Support idempotent callback refresh/retry for a short window after completion.
  const doneRedirect = await store.get(`postproxy:oauth:done:${state.nonce}`);
  if (doneRedirect) {
    return { kind: "replayed", redirectUrl: doneRedirect, state };
  }

  throw new PostproxySecurityError(
    "This OAuth connection link has already been used or expired.",
    400,
    "state_reused",
  );
}

export async function markOAuthStateCompleted(
  nonce: string,
  redirectUrl: string,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<void> {
  await store.set(
    `postproxy:oauth:done:${nonce}`,
    redirectUrl,
    "EX",
    OAUTH_IDEMPOTENT_TTL_SECONDS,
  );
}

export async function enforceConnectionRateLimit(
  userId: string,
  workspaceId: string,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<void> {
  const key = `postproxy:ratelimit:connect:${userId}:${workspaceId}`;
  const count = await store.incr(key);
  if (count === 1) {
    await store.expire(key, CONNECT_RATE_LIMIT_WINDOW_SECONDS);
  }

  if (count > CONNECT_RATE_LIMIT_MAX) {
    throw new PostproxySecurityError(
      "Too many connection attempts. Please wait a few minutes before trying again.",
      429,
      "rate_limited",
    );
  }
}

export async function getCachedWorkspaceAccounts<T>(
  workspaceId: string,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<T | null> {
  try {
    const raw = await store.get(`postproxy:workspace:${workspaceId}:accounts`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function setCachedWorkspaceAccounts(
  workspaceId: string,
  payload: unknown,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<void> {
  try {
    await store.set(
      `postproxy:workspace:${workspaceId}:accounts`,
      JSON.stringify(payload),
      "EX",
      WORKSPACE_CACHE_TTL_SECONDS,
    );
  } catch {
    // Cache failures must never break primary DB operations.
  }
}

export async function invalidateWorkspaceAccountsCache(
  workspaceId: string,
  store: KeyValueStore = getPostproxyRedis(),
): Promise<void> {
  try {
    await store.del(`postproxy:workspace:${workspaceId}:accounts`);
  } catch {
    // Ignore best-effort cache invalidation errors.
  }
}
