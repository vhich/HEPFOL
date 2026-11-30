"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { CalendarClock, ChevronDown, Clock, Send } from "lucide-react";

export type ScheduleMode = "next-available" | "custom" | "publish-now";

interface PostActionBarProps {
  createAnother: boolean;
  onCreateAnotherChange: (checked: boolean) => void;
  onSaveDrafts: () => void;
  scheduleMode?: ScheduleMode;
  onScheduleModeChange?: (mode: ScheduleMode) => void;
  onSchedulePosts: (mode: ScheduleMode) => void;
  isSavingDrafts?: boolean;
  isScheduling?: boolean;
  disabled?: boolean;
  className?: string;
}

const SCHEDULE_LABELS: Record<ScheduleMode, string> = {
  "next-available": "Next Available",
  custom: "Custom Time",
  "publish-now": "Publish Now",
};

export function PostActionBar({
  createAnother,
  onCreateAnotherChange,
  onSaveDrafts,
  scheduleMode = "next-available",
  onScheduleModeChange,
  onSchedulePosts,
  isSavingDrafts = false,
  isScheduling = false,
  disabled = false,
  className,
}: PostActionBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-4 border-t bg-card px-4 py-3",
        className,
      )}
    >
      {/* Left: Create Another checkbox + Save Drafts */}
      <div className="flex items-center gap-4">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground select-none">
          <Checkbox
            checked={createAnother}
            onCheckedChange={(checked) =>
              onCreateAnotherChange(Boolean(checked))
            }
            disabled={disabled || isSavingDrafts || isScheduling}
            className="size-4 rounded-[4px] border-muted-foreground/50"
          />
          <span>Create Another</span>
        </label>

        <Separator orientation="vertical" className="h-5" />

        <Button
          type="button"
          variant="ghost"
          onClick={onSaveDrafts}
          disabled={disabled || isSavingDrafts || isScheduling}
          className="h-auto px-1 py-0.5 text-sm font-semibold text-foreground hover:bg-transparent hover:text-foreground/80"
        >
          {isSavingDrafts ? "Saving..." : "Save Drafts"}
        </Button>
      </div>

      {/* Right: Split action button (Schedule dropdown + Primary green action) */}
      <div className="flex items-center overflow-hidden rounded-xl border border-border/70">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="secondary"
                disabled={disabled || isScheduling}
                className="h-10 gap-2 rounded-none border-r border-border/60 bg-muted/80 px-3.5 text-sm font-semibold text-foreground hover:bg-muted"
              >
                <CalendarClock className="size-4 text-muted-foreground" />
                <span>{SCHEDULE_LABELS[scheduleMode]}</span>
                <ChevronDown className="size-4 text-muted-foreground" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-48 z-300">
            <DropdownMenuItem
              onClick={() => onScheduleModeChange?.("next-available")}
            >
              <CalendarClock className="mr-2 size-4" />
              Next Available
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onScheduleModeChange?.("custom")}>
              <Clock className="mr-2 size-4" />
              Pick Date &amp; Time...
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onScheduleModeChange?.("publish-now")}
            >
              <Send className="mr-2 size-4" />
              Publish Now
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          type="button"
          disabled={disabled || isScheduling}
          onClick={() => onSchedulePosts(scheduleMode)}
          className="h-10 rounded-none bg-primary px-5 text-sm font-semibold hover:bg-primary/90"
        >
          {isScheduling ? "Scheduling..." : "Schedule Posts"}
        </Button>
      </div>
    </div>
  );
}
