import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const LOCAL_DEFAULT_REDIS_URL = "redis://localhost:6379";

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

const isProduction = process.env.NODE_ENV === "production";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
  // Keep exact env key name used in .env to avoid breaking deployment config.
  SUPABASE_SECRETE_KEY: z.string().min(1, "SUPABASE_SECRETE_KEY is required"),
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY is required"),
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

export const env = {
  port: parsed.data.PORT,
  supabaseUrl: parsed.data.SUPABASE_URL,
  supabaseServiceKey: parsed.data.SUPABASE_SECRETE_KEY,
  openAiApiKey: parsed.data.OPENAI_API_KEY,
  redisUrl: parsed.data.REDIS_URL,
  corsOrigins: parsed.data.CORS_ORIGINS
    ? parsed.data.CORS_ORIGINS.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    : ["http://localhost:3000", "https://hepfol.vercel.app"],
} as const;
