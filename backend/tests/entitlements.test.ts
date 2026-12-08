import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import {
  PLAN_CATALOG,
  normalizeSubscriptionTier,
  type PlanTier,
} from "../src/config/plans";
import { createEntitlementPolicy } from "../src/policies/entitlement.policy";
import { createPostproxyBillingPolicy } from "../src/policies/postproxy-billing.policy";
import type {
  CreditBucket,
  UserBillingProfile,
  UserEntitlementRepo,
} from "../src/repositories/user-entitlement.repo";
import { EntitlementError } from "../src/schemas/entitlement.schema";
import { createCreditService, type CreditStore } from "../src/services/credit.service";
import { createGenerationOrchestrator } from "../src/services/generation.service";
import { createModelRouterService } from "../src/services/model-router.service";

function createMemoryCreditStore(): CreditStore {
  const data = new Map<string, string>();
  return {
    async get(key) {
      return data.get(key) ?? null;
    },
    async set(key, value, ...args) {
      const hasNx = args.includes("NX");
      if (hasNx && data.has(key)) return null;
      data.set(key, value);
      return "OK";
    },
    async del(...keys) {
      let deleted = 0;
      for (const k of keys) {
        if (data.delete(k)) deleted += 1;
      }
      return deleted;
    },
  };
}

function createMemoryEntitlementRepo(
  initialUsers: UserBillingProfile[],
  initialAccounts: Array<{
    userId: string;
    workspaceId: string;
    platform: string;
    status: string;
  }> = [],
  initialWorkspaceCounts: Record<string, number> = {},
): UserEntitlementRepo {
  const users = new Map(initialUsers.map((u) => [u.id, { ...u }]));

  return {
    async countOwnedWorkspaces(userId) {
      return initialWorkspaceCounts[userId] ?? 0;
    },
    async getUserBillingProfile(userId) {
      const u = users.get(userId);
      return u ? { ...u } : null;
    },
    async countUserSocialAccounts(userId, workspaceId, platform) {
      const active = initialAccounts.filter(
        (a) => a.userId === userId && a.status !== "disconnected",
      );
      const hasExistingSlotInWorkspace = Boolean(
        workspaceId &&
          platform &&
          active.some(
            (a) =>
              a.workspaceId === workspaceId &&
              a.platform.toLowerCase() === platform.toLowerCase(),
          ),
      );
      return { totalCount: active.length, hasExistingSlotInWorkspace };
    },
    async reserveOneCredit(userId) {
      const user = users.get(userId);
      if (!user) {
        throw new EntitlementError({
          message: "User billing profile not found.",
          statusCode: 403,
          code: "USER_PROFILE_NOT_FOUND",
        });
      }
      if (user.creditsBalance >= 1) {
        user.creditsBalance -= 1;
        return {
          bucket: "primary" as CreditBucket,
          creditsBalance: user.creditsBalance,
          addonCreditsBalance: user.addonCreditsBalance,
        };
      }
      if (user.hasAddonCreditsColumn && user.addonCreditsBalance >= 1) {
        user.addonCreditsBalance -= 1;
        return {
          bucket: "addon" as CreditBucket,
          creditsBalance: user.creditsBalance,
          addonCreditsBalance: user.addonCreditsBalance,
        };
      }
      throw new EntitlementError({
        message: "Insufficient credits.",
        statusCode: 402,
        code: "INSUFFICIENT_CREDITS",
      });
    },
    async refundOneCredit(userId, bucket) {
      const user = users.get(userId);
      if (!user) throw new Error("User missing");
      if (bucket === "addon" && user.hasAddonCreditsColumn) {
        user.addonCreditsBalance += 1;
      } else {
        user.creditsBalance += 1;
      }
      return {
        creditsBalance: user.creditsBalance,
        addonCreditsBalance: user.addonCreditsBalance,
      };
    },
    async resetMonthlyCredits(userId, tier) {
      const user = users.get(userId);
      if (!user) throw new Error("User missing");
      if (tier === "free_trial") return user.creditsBalance;
      user.creditsBalance = PLAN_CATALOG[tier].monthlyCredits;
      user.tier = tier;
      return user.creditsBalance;
    },
    async addAddonCredits(userId, creditsToAdd) {
      const user = users.get(userId);
      if (!user) throw new Error("User missing");
      if (user.hasAddonCreditsColumn) {
        user.addonCreditsBalance += creditsToAdd;
        return user.addonCreditsBalance;
      }
      user.creditsBalance += creditsToAdd;
      return user.creditsBalance;
    },
  };
}

