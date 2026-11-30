import path from "node:path";
import { IMAGE_EXTENSIONS, PDF_EXTENSIONS } from "../lib/mediaValidation";
import { removeDirectory, removeLocalFiles } from "./upload/file-utils";
import {
  getProcessingInput,
  markJobActive,
  pruneExpiredJobs,
  removeJobRuntimeState,
  updateUploadJob,
} from "./upload/job-store";
import { processAudioVideo } from "./upload/process-audio-video";
import { processImage } from "./upload/process-image";
import { processPdf } from "./upload/process-pdf";

const JOB_EXPIRATION_MS = 30 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

export { createUploadJob, getUploadJob } from "./upload/job-store";
export type { UploadInput, UploadJob, UploadJobStatus } from "./upload/types";

/**
 * Orchestrates background processing for an uploaded file and guarantees
 * local temporary file/directory cleanup regardless of success or failure.
 */
export async function processUploadJob(jobId: string): Promise<void> {
  const input = getProcessingInput(jobId);
  if (!input || !markJobActive(jobId)) return;

  try {
    if (IMAGE_EXTENSIONS.has(input.extension)) {
      await processImage(input, jobId);
    } else if (PDF_EXTENSIONS.has(input.extension)) {
      await processPdf(input, jobId);
    } else {
      await processAudioVideo(input, jobId);
    }
  } catch (error) {
    // Never send raw FFmpeg/Supabase/internal errors to the client.
    console.error("Upload background job failed:", {
      jobId,
      message: error instanceof Error ? error.message : "Unknown error",
    });

    updateUploadJob(jobId, {
      status: "failed",
      progressMessage: "Upload processing failed.",
      error: "File could not be processed.",
    });
  } finally {
    await removeLocalFiles(input.tempUploadPath);
    const parentDir = path.dirname(input.tempUploadPath);
    if (parentDir.includes("hepfol-uploads")) {
      await removeDirectory(parentDir);
    }
    removeJobRuntimeState(jobId);
  }
}

/**
 * Housekeeping is kept separate from actual upload processing. It only removes
 * stale in-memory metadata; it never touches an active job's media file.
 */
export function startUploadJobCleanup(
  pruneFn: (expirationMs: number) => void,
): NodeJS.Timeout {
  const timer = setInterval(
    () => pruneFn(JOB_EXPIRATION_MS),
    CLEANUP_INTERVAL_MS,
  );

  timer.unref();
  return timer;
}

const cleanupTimer = startUploadJobCleanup(pruneExpiredJobs);

export function stopUploadJobCleanup(): void {
  clearInterval(cleanupTimer);
}
