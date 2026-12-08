"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/api/client";
import { createPost, uploadPublishingMedia } from "@/lib/api/publishing";
import type { SocialChannel } from "@/lib/api/types";
import { connectedAccountAvatar } from "@/lib/channels";
import { PLATFORM_MEDIA_RULES } from "@/lib/platform-media-rules";
import type { PostFormat, PreviewPost } from "@/lib/types/preview";
import { cn } from "@/lib/utils";
import { useComposerStore } from "@/stores/composer-store";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useGenerationStore } from "@/stores/generation-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import { useUploadStore } from "@/stores/upload-store";
import { scrollBarThin } from "@/utils/general_styles";
import { AlertCircle, Check, LoaderCircle, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { ChannelAvatar } from "../channels/ChannelAvatar";
import { PostActionBar } from "./PostActionBar";
import { PostEditor } from "./PostEditor";
import { PostPreview } from "./PostPreview";
import type { ComposerTarget, EditorMediaFile } from "./types";

const FORMATS: { value: PostFormat; label: string }[] = [
  { value: "post", label: "Post" },
  { value: "reel", label: "Reel" },
  { value: "story", label: "Story" },
];

const MAX_PUBLISH_TARGETS = 6;

function targetLabel(target: ComposerTarget) {
  return target.placementName ?? target.accountName;
}

function targetAccessibleLabel(target: ComposerTarget) {
  return target.placementName
    ? `${target.accountName} · ${target.placementName}`
    : target.accountName;
}

function getFutureTimestamp(value: string): string | null {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp) || timestamp <= Date.now()) return null;
  return new Date(timestamp).toISOString();
}

