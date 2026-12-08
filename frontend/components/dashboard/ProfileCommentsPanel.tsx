"use client";

import { Button } from "@/components/ui/button";
import {
  deleteProfileComment,
  listProfileComments,
  replyToProfileComment,
} from "@/lib/api/publishing";
import { getErrorMessage } from "@/lib/api/client";
import { connectedAccountAvatar } from "@/lib/channels";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { ChannelAvatar } from "./channels/ChannelAvatar";
import type { CommentRow } from "./comments/types";
import { LoaderCircle, MessageCircle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function ProfileCommentsPanel() {
  const workspaceId = useSocialAccountStore((state) => state.workspaceId);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const profiles = useMemo(
    () =>
      accounts.filter(
        (account) => account.platform === "facebook" && account.status === "active",
      ),
    [accounts],
  );
  const [accountId, setAccountId] = useState("");
  const [placementId, setPlacementId] = useState("");
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedContext, setLoadedContext] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const selectedAccountId = profiles.some((account) => account.id === accountId)
    ? accountId
    : profiles[0]?.id ?? "";
  const currentAccount = profiles.find((account) => account.id === selectedAccountId);
  const placements = currentAccount?.placements.filter(
    (placement) => placement.destination_type === "page" && placement.status === "active",
  ) ?? [];
  const selectedPlacementId = placements.some(
    (placement) => placement.id === placementId,
  )
    ? placementId
    : "";
  const context = `${workspaceId ?? ""}:${selectedAccountId}:${selectedPlacementId}`;

  const loadComments = useCallback(async () => {
    const sequence = ++requestSequence.current;
    if (!workspaceId || !selectedAccountId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await listProfileComments(
        workspaceId,
        selectedAccountId,
        selectedPlacementId || undefined,
      );
      const raw = result.comments.data;
      if (sequence === requestSequence.current) {
        setComments(
          Array.isArray(raw)
          ? raw.filter(
              (item): item is CommentRow =>
                isRecord(item) && typeof item.id === "string",
            )
          : [],
        );
        setLoadedContext(context);
      }
    } catch (requestError) {
      if (sequence === requestSequence.current) {
        setError(getErrorMessage(requestError, "Profile comments could not be loaded."));
        setLoadedContext(context);
      }
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [workspaceId, selectedAccountId, selectedPlacementId, context]);

  useEffect(() => {
    void Promise.resolve().then(loadComments);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadComments();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadComments, selectedAccountId]);

  const sendReply = async (parentId: string) => {
    const body = replies[parentId]?.trim();
    if (!workspaceId || !body) return;
    try {
      await replyToProfileComment(workspaceId, selectedAccountId, body, parentId);
      setReplies((current) => ({ ...current, [parentId]: "" }));
      await loadComments();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Profile comment reply could not be sent."));
    }
  };
  const visibleComments = loadedContext === context ? comments : [];

  const removeComment = async (commentId: string) => {
    if (!workspaceId) return;
    try {
      await deleteProfileComment(workspaceId, selectedAccountId, commentId);
      await loadComments();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Profile comment could not be deleted."));
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
            <MessageCircle className="size-4" />
            Profile comments
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Review comments on Facebook Pages and reply from Hepfol.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadComments()} disabled={!selectedAccountId || loading}>
          {loading ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          Refresh
        </Button>
      </header>

      {profiles.length === 0 ? (
        <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
          Connect an active Facebook Page to manage profile comments.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium">
              Profile
              <select
                value={selectedAccountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                  setPlacementId("");
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm font-normal"
              >
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>{profile.account_name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              Page
              <select
                value={selectedPlacementId}
                onChange={(event) => setPlacementId(event.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm font-normal"
              >
                <option value="">All profile comments</option>
                {placements.map((placement) => (
                  <option key={placement.id} value={placement.id}>{placement.name}</option>
                ))}
              </select>
            </label>
          </div>
          {currentAccount ? (
            <div className="flex items-center gap-2 rounded-lg bg-muted/35 px-3 py-2">
              <ChannelAvatar
                platform={currentAccount.platform}
                label={currentAccount.account_name}
                src={
                  selectedPlacementId
                    ? placements.find(
                        (placement) => placement.id === selectedPlacementId,
                      )?.avatar_url ?? null
                    : connectedAccountAvatar(currentAccount)
                }
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium">{currentAccount.account_name}</p>
                <p className="text-[11px] text-muted-foreground">Connected profile</p>
              </div>
            </div>
          ) : null}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {loading ? (
            <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> Loading comments…
            </p>
          ) : visibleComments.length === 0 ? (
            <p className="rounded-xl bg-muted/40 p-5 text-center text-sm text-muted-foreground">
              No profile comments were returned.
            </p>
          ) : (
            <ul className="space-y-2">
              {visibleComments.map((comment) => (
                <li key={comment.id} className="rounded-xl border border-border/70 p-3">
                  <div className="flex items-start gap-2.5">
                    <ChannelAvatar
                      platform="facebook"
                      label={typeof comment.username === "string" ? comment.username : "Comment author"}
                      src={
                        typeof comment.avatar_url === "string" && /^https?:\/\//i.test(comment.avatar_url)
                          ? comment.avatar_url
                          : null
                      }
                      size="sm"
                      showPlatformBadge={false}
                    />
                    <div className="min-w-0 flex-1">
                      {typeof comment.username === "string" && (
                        <p className="mb-1 text-xs font-medium text-muted-foreground">{comment.username}</p>
                      )}
                      <p className="whitespace-pre-wrap text-sm">
                        {typeof comment.body === "string" ? comment.body : "Comment"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      value={replies[comment.id] ?? ""}
                      onChange={(event) =>
                        setReplies((current) => ({
                          ...current,
                          [comment.id]: event.target.value,
                        }))
                      }
                      aria-label={`Reply to comment ${comment.id}`}
                      placeholder="Write a reply…"
                      maxLength={10_000}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs"
                    />
                    <Button type="button" size="sm" variant="outline" disabled={!replies[comment.id]?.trim()} onClick={() => void sendReply(comment.id)}>
                      Reply
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => void removeComment(comment.id)}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
