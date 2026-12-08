import type { LucideIcon } from "lucide-react";
import { FileText, LayoutDashboard, Share2, SquareText } from "lucide-react";

export type SidebarNavItem = {
  id: "home" | "contents" | "drafts" | "channels";
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

/** Main dashboard destinations used by the sidebar and breadcrumbs. */
export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  {
    id: "home",
    label: "Home",
    description: "Repurpose new media",
    href: "/dashboard/home",
    icon: LayoutDashboard,
  },
  {
    id: "contents",
    label: "Contents",
    description: "Generated posts",
    href: "/dashboard/contents",
    icon: SquareText,
  },
  {
    id: "drafts",
    label: "Drafts",
    description: "Scheduled posts and drafts",
    href: "/dashboard/schedules",
    icon: FileText,
  },
  {
    id: "channels",
    label: "Channels",
    description: "Connect and manage social profiles",
    href: "/dashboard/channels",
    icon: Share2,
  },
];

export function findNavItemByPath(pathname: string): SidebarNavItem | null {
  return (
    SIDEBAR_NAV_ITEMS.find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    ) ?? null
  );
}
