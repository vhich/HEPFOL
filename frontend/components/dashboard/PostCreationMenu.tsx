"use client";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import type { VariantProps } from "class-variance-authority";
import { PenTool, Plus, Sparkles } from "lucide-react";

type PostCreationMenuProps = {
  label?: string;
  className?: string;
  compact?: boolean;
  variant?: VariantProps<typeof buttonVariants>["variant"];
  size?: VariantProps<typeof buttonVariants>["size"];
  onSelect?: () => void;
};

export function PostCreationMenu({
  label = "",
  className,
  compact = false,
  variant = "default",
  size = "lg",
  onSelect,
}: PostCreationMenuProps) {
  const openComposer = useUiStore((state) => state.openComposer);

  const selectWorkflow = (workflow: "generate_post" | "create_post") => {
    onSelect?.();
    openComposer(workflow);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant={variant}
            size={size}
            aria-label={label}
            className={cn(
              "gap-2",
              className,
              compact && "lg:size-10 lg:w-10 lg:gap-0 lg:px-0",
            )}
          >
            <Plus className="size-4" />
            {/* <span className={cn(compact && "lg:hidden")}>{label}</span>
            {!compact && (
              <ChevronDown
                className="size-4 opacity-70"
                aria-hidden
              />
            )} */}
            {label}
          </Button>
        }
      />
      <DropdownMenuContent
        side={compact ? "right" : "bottom"}
        align={compact ? "start" : "end"}
        sideOffset={8}
        className="w-72 p-2"
      >
        <DropdownMenuItem
          onClick={() => selectWorkflow("generate_post")}
          className="h-auto items-start gap-3 whitespace-normal rounded-lg p-3"
        >
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Sparkles className="size-4" aria-hidden />
          </span>
          <span className="grid gap-0.5">
            <span className="font-semibold">Generate post</span>
            <span className="text-xs font-normal leading-relaxed text-muted-foreground">
              Auto-convert your long-form media using integrated AI.
            </span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => selectWorkflow("create_post")}
          className="h-auto items-start gap-3 whitespace-normal rounded-lg p-3"
        >
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <PenTool className="size-4" aria-hidden />
          </span>
          <span className="grid gap-0.5">
            <span className="font-semibold">Create post</span>
            <span className="text-xs font-normal leading-relaxed text-muted-foreground">
              Craft a fresh platform-specific version from scratch.
            </span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
