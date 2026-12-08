"use client";

import {
  generatePosts,
  pollAiJob,
  transcribeFileAndWait,
} from "@/lib/api/ai";
import { ApiError, getErrorMessage } from "@/lib/api/client";
import type { GeneratedChannelPost, GenerationResult, SocialChannel } from "@/lib/api/types";
import { CHANNELS_BY_ID, channelLabel } from "@/lib/channels";
import { MIN_TRANSCRIPT_CHARS } from "@/lib/media-rules";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { create } from "zustand";

export type GenerationPhase =
  | "idle"
  | "transcribing"
  | "generating"
  | "completed"
  | "failed";

/** Editable draft derived from a generated post or created manually. */
export type PostDraft = {
  id: string;
  channel: SocialChannel;
  label: string;
  hook: string;
  content: string;
  hashtags: string[];
  maxCharacters: number;
};

type RunGenerationInput = {
  file?: File;
  transcript?: string;
  channels: SocialChannel[];
  tone: string;
  language: string;
  additionalInstructions?: string;
};

type GenerationStore = {
  phase: GenerationPhase;
  progressMessage: string;
  error: string | null;
  transcript: string | null;
  transcriptLanguage: string | null;
  drafts: PostDraft[];
  activeChannel: SocialChannel | null;

  runGeneration: (input: RunGenerationInput) => Promise<boolean>;
  initBlankDrafts: (channels: SocialChannel[]) => void;
  ensureDraft: (channel: SocialChannel, initialContent?: string) => void;
  updateDraftContent: (id: string, content: string) => void;
  updateDraftHook: (id: string, hook: string) => void;
  setActiveChannel: (channel: SocialChannel) => void;
  removeDraft: (id: string) => void;
  reset: () => void;
};

let activeController: AbortController | null = null;
let retryableSubmission: { signature: string; idempotencyKey: string } | null = null;

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function toDraft(post: GeneratedChannelPost, index: number): PostDraft {
  const hashtagsText =
    post.hashtags.length > 0 && !post.content.includes(post.hashtags[0])
      ? `\n\n${post.hashtags.join(" ")}`
      : "";

  return {
    id: `${post.channel}-${index}`,
    channel: post.channel,
    label: channelLabel(post.channel),
    hook: post.hook,
    content: `${post.content}${hashtagsText}`.trim(),
    hashtags: post.hashtags,
    maxCharacters: CHANNELS_BY_ID[post.channel]?.maxCharacters ?? 2200,
  };
}

