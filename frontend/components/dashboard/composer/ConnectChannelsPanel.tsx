"use client";

import { toast } from "@/components/ui/toast";
import { CHANNELS } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { Check } from "lucide-react";

export function ConnectChannelsPanel() {
  const connectedChannels = useWorkspaceStore(
    (state) => state.connectedChannels,
  );
  const toggleConnectedChannel = useWorkspaceStore(
    (state) => state.toggleConnectedChannel,
  );

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <p className="text-center text-sm text-muted-foreground">
        Select channels to enable them as default targets in your workspace.
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CHANNELS.map((channel) => {
          const Icon = channel.icon;
          const isConnected = connectedChannels.includes(channel.id);

          return (
            <button
              key={channel.id}
              type="button"
              onClick={() => {
                toggleConnectedChannel(channel.id);
                toast.add({
                  type: "success",
                  title: isConnected
                    ? `${channel.label} disconnected`
                    : `${channel.label} connected`,
                });
              }}
              className={cn(
                "relative flex flex-col items-center rounded-xl border p-6 text-center transition-all",
                "hover:border-primary/60 hover:shadow-sm",
                isConnected
                  ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                  : "border-border bg-card",
              )}
            >
              {isConnected && (
                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Check className="size-3" />
                  Connected
                </span>
              )}

              <div
                className={cn(
                  "mb-3 grid size-11 place-items-center rounded-lg",
                  channel.iconBackground,
                  channel.iconForeground,
                )}
              >
                <Icon className="size-5" />
              </div>

              <p className="font-medium">{channel.label}</p>
              <p className="mt-1 text-xs capitalize text-muted-foreground">
                {channel.accountKinds.join(", ")}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
