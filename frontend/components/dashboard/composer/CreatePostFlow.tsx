"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MIN_TRANSCRIPT_CHARS } from "@/lib/media-rules";
import { useComposerStore } from "@/stores/composer-store";
import { useGenerationStore } from "@/stores/generation-store";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { AlertCircle, LoaderCircle, PenLine, Sparkles } from "lucide-react";
import { GeneratedContent } from "../generated-posts/GeneratedContent";
import { ChannelSelector } from "./ChannelSelector";
import { CustomizeOptions } from "./CustomizeOptions";
import { CreditGateNotice } from "../entitlements/CreditGateNotice";

export function CreatePostFlow() {
  const sourceText = useComposerStore((state) => state.sourceText);
  const channels = useComposerStore((state) => state.channels);
  const tone = useComposerStore((state) => state.tone);
  const language = useComposerStore((state) => state.language);
  const additionalInstructions = useComposerStore(
    (state) => state.additionalInstructions,
  );
  const isGenerated = useComposerStore((state) => state.isGenerated);
  const setSourceText = useComposerStore((state) => state.setSourceText);
  const setGenerated = useComposerStore((state) => state.setGenerated);

  const phase = useGenerationStore((state) => state.phase);
  const progressMessage = useGenerationStore((state) => state.progressMessage);
  const error = useGenerationStore((state) => state.error);
  const runGeneration = useGenerationStore((state) => state.runGeneration);
  const initManualDrafts = useGenerationStore(
    (state) => state.initManualDrafts,
  );
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementStatus = useEntitlementStore((state) => state.status);
  const canUseCustomPrompts = entitlements?.features.canUseCustomPrompts ?? false;

  if (isGenerated) {
    return <GeneratedContent />;
  }

  const isBusy = phase === "transcribing" || phase === "generating";
  const canGenerateAi =
    sourceText.trim().length >= MIN_TRANSCRIPT_CHARS &&
    channels.length > 0 &&
    !isBusy &&
    entitlementStatus === "ready" &&
    Boolean(entitlements?.features.canGeneratePosts) &&
    (entitlements?.totalAvailableCredits ?? 0) > 0 &&
    !(
      entitlements &&
      entitlements.tier !== "free_trial" &&
      ["past_due", "canceled", "expired"].includes(entitlements.subscriptionStatus)
    );

  const handleGenerate = async () => {
    const ok = await runGeneration({
      transcript: sourceText,
      channels,
      tone,
      language,
      additionalInstructions: canUseCustomPrompts
        ? additionalInstructions
        : undefined,
    });
    if (ok) {
      setGenerated(true);
    }
  };

  const handleStartManual = () => {
    initManualDrafts(channels, sourceText);
    setGenerated(true);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <CreditGateNotice />
      {entitlementStatus === "ready" &&
        entitlements?.tier !== "free_trial" &&
        ["past_due", "canceled", "expired"].includes(entitlements?.subscriptionStatus ?? "") && (
          <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            Your subscription needs attention before you can generate posts. Update your billing details to continue.
          </p>
        )}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="create-post-source" className="text-sm font-medium">
            Your idea, draft, or notes
          </Label>
          <span className="text-xs text-muted-foreground">
            {sourceText.trim().length} chars (min {MIN_TRANSCRIPT_CHARS} for AI)
          </span>
        </div>
        <Textarea
          id="create-post-source"
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          disabled={isBusy}
          placeholder="Write a draft or paste key talking points. You can let AI adapt it for each selected platform, or jump straight into manual editing."
          className="min-h-36 resize-y text-sm leading-6"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <ChannelSelector />
        <CustomizeOptions />
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isBusy && (
        <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm">
          <LoaderCircle className="size-4 animate-spin text-primary" />
          <span>{progressMessage || "Generating posts..."}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={channels.length === 0 || isBusy}
          onClick={handleStartManual}
          className="gap-2"
        >
          <PenLine className="size-4" />
          Write manually
        </Button>

        <Button
          type="button"
          disabled={!canGenerateAi}
          onClick={handleGenerate}
          className="gap-2"
        >
          {isBusy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
          Generate with AI
        </Button>
      </div>
    </div>
  );
}
