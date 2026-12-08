import type { ApiEnvelope } from "./base";

export type UploadJobStatus =
  | "queued"
  | "inspecting"
  | "converting"
  | "hashing"
  | "completed"
  | "failed";

export type UploadTerminalStatus = Extract<
  UploadJobStatus,
  "completed" | "failed"
>;

export type UploadResult = {
  projectAssetId?: string;
  duplicate: boolean;
  durationSeconds: number;
  title: string;
};

export type UploadJob = {
  jobId?: string;
  status: UploadJobStatus;
  progressMessage: string;
  createdAt: number;
  result?: UploadResult;
  error?: string;
};

export type UploadJobInfo = {
  jobId: string;
  filename: string;
};

export type UploadEnqueueResponse = ApiEnvelope<{
  count: number;
  jobs: UploadJobInfo[];
  status: "uploaded";
}>;

export type UploadStatusResponse = ApiEnvelope<UploadJob>;
