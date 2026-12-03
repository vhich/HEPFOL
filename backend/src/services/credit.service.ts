import type Redis from "ioredis";
import { createRedisConnection } from "../lib/redis";
import {
  createSupabaseUserEntitlementRepo,
  type CreditBucket,
  type CreditReservationResult,
  type UserEntitlementRepo,
} from "../repositories/user-entitlement.repo";
import { EntitlementError } from "../schemas/entitlement.schema";

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const IDEMPOTENCY_LOCK_TTL_SECONDS = 30;
const REFUND_GUARD_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface CreditStore {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    ...args: Array<string | number>
  ): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
}

let sharedCreditRedis: Redis | null = null;

export function getCreditRedis(): CreditStore {
  if (!sharedCreditRedis) {
    sharedCreditRedis = createRedisConnection("credit-accounting", "queue");
  }
  const redis = sharedCreditRedis;
  return {
    get: (key) => redis.get(key),
    set: (key, value, ...args) =>
      (redis.set as (...a: unknown[]) => Promise<unknown>)(key, value, ...args),
    del: (...keys) => redis.del(...keys),
  };
}

export type CreditReservationOutcome =
  | {
      reused: true;
      jobId: string;
    }
  | {
      reused: false;
      reservation: CreditReservationResult;
      lockKey: string | null;
      idemKey: string | null;
    };

export function createCreditService(deps?: {
  repo?: UserEntitlementRepo;
  store?: CreditStore;
}) {
  const repo = deps?.repo ?? createSupabaseUserEntitlementRepo();
  const store = deps?.store ?? getCreditRedis();

  return {
    /**
     * Checks idempotency (when supplied), prevents duplicate in-flight submits,
     * and atomically reserves 1 credit before a generation job is queued.
     */
    async reserveCreditForGeneration(params: {
      userId: string;
      idempotencyKey?: string;
    }): Promise<CreditReservationOutcome> {
      const { userId, idempotencyKey } = params;

      let idemKey: string | null = null;
      let lockKey: string | null = null;

      if (idempotencyKey) {
        idemKey = `ai:credit:idem:${userId}:${idempotencyKey}`;
        const existingJobId = await store.get(idemKey);
        if (existingJobId) {
          return { reused: true, jobId: existingJobId };
        }

        lockKey = `ai:credit:lock:${userId}:${idempotencyKey}`;
        const acquired = await store.set(
          lockKey,
          "1",
          "EX",
          IDEMPOTENCY_LOCK_TTL_SECONDS,
          "NX",
        );

        if (!acquired) {
          throw new EntitlementError({
            message:
              "A matching repurposing request is already being queued. Please wait.",
            statusCode: 409,
            code: "CONCURRENT_JOB_IN_PROGRESS",
          });
        }

        // Re-check after acquiring lock in case previous request finished right before NX.
        const postLockJobId = await store.get(idemKey);
        if (postLockJobId) {
          await store.del(lockKey).catch(() => {});
          return { reused: true, jobId: postLockJobId };
        }
      }

      try {
        const reservation = await repo.reserveOneCredit(userId);
        return {
          reused: false,
          reservation,
          lockKey,
          idemKey,
        };
      } catch (err) {
        if (lockKey) {
          await store.del(lockKey).catch(() => {});
        }
        throw err;
      }
    },

    /** Records the queued jobId under the idempotency key and releases the short lock. */
    async finalizeReservation(params: {
      jobId: string;
      idemKey: string | null;
      lockKey: string | null;
    }): Promise<void> {
      try {
        if (params.idemKey) {
          await store.set(
            params.idemKey,
            params.jobId,
            "EX",
            IDEMPOTENCY_TTL_SECONDS,
          );
        }
      } finally {
        if (params.lockKey) {
          await store.del(params.lockKey).catch(() => {});
        }
      }
    },

    /** Releases the idempotency lock and refunds the reserved credit if enqueue itself failed. */
    async rollbackUnqueuedReservation(params: {
      userId: string;
      bucket: CreditBucket;
      lockKey: string | null;
    }): Promise<void> {
      try {
        await repo.refundOneCredit(params.userId, params.bucket);
      } finally {
        if (params.lockKey) {
          await store.del(params.lockKey).catch(() => {});
        }
      }
    },

    /**
     * Refunds 1 credit when a queued AI generation job permanently fails.
     * Guarded by a Redis NX key so retries or duplicate handlers never double-refund.
     */
    async refundCreditForFailedJob(params: {
      userId: string;
      jobId: string;
      bucket?: CreditBucket;
      reason?: string;
    }): Promise<boolean> {
      const refundGuardKey = `ai:credit:refunded:${params.jobId}`;
      const acquired = await store.set(
        refundGuardKey,
        "1",
        "EX",
        REFUND_GUARD_TTL_SECONDS,
        "NX",
      );

      if (!acquired) {
        return false;
      }

      try {
        await repo.refundOneCredit(params.userId, params.bucket ?? "primary");
        console.info("[credit:refunded]", {
          userId: params.userId,
          jobId: params.jobId,
          bucket: params.bucket ?? "primary",
          reason: params.reason ?? "job_failed",
        });
        return true;
      } catch (err) {
        await store.del(refundGuardKey).catch(() => {});
        throw err;
      }
    },
  };
}

export const creditService = createCreditService();
