"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InputType } from "@/lib/dashboard_types";
import {
  ACCEPT_BY_INPUT_TYPE,
  LIMIT_COPY_BY_INPUT_TYPE,
  MIN_TRANSCRIPT_CHARS,
  getSelectionError,
  validateMediaDuration,
} from "@/lib/media-rules";
import { cn } from "@/lib/utils";
import { type ComposerFile, useComposerStore } from "@/stores/composer-store";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useGenerationStore } from "@/stores/generation-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import { isUploadBusy, useUploadStore } from "@/stores/upload-store";
import {
  AlertCircle,
  AudioLines,
  CheckCircle2,
  FileText,
  ImagePlus,
  LoaderCircle,
  Plus,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import Image from "next/image";
import {
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
  useRef,
} from "react";
import { GeneratedContent } from "../generated-posts/GeneratedContent";
import { ChannelSelector } from "./ChannelSelector";
import { CustomizeOptions } from "./CustomizeOptions";

const INPUT_TABS: Array<{
  id: InputType;
  label: string;
  icon: typeof AudioLines;
}> = [
  { id: "audio", label: "Audio", icon: AudioLines },
  { id: "video", label: "Video", icon: Video },
  { id: "images", label: "Images", icon: ImagePlus },
  { id: "pdf", label: "PDF", icon: FileText },
];

const STEPS = [
  { number: 1, label: "Add Media" },
  { number: 2, label: "Customize" },
  { number: 3, label: "Generate" },
] as const;

export function GeneratePostFlow() {
  const inputRef = useRef<HTMLInputElement>(null);

  const inputType = useComposerStore((state) => state.inputType);
  const files = useComposerStore((state) => state.files);
  const isDragging = useComposerStore((state) => state.isDragging);
  const channels = useComposerStore((state) => state.channels);
  const tone = useComposerStore((state) => state.tone);
  const language = useComposerStore((state) => state.language);
  const additionalInstructions = useComposerStore(
    (state) => state.additionalInstructions,
  );
  const sourceText = useComposerStore((state) => state.sourceText);
  const step = useComposerStore((state) => state.step);
  const uploadError = useComposerStore((state) => state.uploadError);
  const isGenerated = useComposerStore((state) => state.isGenerated);

  const setInputType = useComposerStore((state) => state.setInputType);
  const setDragging = useComposerStore((state) => state.setDragging);
  const addFiles = useComposerStore((state) => state.addFiles);
  const removeFile = useComposerStore((state) => state.removeFile);
  const setSourceText = useComposerStore((state) => state.setSourceText);
  const setStep = useComposerStore((state) => state.setStep);
  const setUploadError = useComposerStore((state) => state.setUploadError);
  const setGenerated = useComposerStore((state) => state.setGenerated);
  const setPostPreview = useUiStore((state) => state.setPostPreview);

  const uploadPhase = useUploadStore((state) => state.phase);
  const uploadMessage = useUploadStore((state) => state.progressMessage);
  const uploadApiError = useUploadStore((state) => state.error);
  const primaryResult = useUploadStore((state) => state.primaryResult);
  const startUpload = useUploadStore((state) => state.startUpload);
  const resetUpload = useUploadStore((state) => state.reset);

  const genPhase = useGenerationStore((state) => state.phase);
  const genMessage = useGenerationStore((state) => state.progressMessage);
  const genError = useGenerationStore((state) => state.error);
  const runGeneration = useGenerationStore((state) => state.runGeneration);
  const resetGeneration = useGenerationStore((state) => state.reset);
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementsStatus = useEntitlementStore((state) => state.status);
  const entitlementLoad = useEntitlementStore((state) => state.load);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const accountStatus = useSocialAccountStore((state) => state.status);
  const connectedPlatforms = new Set(
    accounts
      .filter((account) => account.status === "active")
      .map((account) => account.platform),
  );
  const targetChannels = channels.filter((channel) =>
    connectedPlatforms.has(channel),
  );

  if (isGenerated) {
    return <GeneratedContent />;
  }

  const uploadBusy = isUploadBusy(uploadPhase);
  const genBusy = genPhase === "transcribing" || genPhase === "generating";
  const requiresTextContext = inputType === "images" || inputType === "pdf";
  const subscriptionBlocked =
    entitlements?.tier !== "free_trial" &&
    ["past_due", "canceled", "expired"].includes(
      entitlements?.subscriptionStatus ?? "",
    );
  const canRunAi =
    entitlementsStatus === "ready" &&
    Boolean(entitlements?.features.canGeneratePosts) &&
    (entitlements?.totalAvailableCredits ?? 0) > 0 &&
    !subscriptionBlocked;

  const handleSelectedFiles = async (selected: FileList | File[]) => {
    if (!canRunAi) return;
    const incoming = Array.from(selected);
    const selectionError = getSelectionError(incoming, inputType);

    if (selectionError) {
      setUploadError({ valid: false, error: selectionError });
      return;
    }

    if (inputType === "audio" || inputType === "video") {
      const durationError = await validateMediaDuration(incoming[0]);
      if (durationError) {
        setUploadError({ valid: false, error: durationError });
        return;
      }
    }

    setUploadError(null);
    resetGeneration();

    const mapped: ComposerFile[] = incoming.map((file) => ({
      id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
      file,
      preview:
        file.type.startsWith("image/") || file.type.startsWith("video/")
          ? URL.createObjectURL(file)
          : null,
    }));

    addFiles(mapped);
    await startUpload(incoming);

    const latestPhase = useUploadStore.getState().phase;
    if (latestPhase === "completed") {
      setUploadError({ valid: true });
      setStep(2);
    } else if (latestPhase === "failed") {
      mapped.forEach((item) => removeFile(item.id));
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) {
      void handleSelectedFiles(event.target.files);
      event.target.value = "";
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (canRunAi && event.dataTransfer.files?.length) {
      void handleSelectedFiles(event.dataTransfer.files);
    }
  };

  const handleTabSwitch = (type: InputType) => {
    if (uploadBusy || genBusy) return;
    resetUpload();
    resetGeneration();
    setInputType(type);
  };

  const handleRemoveFile = (id: string) => {
    if (genBusy) return;
    const willBeEmpty = files.length <= 1;
    removeFile(id);
    if (willBeEmpty) {
      resetUpload();
      resetGeneration();
      setUploadError(null);
    }
  };

  const handleGenerate = async () => {
    if (!entitlements && entitlementsStatus === "error") {
      await entitlementLoad(true);
      return;
    }
    const ok = await runGeneration({
      file: !requiresTextContext && files[0]?.file ? files[0].file : undefined,
      transcript: requiresTextContext ? sourceText : undefined,
      channels: targetChannels,
      tone,
      language,
      additionalInstructions: entitlements?.features.canUseCustomPrompts
        ? additionalInstructions
        : undefined,
    });

    if (ok) {
      setPostPreview(true);
      setGenerated(true);
    }
  };

  const canGenerate =
    accountStatus === "ready" &&
    targetChannels.length > 0 &&
    entitlementsStatus === "ready" &&
    Boolean(entitlements?.features.canGeneratePosts) &&
    (entitlements?.totalAvailableCredits ?? 0) > 0 &&
    !(
      entitlements &&
      entitlements.tier !== "free_trial" &&
      ["past_due", "canceled", "expired"].includes(
        entitlements.subscriptionStatus,
      )
    ) &&
    !uploadBusy &&
    !genBusy &&
    files.length > 0 &&
    channels.length > 0 &&
    (!requiresTextContext || sourceText.trim().length >= MIN_TRANSCRIPT_CHARS);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      {/* <CreditGateNotice />
      {entitlementsStatus === "ready" && subscriptionBlocked && (
        <p
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm"
        >
          Your subscription needs attention before you can generate posts.
          Update your billing details to continue.
        </p>
      )}
      {entitlementsStatus === "ready" &&
        entitlements?.postproxyBillingActive === false && (
          <p
            role="status"
            className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground"
          >
            Postproxy publishing is temporarily paused. You can continue
            preparing drafts.
          </p>
        )} */}
      {/* Stepper */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        {STEPS.map((item, idx) => {
          const active = step >= item.number;
          return (
            <div key={item.number} className="flex items-center gap-2 sm:gap-3">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "grid size-7 place-items-center rounded-full text-xs font-semibold transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {item.number}
                </span>
                <span
                  className={cn(
                    "text-xs font-medium",
                    active ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.label}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div className="hidden h-px w-10 bg-border sm:block" />
              )}
            </div>
          );
        })}
      </div>

      {/* Input type tabs when no file is locked in */}
      {files.length === 0 && !uploadBusy && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-1.5 sm:grid-cols-4">
          {INPUT_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = inputType === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabSwitch(tab.id)}
                disabled={!canRunAi}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-all",
                  active
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Client validation or upload API error */}
      {(uploadError?.error || uploadApiError) && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{uploadError?.error || uploadApiError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              resetUpload();
            }}
            aria-label="Dismiss error"
            className="rounded p-0.5 hover:bg-destructive/15"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        hidden
        disabled={!canRunAi}
        accept={ACCEPT_BY_INPUT_TYPE[inputType]}
        multiple={inputType === "images"}
        onChange={handleFileChange}
      />

      {/* Upload dropzone or active upload progress */}
      {uploadBusy ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-muted/30 p-10 text-center">
          <LoaderCircle className="size-8 animate-spin text-primary" />
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {uploadMessage || "Processing upload..."}
            </p>
            <p className="text-xs capitalize text-muted-foreground">
              Stage: {uploadPhase}
            </p>
          </div>
        </div>
      ) : files.length === 0 ? (
        <div className="space-y-3">
          <div
            onDragEnter={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragging(false);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            aria-disabled={!canRunAi}
            className={cn(
              "cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors",
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50 hover:bg-muted/30",
              !canRunAi && "cursor-not-allowed opacity-60",
            )}
          >
            <p className="text-sm font-medium text-primary">
              Drag &amp; drop your{" "}
              {inputType === "images" ? "images" : inputType} here
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              or click to browse from your device
            </p>
            <Button
              type="button"
              disabled={!canRunAi}
              size="sm"
              onClick={(e: MouseEvent<HTMLButtonElement>) => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
              className="mt-5 gap-1.5"
            >
              <Plus className="size-4" />
              Select {inputType === "images" ? "Images" : `${inputType} file`}
            </Button>
          </div>

          <p className="text-center text-xs text-muted-foreground">
            {LIMIT_COPY_BY_INPUT_TYPE[inputType]}
          </p>
        </div>
      ) : (
        /* Step 2: Media summary + customization */
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.05fr_1fr]">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Selected media</p>
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-3.5" />
                {files.length} file{files.length !== 1 ? "s" : ""} ready
              </span>
            </div>

            <div
              className={cn(
                "max-h-72 overflow-y-auto rounded-xl border border-border bg-muted/20 p-3",
                inputType === "images" ? "grid grid-cols-3 gap-2" : "space-y-2",
              )}
            >
              {files.map((item) => {
                const isImg = item.file.type.startsWith("image/");
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "group relative overflow-hidden rounded-lg border border-border bg-card",
                      isImg
                        ? "aspect-square"
                        : "flex items-center gap-3 p-3 pr-9",
                    )}
                  >
                    {isImg && item.preview ? (
                      <Image
                        src={item.preview}
                        alt={item.file.name}
                        width={160}
                        height={160}
                        className="size-full object-cover"
                      />
                    ) : (
                      <>
                        <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                          {inputType === "audio" && (
                            <AudioLines className="size-5" />
                          )}
                          {inputType === "video" && (
                            <Video className="size-5" />
                          )}
                          {inputType === "pdf" && (
                            <FileText className="size-5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {item.file.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {(item.file.size / 1024 / 1024).toFixed(2)} MB
                            {primaryResult?.durationSeconds
                              ? ` • ${Math.round(primaryResult.durationSeconds)}s`
                              : ""}
                          </p>
                        </div>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRemoveFile(item.id)}
                      disabled={genBusy}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-background/85 text-foreground shadow-sm transition hover:bg-destructive hover:text-white"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {requiresTextContext && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="media-context-notes"
                    className="text-xs font-medium text-foreground"
                  >
                    Context / talking points (required for {inputType})
                  </Label>
                  <span className="text-[11px] text-muted-foreground">
                    {sourceText.trim().length}/{MIN_TRANSCRIPT_CHARS}+ chars
                  </span>
                </div>
                <Textarea
                  id="media-context-notes"
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  disabled={genBusy}
                  placeholder={`Describe what these ${inputType} show or paste key points from the document so AI can write tailored posts...`}
                  className="min-h-28 resize-y text-sm"
                />
              </div>
            )}
          </div>

          <div className="space-y-5">
            <ChannelSelector />
            <CustomizeOptions />

            {genError && (
              <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{genError}</span>
              </div>
            )}

            {genBusy && (
              <div className="flex items-center gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                <LoaderCircle className="size-4 animate-spin text-primary" />
                <span>{genMessage || "Processing..."}</span>
              </div>
            )}

            <Button
              type="button"
              disabled={!canGenerate}
              onClick={handleGenerate}
              className="h-11 w-full gap-2 text-sm font-semibold"
            >
              {genBusy ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              {genBusy
                ? genPhase === "transcribing"
                  ? "Transcribing..."
                  : "Generating..."
                : "Generate posts"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
