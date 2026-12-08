"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { getErrorMessage, isApiError } from "@/lib/api/client";
import { startSocialAccountConnection } from "@/lib/api/social-accounts";
import type { SocialChannel } from "@/lib/api/types";
import { CHANNELS } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import {
  AlertCircle,
  LoaderCircle,
  Plus,
  RefreshCw,
  Share2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChannelAccountRow } from "../channels/ChannelAccountRow";
import { ChannelConnectDialog } from "../channels/ChannelConnectDialog";
import type {
  ChannelDisconnectTarget,
  ConnectChannelsPanelProps,
} from "../channels/types";

const INACTIVE_SUBSCRIPTION_STATES = ["past_due", "canceled", "expired"];

function userMessage(error: unknown) {
  if (isApiError(error)) {
    if (error.code === "SUBSCRIPTION_INACTIVE") {
      return "Your plan needs attention before you can connect a channel. Review your plan details and try again.";
    }
    if (error.code === "ACCOUNT_LIMIT_REACHED") {
      return "You’ve reached the connected-channel limit for your plan. Review plan options or disconnect a channel you no longer use.";
    }
    if (error.code === "platform_already_connected") {
      return "A profile for this platform is already connected. Manage your connected channels before adding another.";
    }
  }
  return getErrorMessage(
    error,
    "We couldn’t start this connection. Please try again.",
  );
}