describe("Plan normalization & model routing", () => {
  it("maps 'free' to free_trial and flags malformed plan metadata safely", () => {
    assert.deepEqual(normalizeSubscriptionTier("free"), {
      tier: "free_trial",
      isMalformed: false,
    });
    assert.deepEqual(normalizeSubscriptionTier("starter"), {
      tier: "starter",
      isMalformed: false,
    });
    assert.deepEqual(normalizeSubscriptionTier("enterprise_invalid"), {
      tier: "free_trial",
      isMalformed: true,
    });
  });

  it("routes all launch tiers to cost-efficient gpt-4o-mini and whisper-1", () => {
    const router = createModelRouterService();
    const tiers: PlanTier[] = ["free_trial", "starter", "creator", "pro"];
    for (const tier of tiers) {
      assert.equal(router.resolveGenerationModel(tier), "gpt-4o-mini");
      assert.equal(router.resolveTranscriptionModel(tier), "whisper-1");
    }
  });
});

describe("Entitlement policies & feature gates", () => {
  it("enforces Free Trial gates: 0-credit stop, custom prompts blocked, scheduling blocked, 2 social accounts across workspaces", async () => {
    const userId = crypto.randomUUID();
    const ws1 = crypto.randomUUID();
    const ws2 = crypto.randomUUID();

    const repo = createMemoryEntitlementRepo(
      [
        {
          id: userId,
          email: "trial@example.com",
          tier: "free_trial",
          isMalformedTier: false,
          subscriptionStatus: "active",
          creditsBalance: 3,
          addonCreditsBalance: 0,
          hasAddonCreditsColumn: false,
        },
      ],
      [
        { userId, workspaceId: ws1, platform: "twitter", status: "active" },
        { userId, workspaceId: ws1, platform: "instagram", status: "active" },
      ],
    );

    const billingPolicy = createPostproxyBillingPolicy({
      store: createMemoryCreditStore(),
      envBillingActive: true,
    });
    const policy = createEntitlementPolicy({ repo, billingPolicy });

    // Custom prompts blocked on Free Trial.
    await assert.rejects(
      () =>
        policy.assertCanGenerate(userId, {
          additionalInstructions: "Use my brand voice",
        }),
      (err: unknown) =>
        err instanceof EntitlementError &&
        err.code === "CUSTOM_PROMPTS_RESTRICTED",
    );

    // Scheduling blocked on Free Trial.
    await assert.rejects(
      () => policy.assertCanScheduleOrPublish(userId),
      (err: unknown) =>
        err instanceof EntitlementError && err.code === "SCHEDULING_NOT_ALLOWED",
    );

    // Connecting a 3rd account in a different workspace is blocked at cap 2.
    await assert.rejects(
      () => policy.assertCanConnectSocialAccount(userId, ws2, "linkedin"),
      (err: unknown) =>
        err instanceof EntitlementError &&
        err.code === "SOCIAL_ACCOUNT_LIMIT_REACHED",
    );

    // Reconnecting the existing slot in ws1 is allowed.
    await policy.assertCanConnectSocialAccount(userId, ws1, "twitter");

    // Hard stop at 0 credits on both transcribe and generate.
    await repo.reserveOneCredit(userId);
    await repo.reserveOneCredit(userId);
    await repo.reserveOneCredit(userId);

    await assert.rejects(
      () => policy.assertCanTranscribe(userId),
      (err: unknown) =>
        err instanceof EntitlementError && err.code === "INSUFFICIENT_CREDITS",
    );
    await assert.rejects(
      () => policy.assertCanGenerate(userId, {}),
      (err: unknown) =>
        err instanceof EntitlementError && err.code === "INSUFFICIENT_CREDITS",
    );
  });

  it("enforces paid subscription status, launch rollout flag, and Postproxy billing suspension", async () => {
    const userId = crypto.randomUUID();
    const repo = createMemoryEntitlementRepo([
      {
        id: userId,
        email: "creator@example.com",
        tier: "creator",
        isMalformedTier: false,
        subscriptionStatus: "past_due",
        creditsBalance: 20,
        addonCreditsBalance: 0,
        hasAddonCreditsColumn: false,
      },
    ]);

    const store = createMemoryCreditStore();
    const billingPolicy = createPostproxyBillingPolicy({
      store,
      envBillingActive: true,
    });
    const policy = createEntitlementPolicy({ repo, billingPolicy });

    await assert.rejects(
      () => policy.assertCanGenerate(userId, { additionalInstructions: "Ok" }),
      (err: unknown) =>
        err instanceof EntitlementError && err.code === "SUBSCRIPTION_INACTIVE",
    );

    // Pro tier gated behind launch flag by default.
    assert.throws(
      () => policy.assertPlanAvailableForRollout("pro"),
      (err: unknown) =>
        err instanceof EntitlementError && err.code === "PLAN_NOT_AVAILABLE",
    );

    // Postproxy 402 trips global suspension and blocks publishing/scheduling/connections.
    const tripped = await billingPolicy.tripSuspensionOnBillingError({
      status: 402,
      code: "payment_failed",
    });
    assert.equal(tripped, true);

    await assert.rejects(
      () => billingPolicy.assertPostproxyBillingActive("publish"),
      (err: unknown) =>
        err instanceof EntitlementError &&
        err.code === "POSTPROXY_BILLING_SUSPENDED",
    );
  });

  it("limits workspace creation by plan while preserving paid workspace quotas", async () => {
    const freeUserId = crypto.randomUUID();
    const starterUserId = crypto.randomUUID();
    const repo = createMemoryEntitlementRepo(
      [
        {
          id: freeUserId,
          email: null,
          tier: "free_trial",
          isMalformedTier: false,
          subscriptionStatus: "active",
          creditsBalance: 3,
          addonCreditsBalance: 0,
        },
        {
          id: starterUserId,
          email: null,
          tier: "starter",
          isMalformedTier: false,
          subscriptionStatus: "active",
          creditsBalance: 15,
          addonCreditsBalance: 0,
        },
      ],
      [],
      { [freeUserId]: 1, [starterUserId]: 1 },
    );
    const policy = createEntitlementPolicy({ repo });

    await assert.rejects(
      () => policy.assertCanCreateWorkspace(freeUserId),
      (error: unknown) =>
        error instanceof EntitlementError &&
        error.code === "WORKSPACE_LIMIT_REACHED",
    );
    await policy.assertCanCreateWorkspace(starterUserId);
  });
});

