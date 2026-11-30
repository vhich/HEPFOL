"use client";

import type { SocialChannel } from "@/lib/api/types";
import type { FileValidationResult, InputType } from "@/lib/dashboard_types";
import { create } from "zustand";

export type ComposerFile = {
  id: string;
  file: File;
  /** Object URL for image/video previews; revoked when the file is removed. */
  preview: string | null;
};

export type ComposerStep = 1 | 2 | 3;

export const TONE_OPTIONS = [
  "Professional & Engaging",
  "Educational",
  "Conversational",
  "Bold & Viral",
  "Storytelling",
] as const;

export const LANGUAGE_OPTIONS = [
  "English",
  "Pidgin English",
  "French",
  "Spanish",
  "Portuguese",
  "German",
  "Hausa",
  "Igbo",
  "Yoruba",
] as const;

export const DEFAULT_TONE = TONE_OPTIONS[0];
export const DEFAULT_LANGUAGE = LANGUAGE_OPTIONS[0];

type ComposerStore = {
  inputType: InputType;
  files: ComposerFile[];
  isDragging: boolean;
  channels: SocialChannel[];
  tone: string;
  language: string;
  additionalInstructions: string;
  /** Manual transcript/brief used by Create Post or non-audio sources (images/PDF). */
  sourceText: string;
  step: ComposerStep;
  /** Client-side validation message (or `valid: true` after a good batch). */
  uploadError: FileValidationResult | null;
  isGenerated: boolean;

  setInputType: (inputType: InputType) => void;
  setDragging: (isDragging: boolean) => void;
  addFiles: (files: ComposerFile[]) => void;
  removeFile: (id: string) => void;
  clearFiles: () => void;
  toggleChannel: (channel: SocialChannel) => void;
  setChannels: (channels: SocialChannel[]) => void;
  setTone: (tone: string) => void;
  setLanguage: (language: string) => void;
  setAdditionalInstructions: (value: string) => void;
  setSourceText: (value: string) => void;
  setStep: (step: ComposerStep) => void;
  setUploadError: (result: FileValidationResult | null) => void;
  setGenerated: (isGenerated: boolean) => void;
  reset: () => void;
};

function revokePreviews(files: ComposerFile[]): void {
  for (const item of files) {
    if (item.preview) URL.revokeObjectURL(item.preview);
  }
}

const INITIAL_STATE = {
  inputType: "audio" as InputType,
  files: [] as ComposerFile[],
  isDragging: false,
  channels: ["linkedin", "twitter"] as SocialChannel[],
  tone: DEFAULT_TONE as string,
  language: DEFAULT_LANGUAGE as string,
  additionalInstructions: "",
  sourceText: "",
  step: 1 as ComposerStep,
  uploadError: null as FileValidationResult | null,
  isGenerated: false,
};

export const useComposerStore = create<ComposerStore>((set, get) => ({
  ...INITIAL_STATE,

  setInputType: (inputType) => {
    if (get().inputType === inputType) return;
    revokePreviews(get().files);
    set({
      inputType,
      files: [],
      uploadError: null,
      sourceText: "",
      step: 1,
      isGenerated: false,
    });
  },

  setDragging: (isDragging) => set({ isDragging }),

  addFiles: (incoming) =>
    set((state) => ({ files: [...state.files, ...incoming] })),

  removeFile: (id) =>
    set((state) => {
      const target = state.files.find((item) => item.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);

      const files = state.files.filter((item) => item.id !== id);
      return files.length === 0
        ? { files, step: 1 as ComposerStep, isGenerated: false }
        : { files };
    }),

  clearFiles: () => {
    revokePreviews(get().files);
    set({ files: [], step: 1, isGenerated: false, uploadError: null });
  },

  toggleChannel: (channel) =>
    set((state) => ({
      channels: state.channels.includes(channel)
        ? state.channels.filter((item) => item !== channel)
        : [...state.channels, channel],
    })),

  setChannels: (channels) => set({ channels }),
  setTone: (tone) => set({ tone }),
  setLanguage: (language) => set({ language }),
  setAdditionalInstructions: (additionalInstructions) =>
    set({ additionalInstructions }),
  setSourceText: (sourceText) => set({ sourceText }),
  setStep: (step) => set({ step }),
  setUploadError: (uploadError) => set({ uploadError }),
  setGenerated: (isGenerated) =>
    set({ isGenerated, step: isGenerated ? 3 : 1 }),

  reset: () => {
    revokePreviews(get().files);
    set({ ...INITIAL_STATE });
  },
}));
