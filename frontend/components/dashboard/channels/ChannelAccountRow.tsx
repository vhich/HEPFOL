"use client";

import { Button } from "@/components/ui/button";
import { CHANNELS_BY_ID, connectedAccountAvatar } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { AlertCircle, Check, Unplug } from "lucide-react";
import { ChannelAvatar } from "./ChannelAvatar";
import type { ChannelAccountRowProps } from "./types";

export function ChannelAccountRow({
  account,
  busy,
  onRefresh,
  onDisconnect,
}: ChannelAccountRowProps) {
  const meta = CHANNELS_BY_ID[account.platform];
  const isActive = account.status === "active" && !account.needsReconnect;
  const healthLabel = isActive
    ? "Connected"
    : account.status === "expired" || account.needsReconnect
      ? "Reconnect needed"
      : "Syncing";

  return (
    <li className="group flex flex-col gap-3 border-t border-border/70 py-4 first:border-t-0 sm:flex-row sm:items-center">
      <ChannelAvatar
        platform={account.platform}
        label={account.account_name}
        src={connectedAccountAvatar(account)}
        size="lg"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold">
            {account.account_name}
          </p>
          <span className="rounded-full border border-border/70 bg-background/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {meta.label}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium",
              isActive
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-400",
            )}
          >
            {isActive ? (
              <Check className="size-3.5" />
            ) : (
              <AlertCircle className="size-3.5" />
            )}
            {healthLabel}
          </span>
          {account.placements.length > 0 ? (
            <span>
              {account.placements.length} destination
              {account.placements.length === 1 ? "" : "s"}
            </span>
          ) : null}
        </div>
        {!isActive ? (
          <p className="mt-1 max-w-prose text-xs text-muted-foreground">
            Refresh the channel status. If it still needs attention, disconnect
            it and connect the profile again.
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-1 self-end sm:self-center">
        {/* <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={`Refresh ${account.account_name} connection status`}
          title="Refresh status"
          onClick={onRefresh}
          disabled={busy}
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </Button> */}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onDisconnect}
          disabled={busy}
          className="gap-1.5"
        >
          <Unplug className="size-3.5" />
          Disconnect
        </Button>
      </div>
    </li>
  );
}