export const useGenerationStore = create<GenerationStore>((set, get) => ({
  phase: "idle",
  progressMessage: "",
  error: null,
  transcript: null,
  transcriptLanguage: null,
  drafts: [],
  activeChannel: null,

  runGeneration: async ({
    file,
    transcript: directTranscript,
    channels,
    tone,
    language,
    additionalInstructions,
  }) => {
    if (channels.length === 0) {
      set({ phase: "failed", error: "Select at least one channel." });
      return false;
    }

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    const trimmedDirect = directTranscript?.trim() ?? "";

    set({
      phase: trimmedDirect ? "generating" : "transcribing",
      progressMessage: trimmedDirect
        ? "Writing platform-native posts..."
        : "Transcribing your media...",
      error: null,
      drafts: [],
      activeChannel: null,
    });

    try {
      let sourceTranscript = trimmedDirect;
      let detectedLanguage: string | null = null;

      if (!sourceTranscript) {
        if (file) {
          const transcription = await transcribeFileAndWait(
            file,
            undefined,
            { signal: controller.signal },
          );
          sourceTranscript = transcription.text;
          detectedLanguage = transcription.language;
        } else {
          throw new Error(
            "Provide an audio/video file or at least 10 characters of text to generate posts.",
          );
        }
      }

      if (controller.signal.aborted) return false;

      if (sourceTranscript.trim().length < MIN_TRANSCRIPT_CHARS) {
        throw new Error(
          `Source text must be at least ${MIN_TRANSCRIPT_CHARS} characters.`,
        );
      }

      set({
        transcript: sourceTranscript,
        transcriptLanguage: detectedLanguage,
        phase: "generating",
        progressMessage: "Writing platform-native posts...",
      });

      const payload = {
        transcript: sourceTranscript,
        channels,
        tone,
        language,
        additionalInstructions: additionalInstructions?.trim() || undefined,
      };
      const signature = JSON.stringify(payload);
      if (retryableSubmission?.signature !== signature) {
        retryableSubmission = {
          signature,
          idempotencyKey: crypto.randomUUID(),
        };
      }
      const enqueue = await generatePosts(
        payload,
        retryableSubmission.idempotencyKey,
      );
      void useEntitlementStore.getState().load(true);
      const generation = await pollAiJob<GenerationResult>(
        "generation",
        enqueue.jobId,
        { signal: controller.signal },
      );

      if (controller.signal.aborted) return false;

      const drafts = generation.posts.map(toDraft);

      set({
        drafts,
        activeChannel: drafts[0]?.channel ?? null,
        phase: "completed",
        progressMessage: "Posts ready.",
        error: null,
      });
      retryableSubmission = null;
      void useEntitlementStore.getState().load(true);

      return true;
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        return false;
      }

      set({
        phase: "failed",
        progressMessage: "",
        error: getErrorMessage(error, "Generation failed. Please try again."),
      });
      const canReuseSubmissionKey =
        (error instanceof ApiError &&
          (error.isNetworkError ||
            error.status >= 500 ||
            error.code === "CONCURRENT_JOB_IN_PROGRESS")) ||
        (error instanceof Error &&
          error.message.includes("taking longer than expected"));
      if (!canReuseSubmissionKey) retryableSubmission = null;
      void useEntitlementStore.getState().load(true);
      return false;
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
    }
  },

  initBlankDrafts: (channels) => {
    activeController?.abort();
    activeController = null;

    const targetChannels: SocialChannel[] =
      channels.length > 0 ? channels : ["linkedin"];

    const drafts: PostDraft[] = targetChannels.map((channel, index) => ({
      id: `${channel}-${index}`,
      channel,
      label: channelLabel(channel),
      hook: "",
      content: "",
      hashtags: [],
      maxCharacters: CHANNELS_BY_ID[channel]?.maxCharacters ?? 2200,
    }));

    set({
      phase: "completed",
      progressMessage: "Drafts ready to edit.",
      error: null,
      transcript: null,
      transcriptLanguage: null,
      drafts,
      activeChannel: drafts[0]?.channel ?? null,
    });
  },

  ensureDraft: (channel, initialContent = "") =>
    set((state) => {
      if (state.drafts.some((draft) => draft.channel === channel)) return state;
      const draft: PostDraft = {
        id: `${channel}-${Date.now()}`,
        channel,
        label: channelLabel(channel),
        hook: "",
        content: initialContent,
        hashtags: [],
        maxCharacters: CHANNELS_BY_ID[channel]?.maxCharacters ?? 2200,
      };
      return { drafts: [...state.drafts, draft] };
    }),

  updateDraftContent: (id, content) =>
    set((state) => ({
      drafts: state.drafts.map((draft) =>
        draft.id === id ? { ...draft, content } : draft,
      ),
    })),

  updateDraftHook: (id, hook) =>
    set((state) => ({
      drafts: state.drafts.map((draft) =>
        draft.id === id ? { ...draft, hook } : draft,
      ),
    })),

  setActiveChannel: (activeChannel) => {
    const exists = get().drafts.some(
      (draft) => draft.channel === activeChannel,
    );
    if (exists) set({ activeChannel });
  },

  removeDraft: (id) =>
    set((state) => {
      const drafts = state.drafts.filter((draft) => draft.id !== id);
      return {
        drafts,
        activeChannel:
          state.activeChannel &&
          drafts.some((d) => d.channel === state.activeChannel)
            ? state.activeChannel
            : (drafts[0]?.channel ?? null),
      };
    }),

  reset: () => {
    activeController?.abort();
    activeController = null;
    retryableSubmission = null;
    set({
      phase: "idle",
      progressMessage: "",
      error: null,
      transcript: null,
      transcriptLanguage: null,
      drafts: [],
      activeChannel: null,
    });
  },
}));
