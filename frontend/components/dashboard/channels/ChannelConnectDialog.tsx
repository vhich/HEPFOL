"use client";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CHANNELS } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import type { ChannelConnectDialogProps } from "./types";

export function ChannelConnectDialog({
  open,
  onOpenChange,
  onConnect,
  loadingPlatform,
  disabled,
  remainingSlots,
  accountLimit,
  planName,
}: ChannelConnectDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-xl gap-5 p-5 sm:p-6">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg">Connect a channel</AlertDialogTitle>
          <AlertDialogDescription>
            Choose a platform to connect. Hepfol syncs your profile automatically.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {remainingSlots <= 0 ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            <p className="font-medium">You’ve reached your {accountLimit}-account plan limit.</p>
            <p className="mt-1 text-muted-foreground">{planName} has no remaining social profile slots.</p>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            const loading = loadingPlatform === channel.id;
            return (
              <Button
                key={channel.id}
                type="button"
                variant="outline"
                disabled={disabled || remainingSlots <= 0}
                onClick={() => onConnect(channel.id)}
                className="h-auto min-h-24 flex-col gap-2.5 whitespace-normal rounded-xl px-3 py-4 text-center"
              >
                <span className={cn("grid size-9 place-items-center rounded-lg", channel.iconBackground, channel.iconForeground)}>
                  {loading ? <LoaderCircle className="size-4 animate-spin" /> : <Icon className="size-4" />}
                </span>
                <span>
                  <span className="block text-sm font-semibold">{channel.label}</span>
                  <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                    {channel.accountKinds.join(", ")}
                  </span>
                </span>
              </Button>
            );
          })}
        </div>

        <AlertDialogFooter className="-mx-5 -mb-5 sm:-mx-6 sm:-mb-6">
          <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            <ArrowUpRight className="size-3.5" />
            You’ll finish sign-in on the platform.
          </span>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