describe("Credit accounting, idempotency, concurrency & refunds", () => {
  it("reserves 1 credit idempotently, rejects concurrent overspend, and refunds once on failure", async () => {
    const userId = crypto.randomUUID();
    const repo = createMemoryEntitlementRepo([
      {
        id: userId,
        email: "starter@example.com",
        tier: "starter",
        isMalformedTier: false,
        subscriptionStatus: "active",
        creditsBalance: 1,
        addonCreditsBalance: 1,
        hasAddonCreditsColumn: true,
      },
    ]);

    const store = createMemoryCreditStore();
    const billingPolicy = createPostproxyBillingPolicy({
      store,
      envBillingActive: true,
    });
    const policy = createEntitlementPolicy({ repo, billingPolicy });
    const credits = createCreditService({ repo, store });

    let enqueuedCount = 0;
    const orchestrator = createGenerationOrchestrator({
      policy,
      credits,
      enqueue: async () => {
        enqueuedCount += 1;
        return `job_${enqueuedCount}`;
      },
    });

    const payload = {
      transcript: "This is a sufficiently long transcript for social generation.",
      channels: ["linkedin" as const],
      tone: "Professional & Engaging",
      language: "English",
      additionalInstructions: "Include a clear CTA",
    };

    // First call consumes primary credit (1 -> 0); add-on remains 1.
    const first = await orchestrator.enqueueRepurposingGeneration({
      userId,
      payload,
      idempotencyKey: "req_key_12345",
    });
    assert.equal(first.reused, false);
    assert.equal(first.creditReserved, 1);
    assert.equal(first.creditsRemaining, 1);

    // Duplicate call with same idempotencyKey reuses job_1 and reserves 0 credits.
    const replay = await orchestrator.enqueueRepurposingGeneration({
      userId,
      payload,
      idempotencyKey: "req_key_12345",
    });
    assert.equal(replay.reused, true);
    assert.equal(replay.jobId, "job_1");
    assert.equal(replay.creditReserved, 0);
    assert.equal(enqueuedCount, 1);

    // Second unique job consumes the non-expiring add-on credit (1 -> 0).
    const second = await orchestrator.enqueueRepurposingGeneration({
      userId,
      payload,
      idempotencyKey: "req_key_67890",
    });
    assert.equal(second.creditsRemaining, 0);

    // Third unique job is hard-stopped at 0 credits.
    await assert.rejects(
      () =>
        orchestrator.enqueueRepurposingGeneration({
          userId,
          payload,
          idempotencyKey: "req_key_99999",
        }),
      (err: unknown) =>
        err instanceof EntitlementError && err.code === "INSUFFICIENT_CREDITS",
    );

    // Worker permanent failure refunds job_2 back to addon bucket exactly once.
    const refunded1 = await credits.refundCreditForFailedJob({
      userId,
      jobId: "job_2",
      bucket: "addon",
      reason: "openai_error",
    });
    const refunded2 = await credits.refundCreditForFailedJob({
      userId,
      jobId: "job_2",
      bucket: "addon",
      reason: "duplicate_retry",
    });

    assert.equal(refunded1, true);
    assert.equal(refunded2, false);

    const afterRefund = await repo.getUserBillingProfile(userId);
    assert.equal(afterRefund?.creditsBalance, 0);
    assert.equal(afterRefund?.addonCreditsBalance, 1);
  });

  it("never resets free_trial credits and preserves add-ons on monthly reset", async () => {
    const freeUser = crypto.randomUUID();
    const starterUser = crypto.randomUUID();
    const repo = createMemoryEntitlementRepo([
      {
        id: freeUser,
        email: "free@example.com",
        tier: "free_trial",
        isMalformedTier: false,
        subscriptionStatus: "active",
        creditsBalance: 0,
        addonCreditsBalance: 0,
        hasAddonCreditsColumn: true,
      },
      {
        id: starterUser,
        email: "starter@example.com",
        tier: "starter",
        isMalformedTier: false,
        subscriptionStatus: "active",
        creditsBalance: 4,
        addonCreditsBalance: 10,
        hasAddonCreditsColumn: true,
      },
    ]);

    assert.equal(await repo.resetMonthlyCredits(freeUser, "free_trial"), 0);
    assert.equal(await repo.resetMonthlyCredits(starterUser, "starter"), 15);
    const starterProfile = await repo.getUserBillingProfile(starterUser);
    assert.equal(starterProfile?.addonCreditsBalance, 10);
  });
});
