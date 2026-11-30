import type { LucideIcon } from "lucide-react";
import { CalendarClock, LayoutDashboard, SquareText } from "lucide-react";

export type SidebarNavItem = {
  id: "home" | "contents" | "schedules";
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

/** The three workspace sections rendered by the sidebar and topbar breadcrumbs. */
export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  {
    id: "home",
    label: "Create",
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
    id: "schedules",
    label: "Schedules",
    description: "Planned publishing",
    href: "/dashboard/schedules",
    icon: CalendarClock,
  },
];

export function findNavItemByPath(pathname: string): SidebarNavItem | null {
  return (
    SIDEBAR_NAV_ITEMS.find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    ) ?? null
  );
}
