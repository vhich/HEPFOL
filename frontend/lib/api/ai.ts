import { apiRequest, toJsonBody } from "./client";
import { JOB_POLL_INTERVAL_MS, JOB_POLL_TIMEOUT_MS } from "./config";
import type {
  AiEnqueueResponse,
  AiJobState,
  AiJobStatus,
  AiQueueType,
  GenerationPayload,
  GenerationResult,
  TranscribeAssetPayload,
  TranscriptionResult,
} from "./types";

/** BullMQ states after which a job will never change again. */
export const AI_TERMINAL_STATES: readonly AiJobState[] = [
  "completed",
  "failed",
];

export function isTerminalAiState(state: AiJobState): boolean {
  return AI_TERMINAL_STATES.includes(state);
}

/**
 * Enqueues a Whisper transcription job for an already-uploaded project asset.
 *
 * Raw file uploads go through `transcribeFile`; the backend differentiates the
 * two shapes on the same endpoint by `Content-Type`.
 */
export async function transcribeAsset(
  payload: TranscribeAssetPayload,
): Promise<AiEnqueueResponse> {
  return apiRequest<AiEnqueueResponse>("/ai/transcribe", {
    method: "POST",
    body: toJsonBody(payload),
  });
}

/** Enqueues a Whisper transcription job from a direct audio/video upload. */
export async function transcribeFile(
  file: File,
  language?: string,
): Promise<AiEnqueueResponse> {
  const formData = new FormData();

  if (language) {
    formData.append("language", language);
  }

  formData.append("file", file, file.name);

  return apiRequest<AiEnqueueResponse>("/ai/transcribe", {
    method: "POST",
    body: formData,
  });
}

/**
 * Enqueues a GPT-4o-mini generation job.
 *
 * Validation is enforced server-side (`generationPayloadSchema`): transcript
 * ≥ 10 chars, ≥ 1 channel, tone ≤ 80 chars, language ≤ 60 chars.
 */
export async function generatePosts(
  payload: GenerationPayload,
): Promise<AiEnqueueResponse> {
  return apiRequest<AiEnqueueResponse>("/ai/generate", {
    method: "POST",
    body: toJsonBody(payload),
  });
}

/** Reads BullMQ job state, scoped server-side to the authenticated owner. */
export async function getAiJobStatus<R>(
  queue: AiQueueType,
  jobId: string,
): Promise<AiJobStatus<R>> {
  return apiRequest<AiJobStatus<R>>(
    `/ai/jobs/${queue}/${encodeURIComponent(jobId)}`,
  );
}

export type PollOptions = {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (status: AiJobStatus<unknown>) => void;
};

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Polling aborted.", "AbortError"));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Polling aborted.", "AbortError"));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Polls an AI job until BullMQ reports `completed` or `failed`.
 *
 * Resolves with the job result; rejects with the sanitized worker error, an
 * `AbortError`, or a timeout message.
 */
export async function pollAiJob<R>(
  queue: AiQueueType,
  jobId: string,
  options: PollOptions = {},
): Promise<R> {
  const {
    intervalMs = JOB_POLL_INTERVAL_MS,
    timeoutMs = JOB_POLL_TIMEOUT_MS,
    signal,
    onProgress,
  } = options;

  const startedAt = Date.now();

  for (;;) {
    const status = await getAiJobStatus<R>(queue, jobId);

    if (status.status === "completed") {
      if (status.result === undefined) {
        throw new Error("The job finished without returning a result.");
      }
      return status.result;
    }

    if (status.status === "failed") {
      throw new Error(status.error || "The AI job failed.");
    }

    if (Date.now() - startedAt >= timeoutMs) {
      throw new Error(
        "This is taking longer than expected. Check your workspace in a moment.",
      );
    }

    onProgress?.(status);
    await delay(intervalMs, signal);
  }
}

/** Convenience wrapper: enqueue a transcript-based generation job and await it. */
export async function generateAndWait(
  payload: GenerationPayload,
  options: PollOptions = {},
) {
  const { jobId } = await generatePosts(payload);
  return pollAiJob<GenerationResult>("generation", jobId, options);
}

/** Convenience wrapper: enqueue an asset transcription job and await it. */
export async function transcribeAndWait(
  payload: TranscribeAssetPayload,
  options: PollOptions = {},
) {
  const { jobId } = await transcribeAsset(payload);
  return pollAiJob<TranscriptionResult>("transcription", jobId, options);
}

/** Convenience wrapper: upload an audio/video file directly to `/ai/transcribe` and await it. */
export async function transcribeFileAndWait(
  file: File,
  language?: string,
  options: PollOptions = {},
) {
  const { jobId } = await transcribeFile(file, language);
  return pollAiJob<TranscriptionResult>("transcription", jobId, options);
}
