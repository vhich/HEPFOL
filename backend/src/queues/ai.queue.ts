import crypto from "node:crypto";
import { Queue } from "bullmq";
import type { PlanTier } from "../config/plans";
import type { SocialChannel } from "../lib/mediaValidation";
import { createRedisConnection } from "../lib/redis";
import type { CreditBucket } from "../repositories/user-entitlement.repo";
import type { GenerationResult } from "../services/generation.service";
import type { TranscriptionResult } from "../services/transcription.service";

export const TRANSCRIPTION_QUEUE_NAME = "ai-transcription";
export const GENERATION_QUEUE_NAME = "ai-generation";

export type TranscriptionJobData = {
  userId: string;
  tempFilePath: string;
  tempWorkDir: string;
  language?: string;
};

export type GenerationJobData = {
  userId: string;
  tier?: PlanTier;
  creditBucket?: CreditBucket;
  transcript: string;
  channels: SocialChannel[];
  tone: string;
  language: string;
  additionalInstructions?: string;
};

const defaultJobOptions = {
  attempts: 2,
  backoff: { type: "exponential" as const, delay: 3_000 },
  removeOnComplete: { age: 3600, count: 500 },
  removeOnFail: { age: 3600, count: 500 },
};

const transcriptionQueueConnection = createRedisConnection(
  "queue-transcription",
  "queue",
);
const generationQueueConnection = createRedisConnection(
  "queue-generation",
  "queue",
);

export const transcriptionQueue = new Queue<
  TranscriptionJobData,
  TranscriptionResult
>(TRANSCRIPTION_QUEUE_NAME, {
  // Cast avoids duplicate ioredis type-resolution mismatches across BullMQ deps.
  connection: transcriptionQueueConnection as never,
  defaultJobOptions,
});

export const generationQueue = new Queue<GenerationJobData, GenerationResult>(
  GENERATION_QUEUE_NAME,
  {
    connection: generationQueueConnection as never,
    defaultJobOptions,
  },
);

/** Generates a 128-bit unpredictable BullMQ job ID (never contains ':'). */
function createSecureJobId(): string {
  return crypto.randomBytes(16).toString("hex");
}

export async function enqueueTranscriptionJob(
  data: TranscriptionJobData,
): Promise<string> {
  const jobId = createSecureJobId();
  await transcriptionQueue.add("transcribe-media", data, { jobId });
  return jobId;
}

export async function enqueueGenerationJob(
  data: GenerationJobData,
): Promise<string> {
  const jobId = createSecureJobId();
  await generationQueue.add("generate-posts", data, { jobId });
  return jobId;
}

/**
 * Fetches a job ONLY if `job.data.userId` strictly matches the authenticated user.
 * Returns null when missing or owned by another user to avoid leaking job existence.
 */
export async function getOwnedAiJobStatus(
  queueType: "transcription" | "generation",
  jobId: string,
  userId: string,
) {
  const queue =
    queueType === "transcription" ? transcriptionQueue : generationQueue;
  const job = await queue.getJob(jobId);

  if (!job || job.data?.userId !== userId) {
    return null;
  }

  const state = await job.getState();

  return {
    jobId: job.id,
    queue: queueType,
    status: state,
    progress: job.progress,
    result: state === "completed" ? job.returnvalue : undefined,
    // Expose only sanitized failure messages, never raw stack traces or provider secrets.
    error:
      state === "failed"
        ? job.failedReason || "Processing failed."
        : undefined,
  };
}

export async function closeAiQueues(): Promise<void> {
  await Promise.all([transcriptionQueue.close(), generationQueue.close()]);
}
