"use client";

import { getErrorMessage } from "@/lib/api/client";
import { JOB_POLL_INTERVAL_MS } from "@/lib/api/config";
import type {
  UploadJob,
  UploadJobInfo,
  UploadJobStatus,
  UploadResult,
} from "@/lib/api/types";
import { getUploadStatus, uploadFiles } from "@/lib/api/uploads";
import { create } from "zustand";

/** Local-only phases layered on top of the backend job statuses. */
export type UploadPhase = "idle" | "uploading" | UploadJobStatus;

export const TERMINAL_UPLOAD_STATUSES: readonly UploadJobStatus[] = [
  "completed",
  "failed",
];

type UploadStore = {
  phase: UploadPhase;
  progressMessage: string;
  error: string | null;
  jobs: UploadJobInfo[];
  jobStatuses: Record<string, UploadJob>;
  /** Result of the first completed job — the "primary" asset of the batch. */
  primaryResult: UploadResult | null;

  startUpload: (files: File[]) => Promise<void>;
  reset: () => void;
  cancel: () => void;
};

/**
 * Monotonic token guarding the polling loop. Bumping it (reset/cancel/new
 * upload) invalidates every in-flight loop without keeping timers alive.
 */
let pollToken = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampMessage(files: File[]): string {
  return files.length > 1
    ? `Uploading ${files.length} images...`
    : "Uploading file...";
}

function progressSummary(
  total: number,
  completed: number,
  failed: number,
): string {
  const finished = completed + failed;

  if (failed > 0) {
    return `${finished} of ${total} files processed, ${failed} failed.`;
  }

  if (finished === total) {
    return total > 1
      ? `${total} images processed successfully.`
      : "File processed successfully.";
  }

  return total > 1
    ? `Processing images... ${finished}/${total} completed.`
    : "Processing your file...";
}

export const useUploadStore = create<UploadStore>((set, get) => ({
  phase: "idle",
  progressMessage: "",
  error: null,
  jobs: [],
  jobStatuses: {},
  primaryResult: null,

  startUpload: async (files) => {
    if (files.length === 0) return;

    const token = ++pollToken;

    set({
      phase: "uploading",
      error: null,
      progressMessage: clampMessage(files),
      jobs: [],
      jobStatuses: {},
      primaryResult: null,
    });

    let jobs: UploadJobInfo[];

    try {
      jobs = await uploadFiles(files);
    } catch (error) {
      if (pollToken !== token) return;
      set({
        phase: "failed",
        error: getErrorMessage(error, "The upload could not be started."),
        progressMessage: "",
      });
      return;
    }

    if (pollToken !== token) return;

    set({
      phase: "queued",
      jobs,
      progressMessage:
        jobs.length > 1
          ? `${jobs.length} files received. Processing...`
          : "File received. Processing...",
    });

    const total = jobs.length;

    try {
      while (pollToken === token) {
        await sleep(JOB_POLL_INTERVAL_MS);
        if (pollToken !== token) return;

        const statuses = get().jobStatuses;
        const pending = jobs.filter(({ jobId }) => {
          const status = statuses[jobId]?.status;
          return !status || !TERMINAL_UPLOAD_STATUSES.includes(status);
        });

        if (pending.length === 0) break;

        const results = await Promise.all(
          pending.map(async ({ jobId }) => ({
            jobId,
            job: await getUploadStatus(jobId),
          })),
        );

        if (pollToken !== token) return;

        const nextStatuses: Record<string, UploadJob> = {
          ...get().jobStatuses,
        };
        let completed = 0;
        let failed = 0;
        let primaryResult = get().primaryResult;
        let latestStatus: UploadJobStatus = "queued";

        for (const { jobId, job } of results) {
          nextStatuses[jobId] = job;
          latestStatus = job.status;

          if (job.status === "completed" && job.result && !primaryResult) {
            primaryResult = job.result;
          }
        }

        for (const { jobId } of jobs) {
          const status = nextStatuses[jobId]?.status;
          if (status === "completed") completed += 1;
          if (status === "failed") failed += 1;
        }

        set({
          jobStatuses: nextStatuses,
          primaryResult,
          phase:
            completed + failed === total
              ? failed > 0
                ? "failed"
                : "completed"
              : latestStatus,
          progressMessage: progressSummary(total, completed, failed),
          error:
            completed + failed === total && failed > 0
              ? `${failed} ${failed === 1 ? "file" : "files"} could not be processed.`
              : null,
        });

        if (completed + failed === total) break;
      }
    } catch (error) {
      if (pollToken !== token) return;

      set({
        phase: "failed",
        error: getErrorMessage(error, "Upload status could not be retrieved."),
        progressMessage: "",
      });
    }
  },

  reset: () => {
    pollToken += 1;
    set({
      phase: "idle",
      progressMessage: "",
      error: null,
      jobs: [],
      jobStatuses: {},
      primaryResult: null,
    });
  },

  cancel: () => {
    pollToken += 1;
    set({ phase: "idle", progressMessage: "", error: null });
  },
}));

const BUSY_PHASES: readonly UploadPhase[] = [
  "uploading",
  "queued",
  "inspecting",
  "converting",
  "hashing",
];

export function isUploadBusy(phase: UploadPhase): boolean {
  return BUSY_PHASES.includes(phase);
}

export function isUploadIdleOrDone(phase: UploadPhase): boolean {
  return phase === "idle" || phase === "completed";
}
