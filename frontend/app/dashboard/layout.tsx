import { ComposerModal } from "@/components/dashboard/composer/ComposerModal";
import { EntitlementsBootstrap } from "@/components/dashboard/EntitlementsBootstrap";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Topbar } from "@/components/dashboard/Topbar";
import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Hepfol — Dashboard",
  description: "Repurpose one recording into platform-native posts.",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh w-full bg-secondary/40">
      <EntitlementsBootstrap />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <ComposerModal />
    </div>
  );
}
