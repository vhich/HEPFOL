"use client";

import { Button } from "@/components/ui/button";
import { useUiStore } from "@/stores/ui-store";
import { Menu, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ModeToggle } from "../ModeToggle";
import { BrandMark } from "./BrandMark";

export function Topbar() {
  const isMobileSidebarOpen = useUiStore((state) => state.isMobileSidebarOpen);
  const toggleMobileSidebar = useUiStore((state) => state.toggleMobileSidebar);

  return (
    <header className="flex py-4 items-center sm:px-6">
      <div className="flex min-w-0 items-center gap-3 lg:hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleMobileSidebar}
          aria-label={
            isMobileSidebarOpen ? "Close navigation" : "Open navigation"
          }
          title={isMobileSidebarOpen ? "Close navigation" : "Open navigation"}
        >
          {isMobileSidebarOpen ? <X /> : <Menu />}
        </Button>
        <Link
          href="/dashboard/home"
          className="flex min-w-0 items-center gap-2"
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
          <BrandMark className="truncate text-lg" />
        </Link>
      </div>
      <div className="ml-auto flex items-center">
        <ModeToggle />
      </div>
    </header>
  );
}
