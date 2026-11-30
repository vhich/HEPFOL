"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { Sparkles } from "lucide-react";

/** Compact workspace account summary pinned to the bottom of the sidebar. */
export function SidebarAccountCard({ isCollapsed }: { isCollapsed: boolean }) {
  const user = useAuthStore((state) => state.user);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-xl px-2 py-2",
        isCollapsed && "lg:justify-center lg:px-0",
      )}
    >
      <Avatar size="sm" className="shrink-0">
        <AvatarImage src={user?.avatarUrl ?? ""} alt="" />
        <AvatarFallback>{user?.initials ?? "HE"}</AvatarFallback>
      </Avatar>

      <div className={cn("min-w-0 flex-1", isCollapsed && "lg:hidden")}>
        <p className="truncate text-xs font-semibold">
          {user?.fullName ?? "Hepfol user"}
        </p>
        <p className="flex items-center gap-1 truncate text-[0.7rem] text-muted-foreground">
          <Sparkles className="size-3 text-primary" aria-hidden />
          Free plan
        </p>
      </div>
    </div>
  );
}
