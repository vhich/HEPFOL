"use client";

import { CHANNELS, connectedAccountAvatar } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useComposerStore } from "@/stores/composer-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { Check, LoaderCircle, Share2 } from "lucide-react";
import { ChannelAvatar } from "../channels/ChannelAvatar";
import { useEffect, useMemo, useRef } from "react";

export function ChannelSelector() {
  const channels = useComposerStore((state) => state.channels);
  const setChannels = useComposerStore((state) => state.setChannels);
  const toggleChannel = useComposerStore((state) => state.toggleChannel);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const accountStatus = useSocialAccountStore((state) => state.status);
  const connectedPlatforms = useMemo(
    () => new Set(accounts.filter((account) => account.status === "active").map((account) => account.platform)),
    [accounts],
  );
  const availableChannels = useMemo(
    () => CHANNELS.filter((channel) => connectedPlatforms.has(channel.id)),
    [connectedPlatforms],
  );
  const didInitializeChannels = useRef(false);

  useEffect(() => {
    if (accountStatus !== "ready") return;
    const current = useComposerStore.getState().channels;
    const selected = current.filter((channel) => connectedPlatforms.has(channel));
    const next = didInitializeChannels.current
      ? selected
      : selected.length > 0
        ? selected
        : availableChannels.map((channel) => channel.id);
    didInitializeChannels.current = true;
    if (next.length !== current.length || next.some((channel, index) => channel !== current[index])) {
      setChannels(next);
    }
  }, [accountStatus, accounts, connectedPlatforms, availableChannels, setChannels]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-foreground">Target channels</p>
        <span className="text-xs text-muted-foreground">
          {channels.filter((channel) => connectedPlatforms.has(channel)).length} selected
        </span>
      </div>

      {accountStatus === "loading" || accountStatus === "idle" ? (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-4 text-xs text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Loading connected profiles…
        </div>
      ) : availableChannels.length === 0 ? (
        <div className="flex items-start gap-2 rounded-xl border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground">
          <Share2 className="mt-0.5 size-4 shrink-0 text-primary" />
          Connect a social profile before choosing a target channel.
        </div>
      ) : (
      <div className="grid grid-cols-2 gap-2">
        {availableChannels.map((channel) => {
          const Icon = channel.icon;
          const selected = channels.includes(channel.id);
          const profiles = accounts.filter(
            (account) => account.platform === channel.id && account.status === "active",
          );

          return (
            <button
              key={channel.id}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleChannel(channel.id)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors",
                selected
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {profiles.length > 0 ? (
                <span className="flex shrink-0 -space-x-2">
                  {profiles.slice(0, 2).map((profile) => (
                    <ChannelAvatar
                      key={profile.id}
                      platform={profile.platform}
                      label={profile.account_name}
                      src={connectedAccountAvatar(profile)}
                      size="sm"
                    />
                  ))}
                </span>
              ) : (
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-md",
                    channel.iconBackground,
                    channel.iconForeground,
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate font-medium">
                {channel.label}
                {profiles.length > 0 ? (
                  <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                    {profiles.length} profile{profiles.length === 1 ? "" : "s"}
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-full border",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/40",
                )}
              >
                {selected && <Check className="size-2.5" />}
              </span>
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
}
