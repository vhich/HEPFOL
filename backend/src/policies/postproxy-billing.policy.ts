import { env } from "../config/env";
import type { CreditStore } from "../services/credit.service";
import { getCreditRedis } from "../services/credit.service";
import { EntitlementError } from "../schemas/entitlement.schema";

const POSTPROXY_BILLING_SUSPENDED_KEY = "postproxy:billing:suspended";
const BILLING_SUSPENSION_TTL_SECONDS = 15 * 60; // Auto-rechecks after 15 mins unless env kill-switch is off.

export function createPostproxyBillingPolicy(deps?: {
  store?: CreditStore;
  envBillingActive?: boolean;
}) {
  const store = deps?.store ?? getCreditRedis();

  async function isPostproxyBillingActive(): Promise<boolean> {
    const envActive = deps?.envBillingActive ?? env.postproxyBillingActive;
    if (!envActive) return false;

    try {
      const suspended = await store.get(POSTPROXY_BILLING_SUSPENDED_KEY);
      return suspended !== "1";
    } catch {
      return envActive;
    }
  }

  async function assertPostproxyBillingActive(
    context: "publish" | "schedule" | "connect" = "publish",
  ): Promise<void> {
    const active = await isPostproxyBillingActive();
    if (active) return;

    const actionText =
      context === "connect"
        ? "Social account connections are temporarily paused"
        : "Publishing and scheduling are temporarily paused";

    throw new EntitlementError({
      message: `${actionText} due to an inactive or past-due Postproxy billing status.`,
      statusCode: 503,
      code: "POSTPROXY_BILLING_SUSPENDED",
    });
  }

  /**
   * Automatically trips the global Postproxy suspension guard when Postproxy
   * responds with a 402 or billing/subscription 403 error.
   */
  async function tripSuspensionOnBillingError(params: {
    status: number;
    code?: string;
    message?: string;
  }): Promise<boolean> {
    const normalizedCode = (params.code ?? "").toLowerCase();
    const normalizedMsg = (params.message ?? "").toLowerCase();

    const isBillingFailure =
      params.status === 402 ||
      (params.status === 403 &&
        (normalizedCode.includes("billing") ||
          normalizedCode.includes("subscription") ||
          normalizedCode.includes("payment") ||
          normalizedCode.includes("plan") ||
          normalizedMsg.includes("subscription") ||
          normalizedMsg.includes("payment")));

    if (!isBillingFailure) return false;

    await store
      .set(
        POSTPROXY_BILLING_SUSPENDED_KEY,
        "1",
        "EX",
        BILLING_SUSPENSION_TTL_SECONDS,
      )
      .catch(() => {});

    console.error("[postproxy:billing:suspended]", {
      status: params.status,
      code: params.code,
    });

    return true;
  }

  async function clearBillingSuspension(): Promise<void> {
    await store.del(POSTPROXY_BILLING_SUSPENDED_KEY).catch(() => {});
  }

  return {
    isPostproxyBillingActive,
    assertPostproxyBillingActive,
    tripSuspensionOnBillingError,
    clearBillingSuspension,
  };
}

export const postproxyBillingPolicy = createPostproxyBillingPolicy();
