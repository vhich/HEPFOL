import type { ApiEnvelope } from "./base";
import type { SocialChannel } from "./channels";

export type TranscriptSegment = {
  id: number;
  start: number;
  end: number;
  text: string;
};

export type TranscriptionResult = {
  text: string;
  language: string;
  durationSeconds: number;
  segments: TranscriptSegment[];
  model: "whisper-1";
};

export type GeneratedChannelPost = {
  channel: SocialChannel;
  hook: string;
  content: string;
  hashtags: string[];
};

export type GenerationResult = {
  posts: GeneratedChannelPost[];
  model: "gpt-4o-mini";
  tone: string;
  language: string;
};

export type GenerationPayload = {
  transcript: string;
  channels: SocialChannel[];
  tone?: string;
  language?: string;
  additionalInstructions?: string;
};

export type AiQueueType = "transcription" | "generation";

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
