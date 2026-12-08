import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getPlanDefinition,
  normalizeSubscriptionTier,
  type PlanTier,
  type SubscriptionStatus,
} from "../config/plans";
import { supabase } from "../lib/supabase";
import { EntitlementError } from "../schemas/entitlement.schema";

export type CreditBucket = "primary";

export type UserBillingProfile = {
  id: string;
  email: string | null;
  tier: PlanTier;
  isMalformedTier: boolean;
  subscriptionStatus: SubscriptionStatus;
  creditsBalance: number;
  addonCreditsBalance: number;
};

export type CreditReservationResult = {
  bucket: CreditBucket;
  creditsBalance: number;
  addonCreditsBalance: number;
};

export type UserEntitlementRepo = {
  getUserBillingProfile(userId: string): Promise<UserBillingProfile | null>;
  countOwnedWorkspaces?(userId: string): Promise<number>;
  countUserSocialAccounts(
    userId: string,
    workspaceId?: string,
    platform?: string,
  ): Promise<{ totalCount: number; hasExistingSlotInWorkspace: boolean }>;
  reserveOneCredit(userId: string): Promise<CreditReservationResult>;
  refundOneCredit(
    userId: string,
    bucket: CreditBucket,
  ): Promise<{ creditsBalance: number; addonCreditsBalance: number }>;
  resetMonthlyCredits(userId: string, tier: PlanTier): Promise<number>;
};

const MAX_CAS_RETRIES = 5;

function parseRawUserRow(row: Record<string, unknown>): UserBillingProfile {
  const rawTier =
    typeof row.subscription_tier === "string" ? row.subscription_tier : null;
  const { tier, isMalformed } = normalizeSubscriptionTier(rawTier);

  const creditsBalance =
    typeof row.credits_balance === "number" &&
    Number.isFinite(row.credits_balance)
      ? Math.max(0, Math.floor(row.credits_balance))
      : 0;

  return {
    id: String(row.id),
    email: typeof row.email === "string" ? row.email : null,
    tier,
    isMalformedTier: isMalformed,
    // No subscription_status column exists in the live schema. The tier is
    // the persisted entitlement; subscription lifecycle requires a separate
    // billing source before it can be represented accurately.
    subscriptionStatus: "active",
    creditsBalance,
    addonCreditsBalance: 0,
  };
}

export function createSupabaseUserEntitlementRepo(
  client: SupabaseClient = supabase,
): UserEntitlementRepo {
  return {
    async countOwnedWorkspaces(userId) {
      const { count, error } = await client
        .from("workspaces")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);
      if (error) throw error;
      return count ?? 0;
    },

    async getUserBillingProfile(userId) {
      const { data, error } = await client
        .from("users")
        .select("id,email,credits_balance,subscription_tier,stripe_customer_id")
        .eq("id", userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;
      return parseRawUserRow(data as Record<string, unknown>);
    },

    async countUserSocialAccounts(userId, workspaceId, platform) {
      const { data, error } = await client
        .from("connected_accounts")
        .select("id, workspace_id, platform, status, workspaces!inner(user_id)")
        .eq("workspaces.user_id", userId)
        .neq("status", "disconnected");

      if (error) throw error;
      const rows = (data ?? []) as Array<{
        id: string;
        workspace_id: string;
        platform: string;
        status: string;
      }>;

      const hasExistingSlotInWorkspace = Boolean(
        workspaceId &&
          platform &&
          rows.some(
            (r) =>
              r.workspace_id === workspaceId &&
              r.platform.toLowerCase() === platform.toLowerCase(),
          ),
      );

      return {
        totalCount: rows.length,
        hasExistingSlotInWorkspace,
      };
    },

    async reserveOneCredit(userId) {
      for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
        const profile = await this.getUserBillingProfile(userId);
        if (!profile) {
          throw new EntitlementError({
            message: "User billing profile not found.",
            statusCode: 403,
            code: "USER_PROFILE_NOT_FOUND",
          });
        }

        // The live schema stores all generation credits in one balance.
        if (profile.creditsBalance >= 1) {
          const { data: updated, error } = await client
            .from("users")
            .update({ credits_balance: profile.creditsBalance - 1 })
            .eq("id", userId)
            .eq("credits_balance", profile.creditsBalance)
            .gte("credits_balance", 1)
            .select("id,email,credits_balance,subscription_tier,stripe_customer_id")
            .maybeSingle();

          if (error) throw error;
          if (updated) {
            const parsed = parseRawUserRow(updated as Record<string, unknown>);
            return {
              bucket: "primary",
              creditsBalance: parsed.creditsBalance,
              addonCreditsBalance: parsed.addonCreditsBalance,
            };
          }
          continue; // Concurrent update won; retry CAS loop.
        }

        throw new EntitlementError({
          message:
            profile.tier === "free_trial"
              ? "You've used your 3 free trial credits. Upgrade your plan to continue generating."
              : "You have no generation credits remaining. Upgrade your plan to continue generating.",
          statusCode: 402,
          code: "INSUFFICIENT_CREDITS",
          details: {
            creditsBalance: profile.creditsBalance,
            tier: profile.tier,
          },
        });
      }

      throw new EntitlementError({
        message: "Concurrent credit update conflict. Please retry.",
        statusCode: 409,
        code: "CONCURRENT_JOB_IN_PROGRESS",
      });
    },

    async refundOneCredit(userId, bucket) {
      for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
        const profile = await this.getUserBillingProfile(userId);
        if (!profile) {
          throw new EntitlementError({
            message: "User billing profile not found.",
            statusCode: 404,
            code: "USER_PROFILE_NOT_FOUND",
          });
        }

        void bucket;
        const { data: updated, error } = await client
          .from("users")
          .update({ credits_balance: profile.creditsBalance + 1 })
          .eq("id", userId)
          .eq("credits_balance", profile.creditsBalance)
          .select("id,email,credits_balance,subscription_tier,stripe_customer_id")
          .maybeSingle();

        if (error) throw error;
        if (updated) {
          const parsed = parseRawUserRow(updated as Record<string, unknown>);
          return {
            creditsBalance: parsed.creditsBalance,
            addonCreditsBalance: parsed.addonCreditsBalance,
          };
        }
      }

      throw new Error("Unable to refund credit due to concurrent updates.");
    },

    async resetMonthlyCredits(userId, tier) {
      // Free trial credits are strictly one-time and never reset.
      if (tier === "free_trial") {
        const current = await this.getUserBillingProfile(userId);
        return current?.creditsBalance ?? 0;
      }

      const plan = getPlanDefinition(tier);
      const { data, error } = await client
        .from("users")
        .update({
          credits_balance: plan.monthlyCredits,
          subscription_tier: tier,
        })
        .eq("id", userId)
        .select("id,email,credits_balance,subscription_tier,stripe_customer_id")
        .single();

      if (error) throw error;
      return parseRawUserRow(data as Record<string, unknown>).creditsBalance;
    },

  };
}
