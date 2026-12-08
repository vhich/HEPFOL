"use client";

import { Button } from "@/components/ui/button";
import type { WorkFlowType } from "@/lib/dashboard_types";
import { cn } from "@/lib/utils";
import { useComposerStore } from "@/stores/composer-store";
import { useGenerationStore } from "@/stores/generation-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import { useUploadStore } from "@/stores/upload-store";
import { scrollBarThin } from "@/utils/general_styles";
import { Eye, EyeOff, LoaderCircle, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect } from "react";
import { ConnectChannelsPanel } from "./ConnectChannelsPanel";
import { GeneratePostFlow } from "./GeneratePostFlow";
import { GeneratedContent } from "../generated-posts/GeneratedContent";

const TITLES: Record<Exclude<WorkFlowType, "">, string> = {
  generate_post: "Generate posts from media",
  create_post: "Create Post",
  connect_channel: "Connect channels",
};

export function ComposerModal() {
  const isOpen = useUiStore((state) => state.isComposerOpen);
  const workFlow = useUiStore((state) => state.workFlow);
  const isPostPreview = useUiStore((state) => state.isPostPreview);
  const closeComposer = useUiStore((state) => state.closeComposer);
  const togglePostPreview = useUiStore((state) => state.togglePostPreview);
  const setPostPreview = useUiStore((state) => state.setPostPreview);

  const isGenerated = useComposerStore((state) => state.isGenerated);
  const resetComposer = useComposerStore((state) => state.reset);
  const initBlankDrafts = useGenerationStore((state) => state.initBlankDrafts);
  const setGenerated = useComposerStore((state) => state.setGenerated);
  const resetUpload = useUploadStore((state) => state.reset);
  const resetGeneration = useGenerationStore((state) => state.reset);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const socialStatus = useSocialAccountStore((state) => state.status);
  const reloadAccounts = useSocialAccountStore((state) => state.load);
  const isEditingPosts = isGenerated && workFlow !== "connect_channel";
  const showPreviewToggle = workFlow === "create_post" && isEditingPosts;

  useEffect(() => {
    if (!isOpen || workFlow !== "create_post" || isGenerated || socialStatus !== "ready") return;
    const connectedPlatforms = Array.from(
      new Set(accounts.filter((account) => account.status === "active").map((account) => account.platform)),
    );
    initBlankDrafts(connectedPlatforms);
    setPostPreview(true);
    setGenerated(true);
  }, [isOpen, workFlow, isGenerated, socialStatus, accounts, initBlankDrafts, setGenerated, setPostPreview]);

  const handleClose = useCallback(() => {
    resetUpload();
    resetGeneration();
    resetComposer();
    closeComposer();
  }, [resetUpload, resetGeneration, resetComposer, closeComposer]);

  useEffect(() => {
    document.body.style.overflowY = isOpen ? "hidden" : "auto";
    return () => {
      document.body.style.overflowY = "auto";
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen || !workFlow) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={TITLES[workFlow]}
      className="fixed inset-0 z-200 flex items-center justify-center bg-background/75 p-3 backdrop-blur-sm sm:p-6"
    >
      <div
        className={cn(
          "flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
          isEditingPosts
            ? cn("h-[90dvh]", isPostPreview ? "max-w-6xl" : "max-w-4xl")
            : workFlow === "connect_channel"
              ? "max-h-[90dvh] max-w-3xl"
              : "max-h-[90dvh] max-w-4xl",
        )}
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3 sm:px-6">
          <h2 className="font-heading text-lg font-semibold">
            {isEditingPosts ? "Review & edit posts" : TITLES[workFlow]}
          </h2>

          <div className="flex items-center gap-2">
            {showPreviewToggle && (
              <Button
                type="button"
                variant={isPostPreview ? "default" : "outline"}
                size="sm"
                aria-label={isPostPreview ? "Hide preview" : "Show preview"}
                onClick={togglePostPreview}
                className="gap-1.5"
              >
                {isPostPreview ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
                <span className="hidden sm:inline">
                  {isPostPreview ? "Hide preview" : "Show preview"}
                </span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Close modal"
              onClick={handleClose}
            >
              <X className="size-4" />
            </Button>
          </div>
        </header>

        {/* Body */}
        <div
          className={cn(
            "min-h-0 flex-1",
            isEditingPosts ? "flex flex-col overflow-hidden" : "overflow-y-auto",
            scrollBarThin,
          )}
        >
          {workFlow === "connect_channel" && <ConnectChannelsPanel mode="picker" />}
          {workFlow === "generate_post" && <GeneratePostFlow />}
          {workFlow === "create_post" && isEditingPosts && <GeneratedContent />}
          {workFlow === "create_post" && !isEditingPosts && (
            socialStatus === "error" ? (
              <div role="alert" className="mx-auto grid max-w-md justify-items-center gap-3 p-8 text-center">
                <p className="text-sm text-muted-foreground">Connected profiles could not be loaded, so the editor is not ready yet.</p>
                <Button type="button" variant="outline" onClick={() => void reloadAccounts(true)}>
                  <RefreshCw className="size-4" /> Retry
                </Button>
              </div>
            ) : (
              <div role="status" aria-busy="true" className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" /> Preparing the post editor…
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
