"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { CHANNELS } from "@/lib/channels";
import { startSocialAccountConnection } from "@/lib/api/social-accounts";
import { cn } from "@/lib/utils";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { AlertCircle, Check, LoaderCircle, RefreshCw, Unplug } from "lucide-react";
import { useEffect, useState } from "react";

const INACTIVE_SUBSCRIPTION_STATES = ["past_due", "canceled", "expired"];

export function ConnectChannelsPanel() {
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementsStatus = useEntitlementStore((state) => state.status);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const workspace = useSocialAccountStore((state) => state.workspace);
  const status = useSocialAccountStore((state) => state.status);
  const error = useSocialAccountStore((state) => state.error);
  const load = useSocialAccountStore((state) => state.load);
  const sync = useSocialAccountStore((state) => state.sync);
  const disconnect = useSocialAccountStore((state) => state.disconnect);
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const subscriptionBlocked = Boolean(
    entitlements &&
      entitlements.tier !== "free_trial" &&
      INACTIVE_SUBSCRIPTION_STATES.includes(entitlements.subscriptionStatus),
  );
  const billingBlocked = entitlements?.postproxyBillingActive === false;
  const ready = status === "ready" && entitlementsStatus === "ready" && Boolean(entitlements);
  const availableSlots = entitlements?.remainingSocialAccountSlots ?? 0;

  const handleRefresh = async () => {
    await sync();
    await useEntitlementStore.getState().load(true);
  };

  const handleConnect = async (platform: (typeof CHANNELS)[number]["id"]) => {
    if (!workspace || !entitlements || !ready) return;
    setConnectingPlatform(platform);
    try {
      const result = await startSocialAccountConnection(
        workspace.id,
        platform,
        window.location.origin,
      );
      window.location.assign(result.url);
    } catch (connectionError) {
      toast.add({
        type: "error",
        title: "Couldn’t connect that account",
        description:
          connectionError instanceof Error
            ? connectionError.message
            : "Please try again in a moment.",
      });
      setConnectingPlatform(null);
    }
  };

  const handleDisconnect = async (accountId: string, label: string) => {
    setDisconnectingId(accountId);
    try {
      await disconnect(accountId);
      await useEntitlementStore.getState().load(true);
      toast.add({ type: "success", title: label + " disconnected" });
    } catch {
      // The store keeps a retryable error visible in this panel.
    } finally {
      setDisconnectingId(null);
    }
  };

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Connect your social accounts</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Accounts belong to your personal workspace. Your {entitlements?.displayName ?? "plan"} allows up to{" "}
            {entitlements?.maxSocialAccounts ?? "—"} accounts across your workspaces.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void handleRefresh()}
          disabled={status === "loading"}
        >
          {status === "loading" ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Refresh
        </Button>
      </div>

      {entitlementsStatus === "error" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <span className="flex items-center gap-2"><AlertCircle className="size-4 text-destructive" />Plan details couldn’t be loaded.</span>
          <Button size="sm" variant="outline" onClick={() => void useEntitlementStore.getState().load(true)}>Retry</Button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <span className="flex items-center gap-2"><AlertCircle className="size-4 text-destructive" />{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load(true)}>Retry</Button>
        </div>
      )}

      {billingBlocked && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-foreground">
          Social connections are temporarily paused while the publishing service is unavailable. Try again later.
        </p>
      )}
      {subscriptionBlocked && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-foreground">
          Your subscription needs attention before you can connect more accounts.
        </p>
      )}
      {entitlements && availableSlots === 0 && (
        <div role="status" className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          <p>
            You’ve reached the {entitlements.maxSocialAccounts}-account limit for this plan.
          </p>
          <details className="mt-2">
            <summary className="w-fit cursor-pointer font-medium text-primary">View plan options</summary>
            <ul className="mt-2 space-y-1">
              {entitlements.availablePlans.map((plan) => (
                <li key={plan.tier}>
                  {plan.displayName} · ${plan.priceUsdMonthly}/month · up to {plan.maxSocialAccounts} accounts
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs">Purchases aren’t available yet. These options are for information only.</p>
          </details>
        </div>
      )}

      {status === "loading" && accounts.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Loading connected accounts…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            const account = accounts.find((item) => item.platform === channel.id && item.status !== "disconnected");
            const active = account?.status === "active";
            const existingSlot = Boolean(account);
            const atLimit = !existingSlot && availableSlots === 0;
            const isDisabled =
              !ready ||
              Boolean(connectingPlatform) ||
              billingBlocked ||
              subscriptionBlocked ||
              atLimit;

            return (
              <article
                key={channel.id}
                className={cn(
                  "flex min-h-40 flex-col items-center rounded-xl border p-4 text-center transition-colors",
                  active ? "border-primary/50 bg-primary/5" : "border-border bg-card",
                )}
              >
                <div className={cn("mb-2 grid size-10 place-items-center rounded-lg", channel.iconBackground, channel.iconForeground)}>
                  <Icon className="size-5" />
                </div>
                <p className="font-medium">{channel.label}</p>
                {account ? (
                  <>
                    <p className="mt-0.5 max-w-full truncate text-xs text-muted-foreground">{account.account_name}</p>
                    <span className={cn(
                      "mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
                      active ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                    )}>
                      {active ? <Check className="size-3" /> : null}
                      {account.status === "active" ? "Connected" : account.needsReconnect ? "Reconnect needed" : account.status}
                    </span>
                    {active ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="mt-auto pt-3 text-xs text-muted-foreground"
                        onClick={() => void handleDisconnect(account.id, channel.label)}
                        disabled={disconnectingId === account.id}
                      >
                        {disconnectingId === account.id ? <LoaderCircle className="size-3.5 animate-spin" /> : <Unplug className="size-3.5" />}
                        Disconnect
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-auto pt-3"
                        onClick={() => void handleConnect(channel.id)}
                        disabled={isDisabled}
                      >
                        {connectingPlatform === channel.id ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                        Reconnect
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <p className="mt-0.5 text-xs text-muted-foreground">{channel.accountKinds.join(", ")}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-auto"
                      onClick={() => void handleConnect(channel.id)}
                      disabled={isDisabled}
                    >
                      {connectingPlatform === channel.id ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                      Connect
                    </Button>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
