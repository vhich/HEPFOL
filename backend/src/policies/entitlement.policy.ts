import type { FastifyReply, FastifyRequest } from "fastify";
import {
  CREDIT_PACKS,
  PLAN_CATALOG,
  PLAN_TIERS,
  getPlanDefinition,
  type PlanTier,
} from "../config/plans";
import {
  createSupabaseUserEntitlementRepo,
  type UserBillingProfile,
  type UserEntitlementRepo,
} from "../repositories/user-entitlement.repo";
import {
  EntitlementError,
  type UserEntitlementSnapshot,
} from "../schemas/entitlement.schema";
import {
  createPostproxyBillingPolicy,
  postproxyBillingPolicy,
} from "./postproxy-billing.policy";

declare module "fastify" {
  interface FastifyRequest {
    entitlements?: UserEntitlementSnapshot;
  }
}

export function createEntitlementPolicy(deps?: {
  repo?: UserEntitlementRepo;
  billingPolicy?: ReturnType<typeof createPostproxyBillingPolicy>;
}) {
  const repo = deps?.repo ?? createSupabaseUserEntitlementRepo();
  const billingPolicy = deps?.billingPolicy ?? postproxyBillingPolicy;

  function assertSubscriptionUsable(profile: UserBillingProfile): void {
    if (["past_due", "canceled", "expired"].includes(profile.subscriptionStatus)) {
      throw new EntitlementError({
        message: "Your subscription is inactive. Update your payment method to continue using paid features.",
        statusCode: 402,
        code: "SUBSCRIPTION_INACTIVE",
        details: {
          tier: profile.tier,
          subscriptionStatus: profile.subscriptionStatus,
        },
      });
    }
  }

  async function loadUserEntitlementSnapshot(
    userId: string,
  ): Promise<UserEntitlementSnapshot> {
    const [profile, accountStats, billingActive] = await Promise.all([
      repo.getUserBillingProfile(userId),
      repo.countUserSocialAccounts(userId),
      billingPolicy.isPostproxyBillingActive(),
    ]);

    if (!profile) {
      throw new EntitlementError({
        message: "Account billing profile could not be loaded.",
        statusCode: 403,
        code: "USER_PROFILE_NOT_FOUND",
      });
    }

    if (profile.isMalformedTier) {
      console.warn("[entitlement:malformed_tier]", {
        userId,
        fallbackTier: profile.tier,
      });
    }

    const plan = getPlanDefinition(profile.tier);
    const totalAvailableCredits =
      profile.creditsBalance + profile.addonCreditsBalance;
    const remainingSocialAccountSlots = Math.max(
      0,
      plan.maxSocialAccounts - accountStats.totalCount,
    );

    const trialMessage =
      profile.tier === "free_trial"
        ? totalAvailableCredits > 0
          ? `You have ${totalAvailableCredits} free credit${totalAvailableCredits === 1 ? "" : "s"} left to try Hepfol.`
          : "You've used your 3 free trial credits. Upgrade to Starter ($19/mo) or Creator ($39/mo) to keep generating."
        : null;

    const availablePlans = PLAN_TIERS.filter(
      (t) => t !== "free_trial" && PLAN_CATALOG[t].availableForSignup,
    ).map((t) => ({
      tier: PLAN_CATALOG[t].tier,
      displayName: PLAN_CATALOG[t].displayName,
      priceUsdMonthly: PLAN_CATALOG[t].priceUsdMonthly,
      monthlyCredits: PLAN_CATALOG[t].monthlyCredits,
      maxSocialAccounts: PLAN_CATALOG[t].maxSocialAccounts,
      maxWorkspaces: PLAN_CATALOG[t].maxWorkspaces,
    }));

    return {
      userId: profile.id,
      tier: profile.tier,
      displayName: plan.displayName,
      subscriptionStatus: profile.subscriptionStatus,
      creditsBalance: profile.creditsBalance,
      addonCreditsBalance: profile.addonCreditsBalance,
      totalAvailableCredits,
      maxSocialAccounts: plan.maxSocialAccounts,
      maxWorkspaces: plan.maxWorkspaces,
      connectedAccountsCount: accountStats.totalCount,
      remainingSocialAccountSlots,
      features: { ...plan.features },
      postproxyBillingActive: billingActive,
      trialMessage,
      creditPacks: CREDIT_PACKS.map((pack) => ({ ...pack })),
      availablePlans,
    };
  }

  async function assertCanTranscribe(userId: string): Promise<UserBillingProfile> {
    const profile = await repo.getUserBillingProfile(userId);
    if (!profile) {
      throw new EntitlementError({
        message: "Account billing profile not found.",
        statusCode: 403,
        code: "USER_PROFILE_NOT_FOUND",
      });
    }

    assertSubscriptionUsable(profile);

    const totalCredits = profile.creditsBalance + profile.addonCreditsBalance;
    if (totalCredits < 1) {
      throw new EntitlementError({
        message:
          "You have no generation credits remaining. Upgrade your plan to transcribe media.",
        statusCode: 402,
        code: "INSUFFICIENT_CREDITS",
        details: { tier: profile.tier, totalCredits },
      });
    }

    return profile;
  }

  async function assertCanGenerate(
    userId: string,
    input: { additionalInstructions?: string },
  ): Promise<UserBillingProfile> {
    const profile = await repo.getUserBillingProfile(userId);
    if (!profile) {
      throw new EntitlementError({
        message: "Account billing profile not found.",
        statusCode: 403,
        code: "USER_PROFILE_NOT_FOUND",
      });
    }

    assertSubscriptionUsable(profile);

    const plan = getPlanDefinition(profile.tier);
    const totalCredits = profile.creditsBalance + profile.addonCreditsBalance;

    if (totalCredits < 1) {
      throw new EntitlementError({
        message:
          "You have no generation credits remaining. Upgrade your plan to generate posts.",
        statusCode: 402,
        code: "INSUFFICIENT_CREDITS",
        details: { tier: profile.tier, totalCredits },
      });
    }

    if (
      input.additionalInstructions &&
      input.additionalInstructions.trim().length > 0 &&
      !plan.features.canUseCustomPrompts
    ) {
      throw new EntitlementError({
        message:
          "Custom prompts and brand voice instructions are available on Starter, Creator, and Pro plans.",
        statusCode: 403,
        code: "CUSTOM_PROMPTS_RESTRICTED",
        details: { tier: profile.tier },
      });
    }

    return profile;
  }

  async function assertCanConnectSocialAccount(
    userId: string,
    workspaceId: string,
    platform: string,
  ): Promise<void> {
    await billingPolicy.assertPostproxyBillingActive("connect");

    const profile = await repo.getUserBillingProfile(userId);
    if (!profile) {
      throw new EntitlementError({
        message: "Account billing profile not found.",
        statusCode: 403,
        code: "USER_PROFILE_NOT_FOUND",
      });
    }

    assertSubscriptionUsable(profile);

    const plan = getPlanDefinition(profile.tier);
    const { totalCount, hasExistingSlotInWorkspace } =
      await repo.countUserSocialAccounts(userId, workspaceId, platform);

    // Allow reconnecting an existing slot in the same workspace, while blocking new slots at cap.
    if (!hasExistingSlotInWorkspace && totalCount >= plan.maxSocialAccounts) {
      throw new EntitlementError({
        message: `Your ${plan.displayName} plan allows up to ${plan.maxSocialAccounts} connected social account${plan.maxSocialAccounts === 1 ? "" : "s"}. Upgrade to connect more.`,
        statusCode: 403,
        code: "SOCIAL_ACCOUNT_LIMIT_REACHED",
        details: {
          tier: profile.tier,
          maxSocialAccounts: plan.maxSocialAccounts,
          connectedAccountsCount: totalCount,
        },
      });
    }
  }

  async function assertCanScheduleOrPublish(userId: string): Promise<void> {
    await billingPolicy.assertPostproxyBillingActive("schedule");

    const profile = await repo.getUserBillingProfile(userId);
    if (!profile) {
      throw new EntitlementError({
        message: "Account billing profile not found.",
        statusCode: 403,
        code: "USER_PROFILE_NOT_FOUND",
      });
    }

    assertSubscriptionUsable(profile);

    const plan = getPlanDefinition(profile.tier);
    if (!plan.features.canSchedulePublish) {
      throw new EntitlementError({
        message:
          "Scheduling and auto-publishing are available on paid plans (Starter and Creator).",
        statusCode: 403,
        code: "SCHEDULING_NOT_ALLOWED",
        details: { tier: profile.tier },
      });
    }
  }

  async function assertCanCreateWorkspace(userId: string): Promise<void> {
    const profile = await repo.getUserBillingProfile(userId);
    if (!profile) {
      throw new EntitlementError({
        message: "Account billing profile could not be loaded.",
        statusCode: 403,
        code: "USER_PROFILE_NOT_FOUND",
      });
    }
    const plan = getPlanDefinition(profile.tier);
    const workspaceCount = await repo.countOwnedWorkspaces?.(userId);
    if (workspaceCount === undefined) {
      throw new EntitlementError({
        message: "Workspace limits could not be verified. Please try again.",
        statusCode: 503,
        code: "WORKSPACE_LIMIT_UNAVAILABLE",
      });
    }
    if (workspaceCount < plan.maxWorkspaces) return;

    throw new EntitlementError({
      message:
        profile.tier === "free_trial"
          ? "Your Free Trial includes one default workspace. Upgrade to a paid plan to create another workspace."
          : `Your ${plan.displayName} plan allows up to ${plan.maxWorkspaces} workspaces. Upgrade to create more.`,
      statusCode: 403,
      code: "WORKSPACE_LIMIT_REACHED",
      details: {
        tier: profile.tier,
        maxWorkspaces: plan.maxWorkspaces,
        workspaceCount,
      },
    });
  }

  function assertPlanAvailableForRollout(targetTier: PlanTier): void {
    const plan = getPlanDefinition(targetTier);
    if (!plan.availableForSignup) {
      throw new EntitlementError({
        message: `${plan.displayName} plan is not enabled in the current launch rollout.`,
        statusCode: 403,
        code: "PLAN_NOT_AVAILABLE",
        details: { tier: targetTier },
      });
    }
  }

  return {
    loadUserEntitlementSnapshot,
    assertCanTranscribe,
    assertCanGenerate,
    assertCanConnectSocialAccount,
    assertCanScheduleOrPublish,
    assertCanCreateWorkspace,
    assertPlanAvailableForRollout,
  };
}

export const entitlementPolicy = createEntitlementPolicy();

/** Fastify preHandler guarding `/ai/transcribe` so 0-credit users cannot burn Whisper spend. */
export async function requireTranscriptionEntitlement(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const userId = request.user?.id;
  if (!userId) {
    reply.code(401).send({ success: false, error: "Unauthorized." });
    return;
  }

  try {
    await entitlementPolicy.assertCanTranscribe(userId);
  } catch (err) {
    if (err instanceof EntitlementError) {
      reply.code(err.statusCode).send({
        success: false,
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }
    throw err;
  }
}

/** Fastify preHandler populating `request.entitlements` or failing on missing profile. */
export async function attachUserEntitlements(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const userId = request.user?.id;
  if (!userId) {
    reply.code(401).send({ success: false, error: "Unauthorized." });
    return;
  }

  try {
    request.entitlements =
      await entitlementPolicy.loadUserEntitlementSnapshot(userId);
  } catch (err) {
    if (err instanceof EntitlementError) {
      reply.code(err.statusCode).send({
        success: false,
        error: err.message,
        code: err.code,
      });
      return;
    }
    throw err;
  }
}
