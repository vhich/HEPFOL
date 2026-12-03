"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { Sparkles } from "lucide-react";

/** Compact workspace account summary pinned to the bottom of the sidebar. */
export function SidebarAccountCard({ isCollapsed }: { isCollapsed: boolean }) {
  const user = useAuthStore((state) => state.user);
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementStatus = useEntitlementStore((state) => state.status);
  const loadEntitlements = useEntitlementStore((state) => state.load);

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
          {entitlements?.displayName ?? "Plan details loading"}
        </p>
        <p className="truncate text-[0.68rem] text-muted-foreground">
          {entitlementStatus === "ready" && entitlements
            ? `${entitlements.totalAvailableCredits} credits remaining`
            : entitlementStatus === "error"
              ? "Plan details unavailable"
              : "Loading balance…"}
        </p>
        {entitlementStatus === "error" && (
          <button
            type="button"
            onClick={() => void loadEntitlements(true)}
            className="text-[0.68rem] font-medium text-primary underline-offset-2 hover:underline"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
