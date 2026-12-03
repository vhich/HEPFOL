import { z } from "zod";

export const POSTPROXY_SUPPORTED_PLATFORMS = [
  "facebook",
  "instagram",
  "threads",
  "twitter",
  "linkedin",
  "tiktok",
] as const;

export type PostproxyPlatform = (typeof POSTPROXY_SUPPORTED_PLATFORMS)[number];

export const INSTAGRAM_ONBOARDING_MODES = ["instagram", "facebook"] as const;
export type InstagramOnboardingMode =
  (typeof INSTAGRAM_ONBOARDING_MODES)[number];

export const CONNECTED_ACCOUNT_STATUSES = [
  "active",
  "expired",
  "inactive",
  "disconnected",
] as const;
export type ConnectedAccountStatus =
  (typeof CONNECTED_ACCOUNT_STATUSES)[number];

export const PLACEMENT_DESTINATION_TYPES = [
  "page",
  "personal",
  "organization",
  "placement",
] as const;
export type PlacementDestinationType =
  (typeof PLACEMENT_DESTINATION_TYPES)[number];
export const placementDestinationTypeSchema = z.enum(
  PLACEMENT_DESTINATION_TYPES,
);

export type PlatformCapabilities = {
  hasPlacements: boolean;
  supportsOnboarding: boolean;
  defaultDestinationType?: PlacementDestinationType;
};

/**
 * Capability registry keyed by platform slug so adding future Postproxy
 * networks only requires extending this map rather than scattering conditionals.
 */
export const PLATFORM_CAPABILITIES: Record<
  PostproxyPlatform,
  PlatformCapabilities
> = {
  facebook: {
    hasPlacements: true,
    supportsOnboarding: false,
    defaultDestinationType: "page",
  },
  linkedin: {
    hasPlacements: true,
    supportsOnboarding: false,
    defaultDestinationType: "organization",
  },
  instagram: {
    hasPlacements: false,
    supportsOnboarding: true,
  },
  threads: {
    hasPlacements: false,
    supportsOnboarding: false,
  },
  twitter: {
    hasPlacements: false,
    supportsOnboarding: false,
  },
  tiktok: {
    hasPlacements: false,
    supportsOnboarding: false,
  },
};

export const postproxyPlatformSchema = z.enum(POSTPROXY_SUPPORTED_PLATFORMS);

export function isSupportedPostproxyPlatform(
  value: string,
): value is PostproxyPlatform {
  return (POSTPROXY_SUPPORTED_PLATFORMS as readonly string[]).includes(value);
}

const stringOrNumberId = z
  .union([z.string(), z.number()])
  .transform((val) => String(val));

export const postproxyProfileGroupSchema = z
  .object({
    id: stringOrNumberId,
    name: z.string().trim().min(1),
  })
  .passthrough();

export type PostproxyProfileGroup = z.infer<typeof postproxyProfileGroupSchema>;

export const postproxyInitializeConnectionResponseSchema = z
  .object({
    url: z.string().url(),
  })
  .passthrough();

export type PostproxyInitializeConnectionResponse = z.infer<
  typeof postproxyInitializeConnectionResponseSchema
>;

export const postproxyProfileSchema = z
  .object({
    id: stringOrNumberId,
    name: z.string().optional().default(""),
    platform: z.string().trim().toLowerCase(),
    profile_group_id: z.union([z.string(), z.number(), z.null()]).optional(),
    status: z.string().trim().toLowerCase().optional().default("active"),
    inactive_reason: z.string().nullable().optional(),
    placements_sync_status: z.string().nullable().optional(),
    platform_account_id: z
      .union([z.string(), z.number(), z.null()])
      .optional(),
    external_id: z.union([z.string(), z.number(), z.null()]).optional(),
    username: z.string().nullable().optional(),
    handle: z.string().nullable().optional(),
    avatar_url: z.string().nullable().optional(),
  })
  .passthrough();

export type PostproxyProfile = z.infer<typeof postproxyProfileSchema>;

export const postproxyPlacementSchema = z
  .object({
    id: z.union([z.string(), z.number(), z.null()]).optional().default(null),
    name: z.string().optional().default("Unnamed destination"),
    type: z.string().nullable().optional(),
    // Postproxy can send provider-specific values; mapPostproxyPlacement
    // normalizes these before persistence, while the full payload is retained
    // in metadata for diagnostics and future remapping.
    destination_type: z.string().nullable().optional(),
    external_id: z.union([z.string(), z.number(), z.null()]).optional(),
    avatar_url: z.string().nullable().optional(),
    status: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .passthrough();

export type PostproxyPlacement = z.infer<typeof postproxyPlacementSchema>;

export type InitializeConnectionInput = {
  platform: PostproxyPlatform;
  redirectUrl: string;
  onboarding?: InstagramOnboardingMode;
};

export type PostproxyClientConfig = {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  fetchImpl?: typeof fetch;
};

const FRIENDLY_ERROR_MAP: Record<string, string> = {
  already_connected:
    "This social account is already connected to another profile.",
  access_denied: "Authorization was denied on the social platform.",
  cancelled: "Account connection was cancelled before completion.",
  user_cancelled: "Account connection was cancelled before completion.",
  token_expired: "Your session with the social platform expired. Please try again.",
  invalid_scope:
    "Required permissions were not granted. Please approve all requested permissions.",
  rate_limited:
    "Too many requests to the social provider. Please wait a moment and try again.",
  profile_limit_reached:
    "The profile limit for your Postproxy plan has been reached.",
  unauthorized: "Postproxy API authentication failed.",
};

export function mapPostproxyErrorMessage(
  errorCode?: string | null,
  fallback = "Unable to complete social account connection.",
): string {
  if (!errorCode) return fallback;
  const normalized = errorCode.trim().toLowerCase();
  return FRIENDLY_ERROR_MAP[normalized] || fallback;
}

export class PostproxyApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly userMessage: string;

  constructor(params: {
    message: string;
    status: number;
    code?: string;
    retryable?: boolean;
    userMessage?: string;
  }) {
    super(params.message);
    this.name = "PostproxyApiError";
    this.status = params.status;
    this.code = params.code ?? "postproxy_error";
    this.retryable = params.retryable ?? false;
    this.userMessage =
      params.userMessage ??
      mapPostproxyErrorMessage(this.code, "Social provider request failed.");
  }
}
