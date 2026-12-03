/**
 * Shared API contract types.
 *
 * These mirror the Fastify/Zod schemas in `backend/src/lib/mediaValidation.ts`
 * and the job shapes returned by `backend/src/routes/*` exactly. When a backend
 * schema changes, change it here too.
 */

/* ------------------------------------------------------------------ */
/* Channels                                                            */
/* ------------------------------------------------------------------ */

export const SOCIAL_CHANNELS = [
  "facebook",
  "tiktok",
  "linkedin",
  "instagram",
  "twitter",
  "threads",
] as const;

export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];

/* ------------------------------------------------------------------ */
/* Envelope                                                            */
/* ------------------------------------------------------------------ */

export type ApiErrorBody = {
  success: false;
  error: string;
  code?: string;
  details?: Record<string, unknown>;
};

export type UserEntitlements = {
  userId: string;
  tier: "free_trial" | "starter" | "creator" | "pro";
  displayName: string;
  subscriptionStatus: "active" | "trialing" | "past_due" | "canceled" | "expired";
  creditsBalance: number;
  addonCreditsBalance: number;
  totalAvailableCredits: number;
  maxSocialAccounts: number;
  connectedAccountsCount: number;
  remainingSocialAccountSlots: number;
  features: {
    canGeneratePosts: boolean;
    canChooseToneAndLanguage: boolean;
    canCopyAndDownload: boolean;
    canUseCustomPrompts: boolean;
    canSchedulePublish: boolean;
    canPurchaseAddons: boolean;
  };
  postproxyBillingActive: boolean;
  trialMessage: string | null;
  creditPacks: Array<{
    id: string;
    credits: number;
    priceUsd: number;
    expiresWithMonthlyReset: false;
  }>;
  availablePlans: Array<{
    tier: "starter" | "creator" | "pro";
    displayName: string;
    priceUsdMonthly: number;
    monthlyCredits: number;
    maxSocialAccounts: number;
  }>;
};

export type EntitlementsResponse = ApiEnvelope<{
  entitlements: UserEntitlements;
}>;

export type WorkspaceRecord = {
  id: string;
  user_id: string;
  name: string | null;
  postproxy_profile_group_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ConnectedSocialAccount = {
  id: string;
  workspace_id: string;
  platform: SocialChannel;
  account_name: string;
  platform_account_id: string | null;
  status: "active" | "expired" | "inactive" | "disconnected";
  postproxy_profile_id: string;
  needsReconnect: boolean;
  placements: Array<{ id: string; name: string; destination_type: string; status: string }>;
};

/** Every successful backend response is `{ success: true, ...payload }`. */
export type ApiEnvelope<T extends object> = { success: true } & T;

/* ------------------------------------------------------------------ */
/* Uploads (`POST /upload`, `GET /upload-status/:jobId`)               */
/* ------------------------------------------------------------------ */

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

/** Matches `backend/src/services/upload/types.ts` → `UploadResult`. */
export type UploadResult = {
  projectAssetId?: string;
  duplicate: boolean;
  durationSeconds: number;
  title: string;
};

/** Matches `backend/src/services/upload/types.ts` → `UploadJob` (userId stripped). */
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

/* ------------------------------------------------------------------ */
/* Transcription (`POST /ai/transcribe`)                               */
/* ------------------------------------------------------------------ */

export type TranscriptSegment = {
  id: number;
  start: number;
  end: number;
  text: string;
};

/** Matches `backend/src/services/transcription.service.ts`. */
export type TranscriptionResult = {
  text: string;
  language: string;
  durationSeconds: number;
  segments: TranscriptSegment[];
  model: "whisper-1";
};

/* ------------------------------------------------------------------ */
/* Generation (`POST /ai/generate`)                                    */
/* ------------------------------------------------------------------ */

/** Matches `backend/src/services/generation.service.ts` → GeneratedChannelPost. */
export type GeneratedChannelPost = {
  channel: SocialChannel;
  hook: string;
  content: string;
  hashtags: string[];
};

/** Matches `backend/src/services/generation.service.ts` → GenerationResult. */
export type GenerationResult = {
  posts: GeneratedChannelPost[];
  model: "gpt-4o-mini";
  tone: string;
  language: string;
};

/** Matches `generationPayloadSchema`. */
export type GenerationPayload = {
  transcript: string;
  channels: SocialChannel[];
  tone?: string;
  language?: string;
  additionalInstructions?: string;
};

/* ------------------------------------------------------------------ */
/* AI job polling (`GET /ai/jobs/:queueType/:jobId`)                   */
/* ------------------------------------------------------------------ */

export type AiQueueType = "transcription" | "generation";

/** BullMQ job states surfaced by `getOwnedAiJobStatus`. */
export type AiJobState =
  | "completed"
  | "failed"
  | "delayed"
  | "active"
  | "waiting"
  | "waiting-children"
  | "unknown";

export type AiJobProgress = string | number | boolean | object | null;

export type AiJobStatus<R> = ApiEnvelope<{
  jobId: string;
  queue: AiQueueType;
  status: AiJobState;
  progress: AiJobProgress;
  result?: R;
  error?: string;
}>;

export type AiEnqueueResponse = ApiEnvelope<{
  jobId: string;
  queue: AiQueueType;
  status: "queued";
  reused?: boolean;
  creditReserved?: 0 | 1;
  creditsRemaining?: number;
}>;
