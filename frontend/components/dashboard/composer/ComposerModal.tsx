"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { WorkFlowType } from "@/lib/dashboard_types";
import { cn } from "@/lib/utils";
import { useComposerStore } from "@/stores/composer-store";
import { useGenerationStore } from "@/stores/generation-store";
import { useUiStore } from "@/stores/ui-store";
import { useUploadStore } from "@/stores/upload-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { scrollBarThin } from "@/utils/general_styles";
import { Eye, EyeOff, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  PostActionBar,
  type ScheduleMode,
} from "../generated-posts/PostActionBar";
import { ConnectChannelsPanel } from "./ConnectChannelsPanel";
import { CreatePostFlow } from "./CreatePostFlow";
import { GeneratePostFlow } from "./GeneratePostFlow";

const TITLES: Record<Exclude<WorkFlowType, "">, string> = {
  generate_post: "Generate posts from media",
  create_post: "Create a post",
  connect_channel: "Connect channels",
};

export function ComposerModal() {
  const isOpen = useUiStore((state) => state.isComposerOpen);
  const workFlow = useUiStore((state) => state.workFlow);
  const isPostPreview = useUiStore((state) => state.isPostPreview);
  const closeComposer = useUiStore((state) => state.closeComposer);
  const togglePostPreview = useUiStore((state) => state.togglePostPreview);

  const isGenerated = useComposerStore((state) => state.isGenerated);
  const resetComposer = useComposerStore((state) => state.reset);
  const resetUpload = useUploadStore((state) => state.reset);
  const resetGeneration = useGenerationStore((state) => state.reset);
  const drafts = useGenerationStore((state) => state.drafts);
  const savePosts = useWorkspaceStore((state) => state.savePosts);

  const [createAnother, setCreateAnother] = useState(false);
  const [scheduleMode, setScheduleMode] =
    useState<ScheduleMode>("next-available");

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

  const handlePersistDrafts = (
    status: "draft" | "scheduled" | "published",
    mode?: ScheduleMode,
  ) => {
    if (drafts.length === 0) return;

    const scheduledFor =
      status === "scheduled"
        ? mode === "next-available"
          ? new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
          : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        : undefined;

    savePosts(
      drafts.map((draft) => ({
        channel: draft.channel,
        label: draft.label,
        content: draft.content,
        hook: draft.hook,
        status,
        scheduledFor,
      })),
    );

    toast.add({
      type: "success",
      title:
        status === "draft"
          ? `Saved ${drafts.length} draft${drafts.length > 1 ? "s" : ""}`
          : status === "published"
            ? `Queued ${drafts.length} post${drafts.length > 1 ? "s" : ""} for immediate publish`
            : `Scheduled ${drafts.length} post${drafts.length > 1 ? "s" : ""}`,
      description:
        status === "draft"
          ? "View them anytime in Contents."
          : "View them in Schedules.",
    });

    resetUpload();
    resetGeneration();
    resetComposer();

    if (!createAnother) {
      closeComposer();
    }
  };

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
          isGenerated
            ? "h-[90dvh] max-w-6xl"
            : workFlow === "connect_channel"
              ? "max-h-[90dvh] max-w-3xl"
              : "max-h-[90dvh] max-w-4xl",
        )}
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3 sm:px-6">
          <h2 className="font-heading text-lg font-semibold">
            {isGenerated ? "Review & edit posts" : TITLES[workFlow]}
          </h2>

          <div className="flex items-center gap-2">
            {isGenerated && (
              <Button
                type="button"
                variant={isPostPreview ? "default" : "outline"}
                size="sm"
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
            isGenerated ? "flex flex-col overflow-hidden" : "overflow-y-auto",
            scrollBarThin,
          )}
        >
          {workFlow === "connect_channel" && <ConnectChannelsPanel />}
          {workFlow === "generate_post" && <GeneratePostFlow />}
          {workFlow === "create_post" && <CreatePostFlow />}
        </div>

        {/* Footer action bar when editing generated/manual drafts */}
        {isGenerated && (
          <PostActionBar
            createAnother={createAnother}
            onCreateAnotherChange={setCreateAnother}
            onSaveDrafts={() => handlePersistDrafts("draft")}
            scheduleMode={scheduleMode}
            onScheduleModeChange={setScheduleMode}
            onSchedulePosts={(mode) =>
              handlePersistDrafts(
                mode === "publish-now" ? "published" : "scheduled",
                mode,
              )
            }
          />
        )}
      </div>
    </div>
  );
}
