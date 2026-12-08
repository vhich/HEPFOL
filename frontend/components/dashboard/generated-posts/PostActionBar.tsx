"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowRight, CalendarClock, FileText, Send } from "lucide-react";
import { PostSchedulePicker } from "./PostSchedulePicker";
import type { PostActionBarProps } from "./types";

export function PostActionBar({
  scheduleAt,
  onScheduleAtChange,
  onSaveDrafts,
  onPublishNow,
  onSchedule,
  isSubmitting,
  disabled,
  canPublishImmediately,
  publishDisabledReason,
  canSchedule,
  isCustomizingNetworks,
  onCustomizeEachNetwork,
  className,
}: PostActionBarProps) {
  return (
    <footer
      className={cn(
        "flex shrink-0 flex-col gap-3 border-t bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onSaveDrafts}
          disabled={disabled || isSubmitting}
          className="gap-1.5"
        >
          <FileText className="size-4" />
          Save draft
        </Button>
        {isCustomizingNetworks ? (
          <Button
            type="button"
            onClick={onPublishNow}
            disabled={disabled || isSubmitting || !canPublishImmediately}
            className="gap-1.5"
            title={!canPublishImmediately ? publishDisabledReason ?? "Publishing is unavailable right now." : undefined}
          >
            <Send className="size-4" />
            Publish now
          </Button>
        ) : (
          <Button
            type="button"
            onClick={onCustomizeEachNetwork}
            disabled={disabled || isSubmitting}
            className="gap-1.5"
          >
            Customize for each network
            <ArrowRight className="size-4" />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <PostSchedulePicker
          value={scheduleAt}
          onChange={onScheduleAtChange}
          disabled={disabled || isSubmitting}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={onSchedule}
          disabled={disabled || isSubmitting || !scheduleAt || !canSchedule}
          title={!canSchedule ? "Scheduling is not available on your current plan." : undefined}
          className="gap-1.5"
        >
          <CalendarClock className="size-4" />
          Schedule
        </Button>
        {isSubmitting && (
          <span role="status" className="text-xs text-muted-foreground">
            Saving…
          </span>
        )}
      </div>
    </footer>
  );
}
