"use client";

import { CHANNELS } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useComposerStore } from "@/stores/composer-store";
import { Check } from "lucide-react";

export function ChannelSelector() {
  const channels = useComposerStore((state) => state.channels);
  const toggleChannel = useComposerStore((state) => state.toggleChannel);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-foreground">Target channels</p>
        <span className="text-xs text-muted-foreground">
          {channels.length} selected
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((channel) => {
          const Icon = channel.icon;
          const selected = channels.includes(channel.id);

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
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-md",
                  channel.iconBackground,
                  channel.iconForeground,
                )}
              >
                <Icon className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">
                {channel.label}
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
    </div>
  );
}
