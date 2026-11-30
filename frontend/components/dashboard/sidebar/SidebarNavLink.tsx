"use client";

import { cn } from "@/lib/utils";
import Link from "next/link";
import type { SidebarNavItem } from "./sidebar-nav";

type SidebarNavLinkProps = {
  item: SidebarNavItem;
  isActive: boolean;
  isCollapsed: boolean;
};

export function SidebarNavLink({
  item,
  isActive,
  isCollapsed,
}: SidebarNavLinkProps) {
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      title={isCollapsed ? item.label : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors",
        "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        isActive && "bg-sidebar-accent text-sidebar-accent-foreground",
        isCollapsed && "lg:justify-center lg:px-0",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1/2 hidden h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary lg:block",
          isActive ? "opacity-100" : "opacity-0",
        )}
      />
      <Icon
        className={cn(
          "size-4 shrink-0 transition-colors",
          isActive
            ? "text-primary"
            : "text-muted-foreground group-hover:text-foreground",
        )}
      />
      <span className={cn("truncate", isCollapsed && "lg:hidden")}>
        {item.label}
      </span>
    </Link>
  );
}
