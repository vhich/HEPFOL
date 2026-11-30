"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { PanelLeftClose, PanelLeftOpen, Plus, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { BrandMark } from "./BrandMark";
import { SIDEBAR_NAV_ITEMS, findNavItemByPath } from "./sidebar/sidebar-nav";
import { SidebarAccountCard } from "./sidebar/SidebarAccountCard";
import { SidebarNavLink } from "./sidebar/SidebarNavLink";

export function Sidebar() {
  const pathname = usePathname();
  const isCollapsed = useUiStore((state) => state.isSidebarCollapsed);
  const isMobileOpen = useUiStore((state) => state.isMobileSidebarOpen);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const closeMobileSidebar = useUiStore((state) => state.closeMobileSidebar);
  const openComposer = useUiStore((state) => state.openComposer);

  const activeItem = findNavItemByPath(pathname);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    closeMobileSidebar();
  }, [pathname, closeMobileSidebar]);

  const nav = (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div
        className={cn(
          "flex items-center gap-2 px-2 pt-1",
          isCollapsed && "lg:justify-center lg:px-0",
        )}
      >
        <Link
          href="/dashboard/home"
          className="flex min-w-0 items-center gap-2 rounded-lg p-1"
          aria-label="Hepfol home"
        >
          <Image
            src="/app_logo_icon_dark.svg"
            width={28}
            height={28}
            alt=""
            aria-hidden
            className="shrink-0 dark:hidden"
          />
          <Image
            src="/app_logo_icon_dark.svg"
            width={28}
            height={28}
            alt=""
            aria-hidden
            className="hidden shrink-0 dark:block"
          />
          <BrandMark
            className={cn(
              "truncate text-base font-semibold tracking-wide",
              isCollapsed && "lg:hidden",
            )}
          />
        </Link>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={closeMobileSidebar}
          aria-label="Close navigation"
          className="ml-auto lg:hidden"
        >
          <X />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={toggleSidebar}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "ml-auto hidden lg:inline-flex",
            isCollapsed && "lg:mx-auto",
          )}
        >
          {isCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>
      </div>

      <div className="px-2">
        <Button
          type="button"
          onClick={() => openComposer("generate_post")}
          className={cn(
            "mt-1 w-full gap-2 rounded-xl bg-primary/10 text-primary hover:bg-primary/20",
            isCollapsed && "lg:size-9 lg:p-0",
          )}
        >
          <Plus />
          <span className={cn(isCollapsed && "lg:hidden")}>New post</span>
        </Button>
      </div>

      <nav
        aria-label="Workspace"
        className="mt-2 flex-1 space-y-1 overflow-y-auto px-2 pb-2"
      >
        <p
          className={cn(
            "px-2 pb-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground",
            isCollapsed && "lg:hidden",
          )}
        >
          Workspace
        </p>
        {SIDEBAR_NAV_ITEMS.map((item) => (
          <SidebarNavLink
            key={item.id}
            item={item}
            isActive={activeItem?.id === item.id}
            isCollapsed={isCollapsed}
          />
        ))}
      </nav>

      <div className="border-t border-sidebar-border/70 p-2">
        <SidebarAccountCard isCollapsed={isCollapsed} />
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-300 lg:flex lg:flex-col",
          isCollapsed ? "w-[4.75rem]" : "w-[16.5rem]",
        )}
      >
        {nav}
      </aside>

      {/* Mobile drawer */}
      <div
        aria-hidden={!isMobileOpen}
        className={cn(
          "fixed inset-0 z-200 lg:hidden",
          isMobileOpen ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        <button
          type="button"
          aria-label="Close navigation overlay"
          onClick={closeMobileSidebar}
          className={cn(
            "absolute inset-0 bg-background/70 backdrop-blur-sm transition-opacity duration-200",
            isMobileOpen ? "opacity-100" : "opacity-0",
          )}
        />
        <aside
          className={cn(
            "absolute inset-y-0 left-0 flex w-[17rem] max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-2xl transition-transform duration-300",
            isMobileOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          {nav}
        </aside>
      </div>
    </>
  );
}
