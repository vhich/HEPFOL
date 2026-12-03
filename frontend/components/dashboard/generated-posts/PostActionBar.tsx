"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { FileText } from "lucide-react";

interface PostActionBarProps {
  createAnother: boolean;
  onCreateAnotherChange: (checked: boolean) => void;
  onSaveDrafts: () => void;
  isSavingDrafts?: boolean;
  disabled?: boolean;
  className?: string;
}

export function PostActionBar({
  createAnother,
  onCreateAnotherChange,
  onSaveDrafts,
  isSavingDrafts = false,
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
      <div className="flex items-center gap-4">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground select-none">
          <Checkbox
            checked={createAnother}
            onCheckedChange={(checked) =>
              onCreateAnotherChange(Boolean(checked))
            }
            disabled={disabled || isSavingDrafts}
            className="size-4 rounded-[4px] border-muted-foreground/50"
          />
          <span>Create Another</span>
        </label>

        <Separator orientation="vertical" className="h-5" />

        <Button
          type="button"
          variant="ghost"
          onClick={onSaveDrafts}
          disabled={disabled || isSavingDrafts}
          className="h-auto px-1 py-0.5 text-sm font-semibold text-foreground hover:bg-transparent hover:text-foreground/80"
        >
          {isSavingDrafts ? "Saving..." : "Save Drafts"}
        </Button>
      </div>

      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <FileText className="size-4 shrink-0" aria-hidden />
        <span>Drafts are saved in this browser. Scheduling and publishing aren’t available yet.</span>
      </div>
    </div>
  );
}