export function ConnectChannelsPanel({
  mode = "manage",
}: ConnectChannelsPanelProps) {
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementsStatus = useEntitlementStore((state) => state.status);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const workspaceId = useSocialAccountStore((state) => state.workspaceId);
  const status = useSocialAccountStore((state) => state.status);
  const error = useSocialAccountStore((state) => state.error);
  const load = useSocialAccountStore((state) => state.load);
  const sync = useSocialAccountStore((state) => state.sync);
  const disconnect = useSocialAccountStore((state) => state.disconnect);
  const openComposer = useUiStore((state) => state.openComposer);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectingPlatform, setConnectingPlatform] =
    useState<SocialChannel | null>(null);
  const [disconnectTarget, setDisconnectTarget] =
    useState<ChannelDisconnectTarget | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const subscriptionBlocked = Boolean(
    entitlements &&
    entitlements.tier !== "free_trial" &&
    INACTIVE_SUBSCRIPTION_STATES.includes(entitlements.subscriptionStatus),
  );
  const billingBlocked = entitlements?.postproxyBillingActive === false;
  const ready =
    status === "ready" &&
    entitlementsStatus === "ready" &&
    Boolean(entitlements && workspaceId);
  const remainingSlots = entitlements?.remainingSocialAccountSlots ?? 0;
  const activeAccounts = accounts.filter(
    (account) => account.status !== "disconnected",
  );
  const actionsBlocked =
    !ready || billingBlocked || subscriptionBlocked || remainingSlots <= 0;

  const refresh = useCallback(async () => {
    await sync();
    await useEntitlementStore.getState().load(true);
  }, [sync]);

  useEffect(() => {
    if (mode !== "manage") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [mode, refresh]);

  const beginConnection = async (platform: SocialChannel) => {
    if (!workspaceId || !entitlements || !ready) return;
    setConnectingPlatform(platform);
    setConnectOpen(false);
    try {
      const result = await startSocialAccountConnection(
        workspaceId,
        platform,
        window.location.origin,
      );
      window.location.assign(result.url);
    } catch (connectionError) {
      setConnectingPlatform(null);
      setConnectOpen(mode === "manage");
      setConnectionError(userMessage(connectionError));
    }
  };

  const handleDisconnect = async () => {
    if (!disconnectTarget) return;
    const target = disconnectTarget;
    setDisconnectTarget(null);
    try {
      await disconnect(target.id);
      await useEntitlementStore.getState().load(true);
    } catch (disconnectError) {
      setConnectionError(
        getErrorMessage(
          disconnectError,
          "The channel could not be disconnected.",
        ),
      );
    }
  };

  const connectedDescription = entitlements
    ? `${entitlements.connectedAccountsCount} of ${entitlements.maxSocialAccounts} channels connected`
    : "Your connected social profiles.";

  return (
    <div className={cn("space-y-5", mode === "manage" ? "p-4 sm:p-6" : "p-1")}>
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-3",
          mode === "picker" && "block",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 items-start gap-3",
            mode === "picker" && "block",
          )}
        >
          <div className="min-w-0 text-center pt-3">
            <p className="text-sm font-semibold">
              {mode === "picker"
                ? "Connect a New Channel"
                : "Your connected channels"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground text-center">
              {mode === "picker"
                ? "Authorize and connect a social profile"
                : connectedDescription}
            </p>
          </div>
        </div>
        {mode === "manage" ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Refresh channel status"
              title="Refresh status"
              onClick={() => void refresh()}
              disabled={status === "loading"}
            >
              {status === "loading" ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
            </Button>
            <Button
              type="button"
              onClick={() => openComposer("connect_channel")}
              disabled={
                !ready ||
                billingBlocked ||
                subscriptionBlocked ||
                remainingSlots <= 0
              }
            >
              <Plus className="size-4" />
              Connect channel
            </Button>
          </div>
        ) : null}
      </div>

      {entitlementsStatus === "error" ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm">
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 text-destructive" />
            Plan details could not be loaded.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void useEntitlementStore.getState().load(true)}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {billingBlocked || subscriptionBlocked ? (
        <div
          role="status"
          className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-sm"
        >
          <p className="font-medium">Channel connections are paused</p>
          <p className="mt-1 text-muted-foreground">
            {billingBlocked
              ? "The publishing service is temporarily unavailable. Refresh later to try again."
              : "Your subscription needs attention before you can connect another channel."}
          </p>
        </div>
      ) : null}

      {connectionError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm"
        >
          <p className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            {connectionError}
          </p>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Dismiss connection message"
            onClick={() => setConnectionError(null)}
          >
            ×
          </Button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 text-destructive" />
            {error}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void load(true)}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {mode === "picker" ? (
        <div className={cn("w-[80%] mx-auto")}>
          {remainingSlots <= 0 && entitlements ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-sm mb-6">
              <p className="text-muted-foreground">
                You’ve reached this plan’s {entitlements.maxSocialAccounts}
                -channel limit.
              </p>
              <Link
                href="/dashboard/home#credit-options"
                className="font-medium underline-offset-2 hover:underline"
              >
                View plans
              </Link>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 pb-6">
            {CHANNELS.map((channel) => {
              const Icon = channel.icon;
              return (
                <Button
                  key={channel.id}
                  type="button"
                  variant="outline"
                  disabled={actionsBlocked || Boolean(connectingPlatform)}
                  onClick={() => void beginConnection(channel.id)}
                  className="h-40 flex-col gap-2.5 whitespace-normal rounded-xl px-3 py-4 text-center"
                >
                  <span
                    className={cn(
                      "grid size-9 place-items-center rounded-lg",
                      channel.iconBackground,
                      channel.iconForeground,
                    )}
                  >
                    {connectingPlatform === channel.id ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Icon className="size-4" />
                    )}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">
                      {channel.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                      {channel.accountKinds.join(", ")}
                    </span>
                  </span>
                </Button>
              );
            })}
          </div>
        </div>
      ) : status === "loading" && accounts.length === 0 ? (
        <ul
          aria-busy="true"
          aria-label="Loading channels"
          className="divide-y divide-border/70 rounded-xl border border-border bg-card px-4"
        >
          {[0, 1, 2].map((row) => (
            <li key={row} className="h-16 animate-pulse bg-muted/40" />
          ))}
        </ul>
      ) : activeAccounts.length > 0 ? (
        <ul className="divide-y divide-border/70 rounded-xl border border-border bg-card px-4">
          {activeAccounts.map((account) => (
            <ChannelAccountRow
              key={account.id}
              account={account}
              busy={status === "loading"}
              onRefresh={() => void refresh()}
              onDisconnect={() =>
                setDisconnectTarget({
                  id: account.id,
                  name: account.account_name,
                })
              }
            />
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-5 py-10 text-center">
          <span className="mx-auto grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
            <Share2 className="size-5" />
          </span>
          <h2 className="mt-3 font-heading text-base font-semibold">
            No channels connected yet
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Connect a social profile to start preparing and scheduling posts
            with Hepfol.
          </p>
          {/* <Button
            type="button"
            className="mt-4"
            onClick={() => setConnectOpen(true)}
            disabled={
              !ready ||
              billingBlocked ||
              subscriptionBlocked ||
              remainingSlots <= 0
            }
          >
            <Plus className="size-4" />
            Connect your first channel
          </Button> */}
        </div>
      )}

      {mode === "manage" ? (
        <p className="text-xs text-muted-foreground">
          {entitlements?.displayName ?? "Plan loading"}
        </p>
      ) : null}

      <ChannelConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        onConnect={(platform) => void beginConnection(platform)}
        loadingPlatform={connectingPlatform}
        disabled={
          !ready ||
          billingBlocked ||
          subscriptionBlocked ||
          Boolean(connectingPlatform)
        }
        remainingSlots={remainingSlots}
        accountLimit={entitlements?.maxSocialAccounts ?? 0}
        planName={entitlements?.displayName ?? "Your plan"}
      />

      <AlertDialog
        open={Boolean(disconnectTarget)}
        onOpenChange={(open: boolean) => {
          if (!open) setDisconnectTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect this channel?</AlertDialogTitle>
            <AlertDialogDescription>
              {disconnectTarget?.name} will be removed from your connected
              channels. You can connect it again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep channel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleDisconnect()}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
