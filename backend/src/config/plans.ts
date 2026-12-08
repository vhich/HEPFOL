import { env } from "./env";

export const PLAN_TIERS = [
  "free_trial",
  "starter",
  "creator",
  "pro",
] as const;

export type PlanTier = (typeof PLAN_TIERS)[number];

/**
 * Phased launch tiers ($19 and $39 first; Pro $79 defined and ready behind flag).
 */
export const LAUNCH_TIERS = ["starter", "creator"] as const;

export const SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "canceled",
  "expired",
] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type PlanDefinition = {
  tier: PlanTier;
  displayName: string;
  priceUsdMonthly: number;
  monthlyCredits: number;
  oneTimeTrialCredits: number;
  maxSocialAccounts: number;
  maxWorkspaces: number;
  features: {
    canGeneratePosts: boolean;
    canChooseToneAndLanguage: boolean;
    canCopyAndDownload: boolean;
    canUseCustomPrompts: boolean;
    canSchedulePublish: boolean;
    canPurchaseAddons: boolean;
  };
  /** Controlled by launch phased-rollout config. */
  availableForSignup: boolean;
};

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  free_trial: {
    tier: "free_trial",
    displayName: "Free Trial",
    priceUsdMonthly: 0,
    monthlyCredits: 0, // One-time 3 credits; never resets.
    oneTimeTrialCredits: 3,
    maxSocialAccounts: 2, // Enforced across all workspaces owned by the user.
    maxWorkspaces: 1,
    features: {
      canGeneratePosts: true,
      canChooseToneAndLanguage: true,
      canCopyAndDownload: true,
      canUseCustomPrompts: false,
      canSchedulePublish: false,
      canPurchaseAddons: false,
    },
    availableForSignup: true,
  },
  starter: {
    tier: "starter",
    displayName: "Starter",
    priceUsdMonthly: 19,
    monthlyCredits: 15,
    oneTimeTrialCredits: 0,
    maxSocialAccounts: 3,
    maxWorkspaces: 2,
    features: {
      canGeneratePosts: true,
      canChooseToneAndLanguage: true,
      canCopyAndDownload: true,
      canUseCustomPrompts: true,
      canSchedulePublish: true,
      canPurchaseAddons: false,
    },
    availableForSignup: true,
  },
  creator: {
    tier: "creator",
    displayName: "Creator",
    priceUsdMonthly: 39,
    monthlyCredits: 40,
    oneTimeTrialCredits: 0,
    maxSocialAccounts: 5,
    maxWorkspaces: 3,
    features: {
      canGeneratePosts: true,
      canChooseToneAndLanguage: true,
      canCopyAndDownload: true,
      canUseCustomPrompts: true,
      canSchedulePublish: true,
      canPurchaseAddons: false,
    },
    availableForSignup: true,
  },
  pro: {
    tier: "pro",
    displayName: "Pro",
    priceUsdMonthly: 79,
    monthlyCredits: 100,
    oneTimeTrialCredits: 0,
    maxSocialAccounts: 10,
    maxWorkspaces: 10,
    features: {
      canGeneratePosts: true,
      canChooseToneAndLanguage: true,
      canCopyAndDownload: true,
      canUseCustomPrompts: true,
      canSchedulePublish: true,
      canPurchaseAddons: false,
    },
    availableForSignup: env.enableProPlan,
  },
};

export type CreditPackId = "pack_10" | "pack_25" | "pack_50";

export type CreditPackDefinition = {
  id: CreditPackId;
  credits: number;
  priceUsd: number;
  expiresWithMonthlyReset: false;
};

export const CREDIT_PACKS: readonly CreditPackDefinition[] = [
  { id: "pack_10", credits: 10, priceUsd: 12, expiresWithMonthlyReset: false },
  { id: "pack_25", credits: 25, priceUsd: 25, expiresWithMonthlyReset: false },
  { id: "pack_50", credits: 50, priceUsd: 45, expiresWithMonthlyReset: false },
] as const;

export function getPlanDefinition(tier: PlanTier): PlanDefinition {
  return PLAN_CATALOG[tier];
}

/**
 * Normalizes DB `users.subscription_tier` (which defaults to `"free"` in Supabase)
 * into a strict `PlanTier`, flagging unknown/malformed values cleanly.
 */
export function normalizeSubscriptionTier(rawTier?: string | null): {
  tier: PlanTier;
  isMalformed: boolean;
} {
  const cleaned = (rawTier ?? "").trim().toLowerCase();

  if (!cleaned || cleaned === "free" || cleaned === "free_trial") {
    return { tier: "free_trial", isMalformed: false };
  }

  if (cleaned === "starter" || cleaned === "creator" || cleaned === "pro") {
    return { tier: cleaned, isMalformed: false };
  }

  return { tier: "free_trial", isMalformed: true };
}

export function normalizeSubscriptionStatus(
  rawStatus?: string | null,
): SubscriptionStatus {
  const cleaned = (rawStatus ?? "active").trim().toLowerCase();
  if ((SUBSCRIPTION_STATUSES as readonly string[]).includes(cleaned)) {
    return cleaned as SubscriptionStatus;
  }
  return "active";
}
