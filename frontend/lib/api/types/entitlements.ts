import type { ApiEnvelope } from "./base";

export type AvailablePlan = {
  tier: "starter" | "creator" | "pro";
  displayName: string;
  priceUsdMonthly: number;
  monthlyCredits: number;
  maxSocialAccounts: number;
};

export type UserEntitlements = {
  userId: string;
  tier: "free_trial" | "starter" | "creator" | "pro";
  displayName: string;
  subscriptionStatus: "active" | "trialing" | "past_due" | "canceled" | "expired";
  creditsBalance: number;
  addonCreditsBalance: number;
  totalAvailableCredits: number;
  maxSocialAccounts: number;
  connectedAccountsCount: number;
  remainingSocialAccountSlots: number;
  features: {
    canGeneratePosts: boolean;
    canChooseToneAndLanguage: boolean;
    canCopyAndDownload: boolean;
    canUseCustomPrompts: boolean;
    canSchedulePublish: boolean;
    canPurchaseAddons: boolean;
  };
  postproxyBillingActive: boolean;
  trialMessage: string | null;
  creditPacks: Array<{
    id: string;
    credits: number;
    priceUsd: number;
    expiresWithMonthlyReset: false;
  }>;
  availablePlans: AvailablePlan[];
};

export type EntitlementsResponse = ApiEnvelope<{
  entitlements: UserEntitlements;
}>;