export function GeneratedContent() {
  const drafts = useGenerationStore((state) => state.drafts);
  const activeChannel = useGenerationStore((state) => state.activeChannel);
  const updateDraftContent = useGenerationStore(
    (state) => state.updateDraftContent,
  );
  const ensureDraft = useGenerationStore((state) => state.ensureDraft);
  const resetGeneration = useGenerationStore((state) => state.reset);
  const resetComposer = useComposerStore((state) => state.reset);
  const resetUpload = useUploadStore((state) => state.reset);
  const closeComposer = useUiStore((state) => state.closeComposer);
  const openComposer = useUiStore((state) => state.openComposer);
  const workFlow = useUiStore((state) => state.workFlow);

  const isPostPreview = useUiStore((state) => state.isPostPreview);
  const composerFiles = useComposerStore((state) => state.files);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const workspaceId = useSocialAccountStore((state) => state.workspaceId);
  const entitlement = useEntitlementStore((state) => state.entitlements);

  const [formats, setFormats] = useState<
    Partial<Record<SocialChannel, PostFormat>>
  >({});
  const [sharedMedia, setSharedMedia] = useState<
    (EditorMediaFile & { remoteUrl?: string })[]
  >(() =>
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
  const [selectedTargetKeys, setSelectedTargetKeys] = useState<string[] | null>(
    null,
  );
  const [activeTargetKey, setActiveTargetKey] = useState<string | null>(null);
  const [targetContent, setTargetContent] = useState<Record<string, string>>(
    {},
  );
  const [isCustomizingNetworks, setIsCustomizingNetworks] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeDraft =
    drafts.find((draft) => draft.channel === activeChannel) ?? drafts[0];
  const targetOptions = useMemo(() => {
    const targets: ComposerTarget[] = [];
    for (const account of accounts) {
      if (account.status !== "active") continue;
      const activePlacements = account.placements.filter(
        (item) =>
          item.status === "active" &&
          (account.platform !== "linkedin" ||
            item.destination_type === "organization"),
      );
      if (account.platform === "linkedin") {
        targets.push({
          key: `${account.id}:personal`,
          accountId: account.id,
          platform: account.platform,
          accountName: account.account_name,
          avatarUrl: connectedAccountAvatar(account),
        });
      }

      if (account.platform === "facebook" || activePlacements.length > 0) {
        for (const placement of activePlacements) {
          targets.push({
            key: `${account.id}:${placement.id}`,
            accountId: account.id,
            platform: account.platform,
            accountName: account.account_name,
            avatarUrl: placement.avatar_url ?? null,
            placementId: placement.id,
            placementName: placement.name,
          });
        }
      } else if (account.platform !== "linkedin") {
        targets.push({
          key: `${account.id}:profile`,
          accountId: account.id,
          platform: account.platform,
          accountName: account.account_name,
          avatarUrl: connectedAccountAvatar(account),
        });
      }
    }
    return targets;
  }, [accounts]);
  const defaultTargetKeys = (
    workFlow === "create_post"
      ? targetOptions
      : targetOptions.filter((target) =>
          drafts.some((draft) => draft.channel === target.platform),
        )
  )
    .slice(0, MAX_PUBLISH_TARGETS)
    .map((target) => target.key);
  const selectedKeys = (selectedTargetKeys ?? defaultTargetKeys)
    .filter((key) => targetOptions.some((target) => target.key === key))
    .slice(0, MAX_PUBLISH_TARGETS);
  const selectedTargets = targetOptions.filter((target) =>
    selectedKeys.includes(target.key),
  );
  const activeTarget =
    selectedTargets.find((target) => target.key === activeTargetKey) ??
    selectedTargets[0];
  if (!activeDraft) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
        No drafts remaining. Close the modal to start a new post.
      </div>
    );
  }

  const editorChannel =
    isCustomizingNetworks && activeTarget
      ? activeTarget.platform
      : activeDraft.channel;
  const editorDraft =
    drafts.find((draft) => draft.channel === editorChannel) ?? activeDraft;
  const firstComment = firstComments[editorDraft.id] ?? "";
  const isShareToFeed = shareToFeed[editorDraft.id] ?? true;
  const editorContent =
    isCustomizingNetworks && activeTarget
      ? (targetContent[activeTarget.key] ??
        (editorDraft.content || activeDraft.content))
      : activeDraft.content;
  const activeFormat = formats[editorChannel] ?? "post";
  const showFormatTabs =
    editorChannel === "instagram" || editorChannel === "facebook";
  const previewTarget = isCustomizingNetworks
    ? activeTarget
    : (selectedTargets.find(
        (target) => target.platform === activeDraft.channel,
      ) ?? selectedTargets[0]);
  const isReel = showFormatTabs && activeFormat === "reel";
  const previewPost: PreviewPost & { maxCharacters: number } = {
    channel: editorChannel,
    label: editorDraft.label,
    format: showFormatTabs ? activeFormat : "post",
    hookOverlay: editorDraft.hook || undefined,
    accountName: previewTarget ? targetLabel(previewTarget) : undefined,
    avatarUrl: previewTarget?.avatarUrl,
    maxCharacters: editorDraft.maxCharacters,
  };
  const subscriptionBlocked = Boolean(
    entitlement &&
    entitlement.tier !== "free_trial" &&
    ["past_due", "canceled", "expired"].includes(
      entitlement.subscriptionStatus,
    ),
  );
  const publishingBlocked =
    subscriptionBlocked || entitlement?.postproxyBillingActive === false;
  const canPublishImmediately = !publishingBlocked;
  const canSchedule =
    Boolean(entitlement?.features.canSchedulePublish) && !publishingBlocked;
  const publishDisabledReason = subscriptionBlocked
    ? "Your subscription needs attention before you can publish."
    : entitlement?.postproxyBillingActive === false
      ? "Publishing is temporarily paused while the publishing service is unavailable."
      : undefined;

  const toggleTarget = (key: string) => {
    const target = targetOptions.find((item) => item.key === key);
    const currentlySelected = selectedKeys.includes(key);
    if (
      target &&
      !currentlySelected &&
      selectedKeys.length >= MAX_PUBLISH_TARGETS
    ) {
      toast.add({
        type: "error",
        title: "Six profile limit",
        description: "Choose up to six profiles or placements for one post.",
      });
      return;
    }
    if (
      target &&
      !currentlySelected &&
      !drafts.some((draft) => draft.channel === target.platform)
    ) {
      ensureDraft(target.platform, activeDraft.content);
    }
    setSelectedTargetKeys((current) => {
      const selected = (current ?? defaultTargetKeys).filter((item) =>
        targetOptions.some((option) => option.key === item),
      );
      return selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key];
    });
  };

  const uploadMedia = async () => {
    if (!workspaceId)
      throw new Error("Your account is still loading. Try again in a moment.");
    const urls: string[] = [];
    for (const item of sharedMedia) {
      if (item.remoteUrl) {
        urls.push(item.remoteUrl);
        continue;
      }
      const result = await uploadPublishingMedia(workspaceId, item.file);
      urls.push(result.media.url);
      setSharedMedia((current) =>
        current.map((media) =>
          media.id === item.id
            ? { ...media, remoteUrl: result.media.url }
            : media,
        ),
      );
    }
    return urls;
  };

  const submit = async (mode: "draft" | "publish" | "schedule") => {
    if (!workspaceId) {
      setSubmitError("Your account is still loading. Try again in a moment.");
      return;
    }
    if (selectedTargets.length === 0) {
      setSubmitError("Select at least one connected profile to continue.");
      return;
    }
    if (mode === "publish" && !canPublishImmediately) {
      setSubmitError(
        publishDisabledReason ?? "Publishing is unavailable for this account.",
      );
      return;
    }
    if (
      selectedTargets.some((target) => target.platform === "tiktok") &&
      sharedMedia.some((item) => item.type === "video") &&
      (sharedMedia.length !== 1 || sharedMedia[0]?.type !== "video")
    ) {
      setSubmitError(
        "TikTok video posts require one video and cannot mix images and video.",
      );
      return;
    }
    if (mode === "schedule" && !canSchedule) {
      setSubmitError(
        publishDisabledReason ??
          "Scheduling is not available on your current plan.",
      );
      return;
    }
    let scheduledAt: string | undefined;
    if (mode === "schedule") {
      const futureTimestamp = getFutureTimestamp(scheduleAt);
      if (!futureTimestamp) {
        setSubmitError("Choose a future date and time to schedule this post.");
        return;
      }
      scheduledAt = futureTimestamp;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      const media = await uploadMedia();
      const result = await createPost(workspaceId, {
        body: activeDraft.content,
        media,
        ...(scheduledAt ? { scheduledAt } : {}),
        draft: mode === "draft",
        targets: selectedTargets.map((target) => {
          const draft = drafts.find((item) => item.channel === target.platform);
          const format = formats[target.platform] ?? "post";
          const options: Record<string, unknown> = {};
          if (
            target.platform === "facebook" ||
            target.platform === "instagram"
          ) {
            options.format = format;
            if (format === "reel" && target.platform === "instagram") {
              options.share_to_feed = shareToFeed[draft?.id ?? ""] ?? true;
            }
            const comment = firstComments[draft?.id ?? ""]?.trim();
            if (
              comment &&
              (target.platform === "facebook" ||
                target.platform === "instagram")
            ) {
              options.first_comment = comment;
            }
          }
          if (target.platform === "tiktok" && media.length > 0) {
            options.format =
              sharedMedia[0]?.type === "video" ? "video" : "image";
          }
          return {
            connectedAccountId: target.accountId,
            ...(target.placementId ? { placementId: target.placementId } : {}),
            caption:
              (target.platform === "facebook" ||
                target.platform === "instagram") &&
              format === "story"
                ? ""
                : (targetContent[target.key] ??
                  (draft?.content || activeDraft.content)),
            platformOptions: options,
          };
        }),
      });
      const failedTargets = result.outcomes.filter(
        (item) => !item.success,
      ).length;
      toast.add({
        type: failedTargets > 0 ? "error" : "success",
        title:
          failedTargets > 0
            ? `${failedTargets} profile${failedTargets === 1 ? "" : "s"} need attention`
            : mode === "draft"
              ? "Draft saved"
              : mode === "schedule"
                ? "Post scheduled"
                : "Publishing started",
        description:
          failedTargets > 0
            ? "Open Contents to review target statuses and errors."
            : mode === "publish"
              ? "PostProxy will report each platform’s delivery status."
              : undefined,
      });
      resetUpload();
      resetGeneration();
      resetComposer();
      closeComposer();
    } catch (error) {
      const message = getErrorMessage(
        error,
        "The post could not be submitted.",
      );
      setSubmitError(message);
      toast.add({
        type: "error",
        title: "Post not submitted",
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "relative grid min-h-0 flex-1 grid-cols-1 overflow-hidden transition-all",
          isPostPreview ? "lg:grid-cols-[58%_42%]" : "lg:grid-cols-1",
        )}
      >
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          <div className="shrink-0 space-y-2 border-b border-border/70 px-4 py-3">
            <div className="flex min-h-9 flex-wrap items-center gap-2">
              {selectedTargets.length ? (
                selectedTargets.map((target) => (
                  <button
                    key={target.key}
                    type="button"
                    title={`Remove ${targetAccessibleLabel(target)} from this post`}
                    aria-label={`Remove ${targetAccessibleLabel(target)} from this post`}
                    onClick={() => toggleTarget(target.key)}
                    className="rounded-full outline-none ring-offset-background transition hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <ChannelAvatar
                      platform={target.platform}
                      label={targetLabel(target)}
                      src={target.avatarUrl}
                      size="lg"
                    />
                  </button>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">
                  Choose where to publish
                </span>
              )}
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-lg"
                      variant="outline"
                      aria-label="Add a connected profile or placement"
                      title="Add a connected profile or placement"
                      className="shrink-0 rounded-xl"
                    >
                      <Plus className="size-4" />
                    </Button>
                  }
                />
                <PopoverContent align="start" className="w-80 p-2">
                  <div className="px-2 py-1">
                    <p className="text-sm font-semibold">Connected profiles</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Add a profile or placement as a publishing target.
                    </p>
                  </div>
                  {targetOptions.length ? (
                    <>
                      <p className="px-2 py-2 text-xs text-muted-foreground">
                        {selectedTargets.length} of {MAX_PUBLISH_TARGETS}{" "}
                        selected
                      </p>
                      <ul className="max-h-72 space-y-1 overflow-y-auto">
                        {targetOptions.map((target) => (
                          <li key={target.key}>
                            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-muted">
                              <Checkbox
                                checked={selectedKeys.includes(target.key)}
                                onCheckedChange={() => toggleTarget(target.key)}
                                aria-label={`Publish to ${targetAccessibleLabel(target)}`}
                              />
                              <ChannelAvatar
                                platform={target.platform}
                                label={targetLabel(target)}
                                src={target.avatarUrl}
                                size="sm"
                              />
                              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                {targetLabel(target)}
                                {target.placementName ? (
                                  <span className="block truncate text-xs font-normal text-muted-foreground">
                                    {target.accountName}
                                  </span>
                                ) : null}
                              </span>
                              {selectedKeys.includes(target.key) ? (
                                <Check className="size-4 text-primary" />
                              ) : null}
                            </label>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <div className="space-y-3 px-2 py-4">
                      <p className="text-sm text-muted-foreground">
                        No connected profiles yet.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openComposer("connect_channel")}
                      >
                        <Plus className="size-3.5" /> Connect a channel
                      </Button>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </div>
            {isCustomizingNetworks && selectedTargets.length > 0 ? (
              <div
                role="tablist"
                aria-label="Customize each selected profile"
                className={cn("flex gap-2 overflow-x-auto", scrollBarThin)}
              >
                {selectedTargets.map((target) => {
                  const isSelected = target.key === activeTarget?.key;
                  return (
                    <button
                      key={target.key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setActiveTargetKey(target.key)}
                      className={cn(
                        "shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                        isSelected
                          ? "border-primary/50 bg-primary/10 text-foreground"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {targetLabel(target)}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {showFormatTabs && (
            <RadioGroup
              value={activeFormat}
              onValueChange={(value: string) =>
                setFormats((current) => ({
                  ...current,
                  [editorChannel]: value as PostFormat,
                }))
              }
              className="flex w-fit shrink-0 gap-4 border-b border-border/60 px-6 py-2.5"
            >
              {FORMATS.map((format) => (
                <div key={format.value} className="flex items-center gap-1.5">
                  <RadioGroupItem
                    value={format.value}
                    id={`format-${editorChannel}-${format.value}`}
                  />
                  <Label
                    htmlFor={`format-${editorChannel}-${format.value}`}
                    className="text-xs"
                  >
                    {format.label}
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
              value={editorContent}
              onChange={(value) => {
                if (isCustomizingNetworks && activeTarget) {
                  setTargetContent((current) => ({
                    ...current,
                    [activeTarget.key]: value,
                  }));
                } else {
                  updateDraftContent(activeDraft.id, value);
                }
              }}
              media={sharedMedia}
              onMediaChange={setSharedMedia}
              platformRules={PLATFORM_MEDIA_RULES[editorChannel]}
              firstComment={firstComment}
              onFirstCommentChange={(value) =>
                setFirstComments((current) => ({
                  ...current,
                  [editorDraft.id]: value,
                }))
              }
              shareToFeed={isShareToFeed}
              onShareToFeedChange={(value) =>
                setShareToFeed((current) => ({
                  ...current,
                  [editorDraft.id]: value,
                }))
              }
              showFirstComment={["instagram", "facebook"].includes(
                editorChannel,
              )}
              showShareToFeed={isReel && editorChannel === "instagram"}
            />
          </div>
        </div>

        {isPostPreview && (
          <div className="absolute inset-0 z-20 flex h-full min-h-0 flex-col border-l border-border bg-muted/95 backdrop-blur-sm lg:static lg:bg-muted/30">
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
              <div className="flex items-center gap-2">
                <h6 className="font-heading text-sm font-semibold">
                  {isCustomizingNetworks && activeTarget
                    ? targetLabel(activeTarget)
                    : activeDraft.label}{" "}
                  Preview
                </h6>
                {showFormatTabs && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize text-muted-foreground">
                    {activeFormat}
                  </span>
                )}
              </div>
            </div>
            <div
              className={cn(
                "min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6",
                scrollBarThin,
              )}
            >
              <PostPreview
                post={previewPost}
                content={editorContent}
                media={sharedMedia}
                firstComment={firstComment}
                shareToFeed={isShareToFeed}
              />
            </div>
          </div>
        )}
      </div>

      {submitError && (
        <div
          role="alert"
          className="shrink-0 border-t border-border/70 bg-card px-4 py-2"
        >
          <p className="flex items-center gap-2 text-xs text-destructive">
            <AlertCircle className="size-3.5" />
            {submitError}
          </p>
        </div>
      )}

      <PostActionBar
        scheduleAt={scheduleAt}
        onScheduleAtChange={setScheduleAt}
        onSaveDrafts={() => void submit("draft")}
        onPublishNow={() => void submit("publish")}
        onSchedule={() => void submit("schedule")}
        isSubmitting={submitting}
        disabled={selectedTargets.length === 0}
        canPublishImmediately={canPublishImmediately}
        publishDisabledReason={publishDisabledReason}
        canSchedule={canSchedule}
        isCustomizingNetworks={isCustomizingNetworks}
        onCustomizeEachNetwork={() => setIsCustomizingNetworks(true)}
      />
      {submitting && (
        <span className="sr-only" role="status">
          <LoaderCircle className="animate-spin" />
          Submitting post
        </span>
      )}
    </div>
  );
}
