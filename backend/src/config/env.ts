import crypto from "node:crypto";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const LOCAL_DEFAULT_REDIS_URL = "redis://localhost:6379";
const LOCAL_DEFAULT_APP_URL = "http://localhost:3000";

function isValidRedisUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "redis:" || parsed.protocol === "rediss:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeOrigin(value: string): string {
  return new URL(value).origin;
}

const isProduction = process.env.NODE_ENV === "production";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
  // Keep exact env key name used in .env to avoid breaking deployment config.
  SUPABASE_SECRETE_KEY: z.string().min(1, "SUPABASE_SECRETE_KEY is required"),
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY is required"),
  POSTPROXY_API_KEY: z.string().min(1, "POSTPROXY_API_KEY is required"),
  POSTPROXY_API_BASE_URL: z
    .string()
    .trim()
    .refine(isValidHttpUrl, "POSTPROXY_API_BASE_URL must be an HTTP/HTTPS URL")
    .default("https://api.postproxy.dev"),
  POSTPROXY_STATE_SECRET: z.string().optional(),
  POSTPROXY_WEBHOOK_SECRET: z.string().optional(),
  ENABLE_PRO_PLAN: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  POSTPROXY_BILLING_ACTIVE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v !== "false"),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  APP_URL: z.string().optional(),
  BACKEND_URL: z.string().optional(),
  REDIS_URL: z.preprocess(
    (raw) => {
      const trimmed = typeof raw === "string" ? raw.trim() : "";
      if (!trimmed && !isProduction) {
        return LOCAL_DEFAULT_REDIS_URL;
      }
      return trimmed;
    },
    z
      .string()
      .min(1, "REDIS_URL is required")
      .refine(
        isValidRedisUrl,
        "REDIS_URL must be a valid redis:// or rediss:// URL with a host",
      ),
  ),
  CORS_ORIGINS: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Log only field names and validation messages—never print raw env values or secrets.
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${issues}`);
}

const rawAppUrl =
  parsed.data.NEXT_PUBLIC_APP_URL?.trim() ||
  parsed.data.APP_URL?.trim() ||
  LOCAL_DEFAULT_APP_URL;

if (!isValidHttpUrl(rawAppUrl)) {
  throw new Error(
    "Invalid environment configuration: NEXT_PUBLIC_APP_URL/APP_URL must be a valid HTTP/HTTPS URL",
  );
}

const appUrl = normalizeOrigin(rawAppUrl);

const rawBackendUrl =
  parsed.data.BACKEND_URL?.trim() || `http://localhost:${parsed.data.PORT}`;

if (!isValidHttpUrl(rawBackendUrl)) {
  throw new Error(
    "Invalid environment configuration: BACKEND_URL must be a valid HTTP/HTTPS URL",
  );
}

const backendUrl = rawBackendUrl.replace(/\/+$/, "");

const configuredCorsOrigins = parsed.data.CORS_ORIGINS
  ? parsed.data.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  : ["http://localhost:3000", "https://hepfol.vercel.app"];

const corsOrigins = Array.from(
  new Set([
    ...configuredCorsOrigins.map((origin) =>
      isValidHttpUrl(origin) ? normalizeOrigin(origin) : origin,
    ),
    appUrl,
  ]),
);

const postproxyStateSecret =
  parsed.data.POSTPROXY_STATE_SECRET?.trim() ||
  crypto
    .createHash("sha256")
    .update(
      `${parsed.data.SUPABASE_SECRETE_KEY}:${parsed.data.POSTPROXY_API_KEY}:postproxy-oauth-state`,
    )
    .digest("hex");

export const env = {
  port: parsed.data.PORT,
  supabaseUrl: parsed.data.SUPABASE_URL,
  supabaseServiceKey: parsed.data.SUPABASE_SECRETE_KEY,
  openAiApiKey: parsed.data.OPENAI_API_KEY,
  postproxyApiKey: parsed.data.POSTPROXY_API_KEY,
  postproxyApiBaseUrl: parsed.data.POSTPROXY_API_BASE_URL.replace(/\/+$/, ""),
  postproxyStateSecret,
  postproxyWebhookSecret: parsed.data.POSTPROXY_WEBHOOK_SECRET?.trim() || null,
  enableProPlan: parsed.data.ENABLE_PRO_PLAN ?? false,
  postproxyBillingActive: parsed.data.POSTPROXY_BILLING_ACTIVE ?? true,
  appUrl,
  backendUrl,
  redisUrl: parsed.data.REDIS_URL,
  corsOrigins,
} as const;
