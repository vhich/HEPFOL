import fs from "node:fs/promises";
import path from "node:path";
import { UnrecoverableError, Worker, type Job } from "bullmq";
import { createRedisConnection } from "../lib/redis";
import {
  GENERATION_QUEUE_NAME,
  TRANSCRIPTION_QUEUE_NAME,
  type GenerationJobData,
  type TranscriptionJobData,
} from "../queues/ai.queue";
import {
  generateSocialPosts,
  type GenerationResult,
} from "../services/generation.service";
import { creditService } from "../services/credit.service";
import {
  transcribeMedia,
  type TranscriptionResult,
} from "../services/transcription.service";
import { removeDirectory } from "../services/upload/file-utils";

let transcriptionWorker: Worker<TranscriptionJobData, TranscriptionResult> | null =
  null;
let generationWorker: Worker<GenerationJobData, GenerationResult> | null = null;

async function handleTranscriptionJob(
  job: Job<TranscriptionJobData, TranscriptionResult>,
): Promise<TranscriptionResult> {
  const { userId, tempFilePath, tempWorkDir, language } = job.data;

  if (!userId) {
    throw new UnrecoverableError("Missing user ownership context.");
  }

  let shouldCleanup = false;

  try {
    await job.updateProgress(10);

    if (!tempFilePath || !tempWorkDir) {
      throw new UnrecoverableError("No temporary audio source provided.");
    }

    // Defense-in-depth: ensure the queued temp file sits inside its isolated workDir.
    const resolvedInput = path.resolve(tempFilePath);
    const resolvedWorkDir = path.resolve(tempWorkDir);
    if (!resolvedInput.startsWith(resolvedWorkDir + path.sep)) {
      throw new UnrecoverableError("Invalid temporary media path.");
    }

    try {
      await fs.access(resolvedInput);
    } catch {
      throw new UnrecoverableError("Source media file is no longer available.");
    }

    await job.updateProgress(40);
    const result = await transcribeMedia({
      inputPath: resolvedInput,
      workDir: resolvedWorkDir,
      language,
    });
    await job.updateProgress(100);

    shouldCleanup = true;
    return result;
  } catch (err) {
    const isUnrecoverable = err instanceof UnrecoverableError;
    const maxAttempts = job.opts.attempts ?? 1;
    const hasMoreAttempts =
      !isUnrecoverable && job.attemptsMade + 1 < maxAttempts;

    // Keep tempWorkDir on disk while BullMQ still has retries remaining;
    // clean up immediately on unrecoverable or final-attempt failures.
    shouldCleanup = !hasMoreAttempts;

    console.error("[worker:transcription] job failed", {
      jobId: job.id,
      attempt: job.attemptsMade + 1,
      maxAttempts,
      message: err instanceof Error ? err.message : "Unknown error",
    });

    // Expose only a generic, non-sensitive message for BullMQ failedReason.
    if (isUnrecoverable) {
      throw new UnrecoverableError("Transcription failed.");
    }
    throw new Error("Transcription failed.");
  } finally {
    if (shouldCleanup) {
      await removeDirectory(tempWorkDir);
    }
  }
}

async function handleGenerationJob(
  job: Job<GenerationJobData, GenerationResult>,
): Promise<GenerationResult> {
  const {
    userId,
    tier,
    creditBucket,
    transcript,
    channels,
    tone,
    language,
    additionalInstructions,
  } = job.data;

  if (!userId) {
    throw new UnrecoverableError("Missing user ownership context.");
  }

  try {
    await job.updateProgress(40);
    const result = await generateSocialPosts(
      {
        transcript,
        channels,
        tone,
        language,
        additionalInstructions,
      },
      { tier },
    );
    await job.updateProgress(100);

    return result;
  } catch (err) {
    const isUnrecoverable = err instanceof UnrecoverableError;
    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalAttempt =
      isUnrecoverable || job.attemptsMade + 1 >= maxAttempts;

    console.error("[worker:generation] job failed", {
      jobId: job.id,
      attempt: job.attemptsMade + 1,
      maxAttempts,
      message: err instanceof Error ? err.message : "Unknown error",
    });

    if (isFinalAttempt && job.id) {
      await creditService
        .refundCreditForFailedJob({
          userId,
          jobId: String(job.id),
          bucket: creditBucket,
          reason: err instanceof Error ? err.message : "generation_failed",
        })
        .catch((refundErr) => {
          console.error("[worker:generation] credit refund failed", {
            jobId: job.id,
            message:
              refundErr instanceof Error ? refundErr.message : "Unknown error",
          });
        });
    }

    if (isUnrecoverable) {
      throw new UnrecoverableError("Content generation failed.");
    }
    throw new Error("Content generation failed.");
  }
}

/** Starts BullMQ workers for transcription and social post generation. */
export function startAiWorkers(): void {
  if (!transcriptionWorker) {
    const conn = createRedisConnection("worker-transcription", "worker");
    transcriptionWorker = new Worker<TranscriptionJobData, TranscriptionResult>(
      TRANSCRIPTION_QUEUE_NAME,
      handleTranscriptionJob,
      {
        connection: conn as never,
        concurrency: 2,
      },
    );

    transcriptionWorker.on("error", (err) => {
      console.error("[worker:transcription] runtime error:", err.message);
    });
  }

  if (!generationWorker) {
    const conn = createRedisConnection("worker-generation", "worker");
    generationWorker = new Worker<GenerationJobData, GenerationResult>(
      GENERATION_QUEUE_NAME,
      handleGenerationJob,
      {
        connection: conn as never,
        concurrency: 4,
      },
    );

    generationWorker.on("error", (err) => {
      console.error("[worker:generation] runtime error:", err.message);
    });
  }
}

export async function stopAiWorkers(): Promise<void> {
  await Promise.all([
    transcriptionWorker?.close(),
    generationWorker?.close(),
  ]);
  transcriptionWorker = null;
  generationWorker = null;
}
