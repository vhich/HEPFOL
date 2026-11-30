"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { CHANNELS_BY_ID } from "@/lib/channels";
import { PLATFORM_MEDIA_RULES } from "@/lib/platform-media-rules";
import type { PostFormat, PreviewPost } from "@/lib/types/preview";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useComposerStore } from "@/stores/composer-store";
import { useGenerationStore } from "@/stores/generation-store";
import { useUiStore } from "@/stores/ui-store";
import { scrollBarThin } from "@/utils/general_styles";
import { X } from "lucide-react";
import { useState } from "react";
import { type EditorMediaFile, PostEditor } from "./PostEditor";
import { PostPreview } from "./PostPreview";

const FORMATS: { value: PostFormat; label: string }[] = [
  { value: "post", label: "Post" },
  { value: "reel", label: "Reel" },
  { value: "story", label: "Story" },
];

export function GeneratedContent() {
  const user = useAuthStore((state) => state.user);
  const drafts = useGenerationStore((state) => state.drafts);
  const activeChannel = useGenerationStore((state) => state.activeChannel);
  const setActiveChannel = useGenerationStore((state) => state.setActiveChannel);
  const updateDraftContent = useGenerationStore(
    (state) => state.updateDraftContent,
  );
  const removeDraft = useGenerationStore((state) => state.removeDraft);

  const isPostPreview = useUiStore((state) => state.isPostPreview);
  const setPostPreview = useUiStore((state) => state.setPostPreview);

  const composerFiles = useComposerStore((state) => state.files);

  const [activeFormat, setActiveFormat] = useState<PostFormat>("post");
  const [sharedMedia, setSharedMedia] = useState<EditorMediaFile[]>(() =>
    composerFiles
      .filter(
        (item) =>
          item.preview &&
          (item.file.type.startsWith("image/") ||
            item.file.type.startsWith("video/")),
      )
      .map((item) => ({
        id: item.id,
        file: item.file,
        previewUrl: item.preview!,
        type: item.file.type.startsWith("video/") ? "video" : "image",
      })),
  );
  const [firstComments, setFirstComments] = useState<Record<string, string>>(
    {},
  );
  const [shareToFeed, setShareToFeed] = useState<Record<string, boolean>>({});

  const activeDraft =
    drafts.find((draft) => draft.channel === activeChannel) ?? drafts[0];

  if (!activeDraft) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
        No drafts remaining. Close the modal to start a new post.
      </div>
    );
  }

  const firstComment = firstComments[activeDraft.id] ?? "";
  const isShareToFeed = shareToFeed[activeDraft.id] ?? true;

  const showFormatTabs =
    activeDraft.channel === "instagram" || activeDraft.channel === "facebook";
  const isReel = showFormatTabs && activeFormat === "reel";

  const previewPost: PreviewPost & { maxCharacters: number } = {
    channel: activeDraft.channel,
    label: activeDraft.label,
    format: showFormatTabs ? activeFormat : "post",
    hookOverlay: activeDraft.hook || undefined,
    maxCharacters: activeDraft.maxCharacters,
  };

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "relative grid h-full min-h-0 flex-1 grid-cols-1 overflow-hidden transition-all",
          isPostPreview ? "xl:grid-cols-[58%_42%]" : "xl:grid-cols-1",
        )}
      >
        {/* LEFT – Editor */}
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          <div
            className={cn(
              "flex shrink-0 gap-4 overflow-x-auto border-b px-4 py-3",
              scrollBarThin,
            )}
          >
            {drafts.map((draft) => {
              const meta = CHANNELS_BY_ID[draft.channel];
              const Icon = meta?.icon;
              const isSelected = draft.channel === activeDraft.channel;

              return (
                <div
                  key={draft.id}
                  onClick={() => {
                    setActiveChannel(draft.channel);
                    setActiveFormat("post");
                  }}
                  className={cn(
                    "group relative flex shrink-0 cursor-pointer items-center gap-2 rounded-full p-0.5 transition-all",
                    isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                  )}
                >
                  <Avatar size={isSelected ? "lg" : "default"}>
                    <AvatarImage src={user?.avatarUrl ?? ""} alt="" />
                    <AvatarFallback>{user?.initials ?? "HE"}</AvatarFallback>
                  </Avatar>

                  {meta && Icon && (
                    <span
                      className={cn(
                        "absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-md shadow-sm",
                        meta.iconBackground,
                        meta.iconForeground,
                      )}
                    >
                      <Icon className="size-3.5" />
                    </span>
                  )}

                  {drafts.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${draft.label} draft`}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeDraft(draft.id);
                      }}
                      className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full border border-border bg-card text-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {showFormatTabs && (
            <RadioGroup
              value={activeFormat}
              onValueChange={(value) => setActiveFormat(value as PostFormat)}
              className="flex w-fit shrink-0 gap-4 border-b border-border/60 px-6 py-2.5"
            >
              {FORMATS.map((f) => (
                <div key={f.value} className="flex items-center gap-1.5">
                  <RadioGroupItem value={f.value} id={`format-${f.value}`} />
                  <Label htmlFor={`format-${f.value}`} className="text-xs">
                    {f.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          )}

          <div
            className={cn(
              "min-h-0 w-full flex-1 overflow-y-auto overscroll-contain",
              scrollBarThin,
            )}
          >
            <PostEditor
              post={previewPost}
              value={activeDraft.content}
              onChange={(value) => updateDraftContent(activeDraft.id, value)}
              media={sharedMedia}
              onMediaChange={setSharedMedia}
              platformRules={PLATFORM_MEDIA_RULES[activeDraft.channel]}
              firstComment={firstComment}
              onFirstCommentChange={(val) =>
                setFirstComments((c) => ({ ...c, [activeDraft.id]: val }))
              }
              shareToFeed={isShareToFeed}
              onShareToFeedChange={(val) =>
                setShareToFeed((s) => ({ ...s, [activeDraft.id]: val }))
              }
              showFirstComment={[
                "instagram",
                "facebook",
                "linkedin",
                "threads",
              ].includes(activeDraft.channel)}
              showShareToFeed={isReel}
            />
          </div>
        </div>

        {/* RIGHT – Preview */}
        {isPostPreview && (
          <div className="absolute inset-0 z-20 flex h-full min-h-0 flex-col border-l border-border bg-muted/95 backdrop-blur-sm xl:static xl:bg-muted/30">
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
              <div className="flex items-center gap-2">
                <h6 className="font-heading text-sm font-semibold">
                  {activeDraft.label} Preview
                </h6>
                {showFormatTabs && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize text-muted-foreground">
                    {activeFormat}
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPostPreview(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground xl:hidden"
              >
                <X className="size-4" />
              </button>
            </div>

            <div
              className={cn(
                "min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6",
                scrollBarThin,
              )}
            >
              <PostPreview
                post={previewPost}
                content={activeDraft.content}
                media={sharedMedia}
                firstComment={firstComment}
                shareToFeed={isShareToFeed}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
