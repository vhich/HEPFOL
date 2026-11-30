"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { ChevronRight, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ModeToggle } from "../ModeToggle";
import { UserMenu } from "./UserMenu";
import { WorkspaceStatus } from "./WorkspaceStatus";
import { findNavItemByPath } from "./sidebar/sidebar-nav";

/**
 * Dashboard header: mobile navigation trigger, breadcrumb trail, live workspace
 * status, theme switch and the account menu.
 */
export function Topbar() {
  const pathname = usePathname();
  const openMobileSidebar = useUiStore((state) => state.openMobileSidebar);
  const activeItem = findNavItemByPath(pathname);

  return (
    <header className="sticky top-0 z-100 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Open navigation"
          onClick={openMobileSidebar}
          className="lg:hidden"
        >
          <Menu />
        </Button>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-sm">
            <li className="hidden sm:block">
              <Link
                href="/dashboard/home"
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                Dashboard
              </Link>
            </li>
            <li aria-hidden className="hidden sm:block">
              <ChevronRight className="size-3.5 text-muted-foreground/70" />
            </li>
            <li className="min-w-0">
              <span
                aria-current="page"
                className={cn(
                  "block truncate font-heading text-sm font-semibold tracking-wide",
                  !activeItem && "text-muted-foreground",
                )}
              >
                {activeItem?.label ?? "Workspace"}
              </span>
            </li>
          </ol>
          {activeItem ? (
            <p className="hidden truncate text-xs text-muted-foreground sm:block">
              {activeItem.description}
            </p>
          ) : null}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <WorkspaceStatus />
          <ModeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
