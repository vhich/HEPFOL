"use client";

import { Button } from "@/components/ui/button";
import {
  CHANNELS,
  CHANNELS_BY_ID,
  connectedAccountAvatar,
} from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import { PanelLeftOpen, Plus, Settings2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { BrandMark } from "./BrandMark";
import { ChannelAvatar } from "./channels/ChannelAvatar";
import { PostCreationMenu } from "./PostCreationMenu";
import { SIDEBAR_NAV_ITEMS, findNavItemByPath } from "./sidebar/sidebar-nav";
import { SidebarAccountCard } from "./sidebar/SidebarAccountCard";
import { SidebarNavLink } from "./sidebar/SidebarNavLink";

function SidebarPanel({
  isCollapsed,
  isMobile = false,
  onNavigate,
}: {
  isCollapsed: boolean;
  isMobile?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const openComposer = useUiStore((state) => state.openComposer);
  const accounts = useSocialAccountStore((state) => state.accounts);
  const activeAccounts = accounts.filter(
    (account) => account.status === "active",
  );
  const connectedPlatforms = new Set(
    activeAccounts.map((account) => account.platform),
  );
  const channelsToConnect = CHANNELS.filter(
    (channel) => !connectedPlatforms.has(channel.id),
  );
  const activeItem = findNavItemByPath(pathname);
  const panelId = isMobile ? "mobile-sidebar" : "desktop-sidebar";

  const connectChannel = () => {
    onNavigate?.();
    openComposer("connect_channel");
  };

  return (
    <div className="flex h-full min-h-0 flex-col pt-4">
      <header
        className={cn(
          "flex min-w-0 items-center gap-2 flex-wrap px-3",
          isCollapsed ? "justify-center" : "justify-between",
        )}
      >
        <Link
          href="/dashboard/home"
          onClick={onNavigate}
          className={cn(
            "flex min-w-0 items-center gap-2 rounded-lg p-1",
            isCollapsed ? "justify-center" : "flex-1",
          )}
          aria-label="Hepfol home"
        >
          <Image
            src="/app_logo_icon_dark.svg"
            width={32}
            height={32}
            alt=""
            aria-hidden
            className="size-8 shrink-0"
          />
          {!isCollapsed && <BrandMark className="truncate text-lg" />}
        </Link>
        {isMobile && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onNavigate}
            aria-label="Close navigation"
            title="Close navigation"
          >
            <X />
          </Button>
        )}

        <div className={cn(isCollapsed && "flex justify-center")}>
          <PostCreationMenu
            compact={isCollapsed}
            className={cn(
              "h-10 w-full rounded-md bg-primary text-primary-foreground shadow-sm shadow-primary/15 hover:bg-primary/90",
              isCollapsed && "lg:h-10",
            )}
            onSelect={onNavigate}
          />
        </div>
      </header>

      <div className="mt-4 min-h-0 flex-1 px-3">
        <nav aria-label="Main navigation" className="space-y-1">
          {SIDEBAR_NAV_ITEMS.map((item) => (
            <SidebarNavLink
              key={item.id}
              item={item}
              isActive={activeItem?.id === item.id}
              isCollapsed={isCollapsed}
              onNavigate={onNavigate}
            />
          ))}
        </nav>

        <section
          className="mt-4"
          aria-labelledby={`${panelId}-channels-heading`}
        >
          <div
            className={cn(
              "flex items-center gap-1",
              isCollapsed ? "justify-center" : "justify-between",
            )}
          >
            <h2
              id={`${panelId}-channels-heading`}
              className={cn(
                "px-2 text-sm font-medium text-muted-foreground",
                isCollapsed && "lg:hidden",
              )}
            >
              Channels
            </h2>
            <div className="flex items-center">
              {!isCollapsed && (
                <Link
                  href="/dashboard/channels"
                  onClick={onNavigate}
                  aria-label="Manage channels"
                  title="Manage channels"
                  className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                >
                  <Settings2 className="size-4" />
                </Link>
              )}

              {!isCollapsed && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={connectChannel}
                  aria-label="Connect a channel"
                  title="Connect a channel"
                  className="text-muted-foreground"
                >
                  <Plus />
                </Button>
              )}
            </div>
          </div>

          {activeAccounts.length > 0 ? (
            <ul className="mt-2 space-y-1" aria-label="Connected channels">
              {activeAccounts.slice(0, 6).map((account) => {
                const channel = CHANNELS_BY_ID[account.platform];
                return (
                  <li key={account.id}>
                    <Link
                      href="/dashboard/channels"
                      onClick={onNavigate}
                      aria-label={`${account.account_name}, ${channel.label}`}
                      title={`${account.account_name} · ${channel.label}`}
                      className={cn(
                        "flex min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                        isCollapsed && "lg:justify-center lg:px-0",
                      )}
                    >
                      <ChannelAvatar
                        platform={account.platform}
                        label={account.account_name}
                        src={connectedAccountAvatar(account)}
                        size="default"
                      />
                      {!isCollapsed && (
                        <span className="min-w-0 flex-1 truncate">
                          {account.account_name}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            !isCollapsed && (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                No channels connected yet.
              </p>
            )
          )}
        </section>

        {channelsToConnect.length > 0 && (
          <section
            className="mt-6"
            aria-labelledby={`${panelId}-connect-heading`}
          >
            {!isCollapsed && (
              <h2
                id={`${panelId}-connect-heading`}
                className="px-2 text-xs font-medium text-muted-foreground"
              >
                Connect more channels
              </h2>
            )}
            <div
              className={cn(
                "mt-2 flex items-center gap-2",
                isCollapsed ? "justify-center" : "justify-start",
              )}
            >
              {!isCollapsed &&
                channelsToConnect.slice(0, 3).map((channel) => {
                  const Icon = channel.icon;
                  return (
                    <Button
                      key={channel.id}
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      onClick={connectChannel}
                      aria-label={`Add ${channel.label} channel`}
                      title={`Add ${channel.label} channel`}
                      className="border-sidebar-border bg-transparent"
                    >
                      <Icon className="size-4" />
                    </Button>
                  );
                })}
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={connectChannel}
                aria-label="Browse channels to connect"
                title="Browse channels to connect"
                className="border-sidebar-border bg-transparent"
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </section>
        )}
      </div>

      <div
        className={cn(
          "border-t border-sidebar-border/70 py-3",
          isCollapsed && "flex flex-col items-center gap-2",
          !isCollapsed && "flex items-center justify-between px-3",
        )}
      >
        {isCollapsed && !isMobile && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={toggleSidebar}
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen />
          </Button>
        )}
        <SidebarAccountCard isCollapsed={isCollapsed} />
        {!isCollapsed && !isMobile && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden lg:inline-flex"
          >
            <PanelLeftOpen className="rotate-180" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const isCollapsed = useUiStore((state) => state.isSidebarCollapsed);
  const isMobileSidebarOpen = useUiStore((state) => state.isMobileSidebarOpen);
  const closeMobileSidebar = useUiStore((state) => state.closeMobileSidebar);

  useEffect(() => {
    closeMobileSidebar();
  }, [pathname, closeMobileSidebar]);

  return (
    <>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-300 lg:flex",
          isCollapsed ? "w-18" : "w-60",
        )}
      >
        <SidebarPanel isCollapsed={isCollapsed} />
      </aside>

      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-200 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={closeMobileSidebar}
            className="absolute inset-0 bg-background/70 backdrop-blur-sm"
          />
          <aside className="absolute inset-y-0 left-0 flex w-[18rem] max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-2xl">
            <SidebarPanel
              isCollapsed={false}
              isMobile
              onNavigate={closeMobileSidebar}
            />
          </aside>
        </div>
      )}
    </>
  );
}
