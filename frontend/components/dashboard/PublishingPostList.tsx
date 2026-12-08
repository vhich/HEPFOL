"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/api/client";
import {
  actOnPostComment,
  cancelPost,
  commentSupport,
  deletePost,
  listPostComments,
  listPosts,
  publishPost,
  replyToPostComment,
  updatePost,
} from "@/lib/api/publishing";
import type { PostRecord, PostTargetRecord } from "@/lib/api/types";
import { CHANNELS_BY_ID, connectedAccountAvatar } from "@/lib/channels";
import { useSocialAccountStore } from "@/stores/social-account-store";
import {
  AlertCircle,
  CalendarClock,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PostCreationMenu } from "./PostCreationMenu";
import { ChannelAvatar } from "./channels/ChannelAvatar";
import type { CommentRow } from "./comments/types";
import type { PublishingPostListProps } from "./publishing/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readableDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

function dateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function targetStatusClass(status: string) {
  if (["published", "processed"].includes(status)) {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
  }
  if (
    ["failed", "partial_failed", "media_processing_failed"].includes(status)
  ) {
    return "bg-destructive/10 text-destructive";
  }
  if (["scheduled", "pending", "processing"].includes(status)) {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  }
  return "bg-muted text-muted-foreground";
}

export function PublishingPostList({ view }: PublishingPostListProps) {
  const workspaceId = useSocialAccountStore((state) => state.workspaceId);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [targets, setTargets] = useState<PostTargetRecord[]>([]);
  const [loadedContextId, setLoadedContextId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [expandedTargetId, setExpandedTargetId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editScheduleAt, setEditScheduleAt] = useState("");
  const requestSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    if (!workspaceId) {
      setLoadedContextId(null);
      setPosts([]);
      setTargets([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await listPosts(workspaceId);
      if (sequence === requestSequence.current) {
        setPosts(result.posts);
        setTargets(result.targets);
        setLoadedContextId(workspaceId);
      }
    } catch (requestError) {
      if (sequence === requestSequence.current) {
        setPosts([]);
        setTargets([]);
        setLoadedContextId(workspaceId);
        setError(getErrorMessage(requestError, "Posts could not be loaded."));
      }
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void Promise.resolve().then(load);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const visiblePosts = useMemo(
    () =>
      posts.filter((post) =>
        view === "contents"
          ? true
          : ["draft", "scheduled", "failed", "partial_failed"].includes(
              post.status,
            ),
      ),
    [posts, view],
  );
  const currentPosts = loadedContextId === workspaceId ? visiblePosts : [];
  const targetsByPost = useMemo(() => {
    const grouped = new Map<string, PostTargetRecord[]>();
    for (const target of targets) {
      const current = grouped.get(target.post_id) ?? [];
      current.push(target);
      grouped.set(target.post_id, current);
    }
    return grouped;
  }, [targets]);

  const handleAction = async (
    post: PostRecord,
    action: "publish" | "cancel" | "delete" | "delete-platform",
  ) => {
    if (!workspaceId) return;
    const actionLabel =
      action === "publish"
        ? "publish"
        : action === "cancel"
          ? "cancel"
          : "delete";
    if (
      ["delete", "delete-platform"].includes(action) &&
      !window.confirm(
        action === "delete-platform"
          ? "Delete this post from the connected social platform and PostProxy?"
          : "Delete this post from PostProxy and your publishing history?",
      )
    ) {
      return;
    }
    setBusyPostId(post.id);
    try {
      if (action === "publish") await publishPost(workspaceId, post.id);
      if (action === "cancel") await cancelPost(workspaceId, post.id);
      if (action === "delete" || action === "delete-platform") {
        await deletePost(workspaceId, post.id, action === "delete-platform");
      }
      toast.add({
        type: "success",
        title:
          action === "publish"
            ? "Publishing started"
            : action === "cancel"
              ? "Post cancelled"
              : "Post deleted",
      });
      await load();
    } catch (actionError) {
      toast.add({
        type: "error",
        title: `Couldn’t ${actionLabel} post`,
        description: getErrorMessage(actionError),
      });
      await load();
    } finally {
      setBusyPostId(null);
    }
  };

  const saveEdit = async (post: PostRecord) => {
    if (!workspaceId) return;
    const targetRows = targetsByPost.get(post.id) ?? [];
    const scheduledAt = editScheduleAt
      ? new Date(editScheduleAt).toISOString()
      : null;
    setBusyPostId(post.id);
    try {
      await updatePost(workspaceId, post.id, {
        body: editBody,
        scheduledAt,
        targets: targetRows.map((target) => ({
          id: target.id,
          caption: editBody,
          scheduledAt,
        })),
      });
      setEditingPostId(null);
      toast.add({ type: "success", title: "Post updated" });
      await load();
    } catch (actionError) {
      toast.add({
        type: "error",
        title: "Couldn’t update post",
        description: getErrorMessage(actionError),
      });
      await load();
    } finally {
      setBusyPostId(null);
    }
  };

  if (!workspaceId) {
    return (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        Your publishing history will appear here once your account is ready.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold">
            {view === "contents" ? "Contents" : "Schedule & drafts"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {view === "contents"
              ? "Track every platform target and manage post comments."
              : "Review scheduled posts, drafts, and posts that need attention."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Refresh
          </Button>
          {/* <PostCreationMenu label="New post" size="sm" /> */}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 text-destructive" />
            {error}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void load()}
          >
            Retry
          </Button>
        </div>
      )}

      {(loadedContextId !== workspaceId || loading) &&
      currentPosts.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card p-10 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Loading posts…
        </div>
      ) : currentPosts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center">
          <CalendarClock className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-3 font-heading text-lg font-medium">
            {view === "contents"
              ? "No posts yet"
              : "No scheduled posts or drafts"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a post, save a draft, or schedule it for later.
          </p>
          <PostCreationMenu label="Create a post" className="mt-5" />
        </div>
      ) : (
        <div className="space-y-3">
          {currentPosts.map((post) => {
            const postTargets = targetsByPost.get(post.id) ?? [];
            const busy = busyPostId === post.id;
            return (
              <article
                key={post.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
              >
                <header className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${targetStatusClass(post.status)}`}
                    >
                      {post.status.replaceAll("_", " ")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {post.scheduled_at
                        ? `Scheduled ${readableDate(post.scheduled_at)}`
                        : `Created ${readableDate(post.created_at)}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {post.status === "draft" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleAction(post, "publish")}
                        disabled={busy}
                      >
                        {busy ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : null}
                        Publish now
                      </Button>
                    )}
                    {["draft", "scheduled"].includes(post.status) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingPostId(post.id);
                          setEditBody(post.body);
                          setEditScheduleAt(dateTimeInput(post.scheduled_at));
                        }}
                        disabled={busy}
                      >
                        Edit
                      </Button>
                    )}
                    {["draft", "scheduled"].includes(post.status) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleAction(post, "cancel")}
                        disabled={busy}
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Delete post"
                      onClick={() => void handleAction(post, "delete")}
                      disabled={busy}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                    {post.status === "published" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void handleAction(post, "delete-platform")
                        }
                        disabled={busy}
                        className="text-destructive hover:text-destructive"
                      >
                        Delete from platform
                      </Button>
                    )}
                  </div>
                </header>

                {editingPostId === post.id ? (
                  <div className="mt-3 space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                    <label className="block space-y-1 text-xs font-medium">
                      Post caption
                      <textarea
                        value={editBody}
                        onChange={(event) => setEditBody(event.target.value)}
                        maxLength={63_206}
                        rows={4}
                        className="w-full rounded-lg border border-input bg-background p-2 text-sm font-normal"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      Schedule time
                      <input
                        type="datetime-local"
                        value={editScheduleAt}
                        onChange={(event) =>
                          setEditScheduleAt(event.target.value)
                        }
                        className="h-9 rounded-lg border border-input bg-background px-2 text-sm font-normal"
                      />
                    </label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void saveEdit(post)}
                        disabled={busy}
                      >
                        {busy ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : null}
                        Save changes
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingPostId(null)}
                        disabled={busy}
                      >
                        Discard
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6">
                    {post.body || "(No caption)"}
                  </p>
                )}
                {post.media.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {post.media.length} media item
                    {post.media.length === 1 ? "" : "s"}
                  </p>
                )}

                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {postTargets.map((target) => {
                    const channel = CHANNELS_BY_ID[target.platform];
                    const Icon = channel?.icon;
                    const account = accounts.find(
                      (item) => item.id === target.connected_account_id,
                    );
                    return (
                      <div
                        key={target.id}
                        className="rounded-xl border border-border/70 bg-muted/20 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {account ? (
                              <ChannelAvatar
                                platform={account.platform}
                                label={account.account_name}
                                src={
                                  target.placement_id
                                    ? (account.placements.find(
                                        (placement) =>
                                          placement.id === target.placement_id,
                                      )?.avatar_url ?? null)
                                    : connectedAccountAvatar(account)
                                }
                                size="sm"
                              />
                            ) : Icon ? (
                              <Icon className="size-4 shrink-0" />
                            ) : null}
                            <span className="min-w-0 truncate text-sm font-medium">
                              {target.account_name}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${targetStatusClass(target.platform_status ?? target.status)}`}
                          >
                            {(
                              target.platform_status ?? target.status
                            ).replaceAll("_", " ")}
                          </span>
                        </div>
                        {target.caption_override && (
                          <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">
                            {target.caption_override}
                          </p>
                        )}
                        {target.error && (
                          <p className="mt-2 text-xs text-destructive">
                            {target.error}
                          </p>
                        )}
                        {target.permalink && (
                          <a
                            href={target.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-block text-xs text-primary underline"
                          >
                            View published post
                          </a>
                        )}
                        {target.postproxy_post_id &&
                          commentSupport(target.platform) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="mt-1 h-7 gap-1 px-2 text-xs"
                              onClick={() =>
                                setExpandedTargetId((current) =>
                                  current === target.id ? null : target.id,
                                )
                              }
                            >
                              <MessageCircle className="size-3.5" />
                              {expandedTargetId === target.id
                                ? "Hide comments"
                                : "Comments"}
                            </Button>
                          )}
                        {expandedTargetId === target.id && (
                          <CommentsThread
                            workspaceId={workspaceId}
                            postId={post.id}
                            target={target}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CommentsThread({
  workspaceId,
  postId,
  target,
}: {
  workspaceId: string;
  postId: string;
  target: PostTargetRecord;
}) {
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await listPostComments(workspaceId, postId, target.id);
      const raw = response.comments.data;
      setComments(
        Array.isArray(raw)
          ? raw.filter(
              (item): item is CommentRow =>
                isRecord(item) && typeof item.id === "string",
            )
          : [],
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Comments could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, postId, target.id]);

  useEffect(() => {
    void Promise.resolve().then(loadComments);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadComments();
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [loadComments]);

  const submitReply = async (parentId?: string) => {
    if (!reply.trim()) return;
    try {
      await replyToPostComment(
        workspaceId,
        postId,
        target.id,
        reply.trim(),
        parentId,
      );
      setReply("");
      await loadComments();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Reply could not be sent."));
    }
  };

  const moderate = async (
    commentId: string,
    action: "hide" | "unhide" | "like" | "unlike" | "delete",
  ) => {
    try {
      await actOnPostComment(workspaceId, postId, target.id, commentId, action);
      await loadComments();
    } catch (requestError) {
      setError(
        getErrorMessage(requestError, "Comment action could not be completed."),
      );
    }
  };

  return (
    <div className="mt-2 space-y-2 border-t border-border/70 pt-2">
      {loading && (
        <p className="text-xs text-muted-foreground">Loading comments…</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {comments.map((comment) => (
        <div key={comment.id} className="rounded-lg bg-background p-2 text-xs">
          <div className="flex items-start gap-2">
            <ChannelAvatar
              platform={target.platform}
              label={
                typeof comment.username === "string"
                  ? comment.username
                  : "Comment author"
              }
              src={
                typeof comment.avatar_url === "string" &&
                /^https?:\/\//i.test(comment.avatar_url)
                  ? comment.avatar_url
                  : null
              }
              size="sm"
              showPlatformBadge={false}
            />
            <div className="min-w-0 flex-1">
              {typeof comment.username === "string" && (
                <p className="mb-1 text-muted-foreground">{comment.username}</p>
              )}
              <p className="whitespace-pre-wrap">
                {typeof comment.body === "string" ? comment.body : "Comment"}
              </p>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void submitReply(comment.id)}
              className="font-medium text-primary"
            >
              Reply to this comment
            </button>
            <button
              type="button"
              onClick={() => void moderate(comment.id, "like")}
              className="text-muted-foreground hover:text-foreground"
            >
              Like
            </button>
            <button
              type="button"
              onClick={() =>
                void moderate(
                  comment.id,
                  comment.status === "hidden" ? "unhide" : "hide",
                )
              }
              className="text-muted-foreground hover:text-foreground"
            >
              {comment.status === "hidden" ? "Unhide" : "Hide"}
            </button>
            <button
              type="button"
              onClick={() => void moderate(comment.id, "delete")}
              className="text-destructive"
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submitReply();
        }}
        className="flex gap-2"
      >
        <input
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          aria-label="Write a comment reply"
          placeholder="Write a reply…"
          maxLength={10_000}
          className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs"
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={!reply.trim() || loading}
        >
          Reply
        </Button>
      </form>
    </div>
  );
}
