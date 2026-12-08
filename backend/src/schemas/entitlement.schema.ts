import { z } from "zod";
import { CREDIT_PACKS, PLAN_TIERS, SUBSCRIPTION_STATUSES } from "../config/plans";

export const ENTITLEMENT_ERROR_CODES = [
  "INSUFFICIENT_CREDITS",
  "CUSTOM_PROMPTS_RESTRICTED",
  "SOCIAL_ACCOUNT_LIMIT_REACHED",
  "WORKSPACE_LIMIT_REACHED",
  "WORKSPACE_LIMIT_UNAVAILABLE",
  "SCHEDULING_NOT_ALLOWED",
  "SUBSCRIPTION_INACTIVE",
  "POSTPROXY_BILLING_SUSPENDED",
  "PLAN_NOT_AVAILABLE",
  "CONCURRENT_JOB_IN_PROGRESS",
  "INVALID_PLAN_METADATA",
  "USER_PROFILE_NOT_FOUND",
] as const;

export type EntitlementErrorCode = (typeof ENTITLEMENT_ERROR_CODES)[number];

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Idempotency key must be at least 8 characters.")
  .max(128, "Idempotency key must be at most 128 characters.")
  .regex(
    /^[a-zA-Z0-9._:-]+$/,
    "Idempotency key contains unsupported characters.",
  );

export const userEntitlementResponseSchema = z.object({
  userId: z.string().uuid(),
  tier: z.enum(PLAN_TIERS),
  displayName: z.string(),
  subscriptionStatus: z.enum(SUBSCRIPTION_STATUSES),
  creditsBalance: z.number().int().nonnegative(),
  addonCreditsBalance: z.number().int().nonnegative(),
  totalAvailableCredits: z.number().int().nonnegative(),
  maxSocialAccounts: z.number().int().positive(),
  maxWorkspaces: z.number().int().positive(),
  connectedAccountsCount: z.number().int().nonnegative(),
  remainingSocialAccountSlots: z.number().int().nonnegative(),
  features: z.object({
    canGeneratePosts: z.boolean(),
    canChooseToneAndLanguage: z.boolean(),
    canCopyAndDownload: z.boolean(),
    canUseCustomPrompts: z.boolean(),
    canSchedulePublish: z.boolean(),
    canPurchaseAddons: z.boolean(),
  }),
  postproxyBillingActive: z.boolean(),
  trialMessage: z.string().nullable(),
  creditPacks: z.array(
    z.object({
      id: z.string(),
      credits: z.number().int().positive(),
      priceUsd: z.number().positive(),
      expiresWithMonthlyReset: z.literal(false),
    }),
  ),
  availablePlans: z.array(
    z.object({
      tier: z.enum(PLAN_TIERS),
      displayName: z.string(),
      priceUsdMonthly: z.number().nonnegative(),
      monthlyCredits: z.number().int().nonnegative(),
      maxSocialAccounts: z.number().int().positive(),
    }),
  ),
});

export type UserEntitlementSnapshot = z.infer<
  typeof userEntitlementResponseSchema
>;

export const creditPackIdSchema = z.enum(
  CREDIT_PACKS.map((p) => p.id) as [string, ...string[]],
);

export class EntitlementError extends Error {
  readonly statusCode: number;
  readonly code: EntitlementErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(params: {
    message: string;
    statusCode: number;
    code: EntitlementErrorCode;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = "EntitlementError";
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.details = params.details;
  }
}
