"use client";

import { CreditGateNotice } from "@/components/dashboard/entitlements/CreditGateNotice";
import { toast } from "@/components/ui/toast";
import type { WorkFlowType } from "@/lib/dashboard_types";
import { cn } from "@/lib/utils";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import { Globe, PenTool, Sparkles } from "lucide-react";
import Image from "next/image";
import { useEffect } from "react";

const WORKFLOWS: Array<{
  id: Exclude<WorkFlowType, "">;
  title: string;
  description: string;
  icon: typeof Sparkles;
  iconClass: string;
}> = [
  {
    id: "generate_post",
    title: "Generate post",
    description: "Auto-convert your long-form media using integrated AI.",
    icon: Sparkles,
    iconClass: "bg-amber-500/15 text-amber-500",
  },
  {
    id: "create_post",
    title: "Create post",
    description: "Craft a fresh platform-specific version from scratch.",
    icon: PenTool,
    iconClass: "bg-primary/15 text-primary",
  },
  {
    id: "connect_channel",
    title: "Connect New Channels",
    description: "Personalize your profile to make the most out of Hepfol.",
    icon: Globe,
    iconClass: "bg-sky-500/15 text-sky-500",
  },
];

export default function DashboardHomePage() {
  const openComposer = useUiStore((state) => state.openComposer);
  const socialAccounts = useSocialAccountStore((state) => state.accounts);
  const loadSocialAccounts = useSocialAccountStore((state) => state.load);
  const socialStatus = useSocialAccountStore((state) => state.status);
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementsStatus = useEntitlementStore((state) => state.status);

  useEffect(() => {
    void loadSocialAccounts();
  }, [loadSocialAccounts]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("postproxy_status");
    const message = url.searchParams.get("postproxy_message");
    if (!status) return;

    toast.add({
      type: status === "connected" ? "success" : "error",
      title:
        status === "connected"
          ? "Account connected"
          : "Connection didn’t finish",
      description: message ?? undefined,
    });
    void useSocialAccountStore.getState().sync();
    void useEntitlementStore.getState().load(true);
    url.searchParams.delete("postproxy_status");
    url.searchParams.delete("postproxy_message");
    url.searchParams.delete("platform");
    url.searchParams.delete("workspace_id");
    window.history.replaceState({}, "", url);
  }, []);

  return (
    <section className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-5xl flex-col items-center justify-center px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl border border-border/70 bg-card shadow-sm">
          <Image
            src="/app_logo_icon_dark.svg"
            width={38}
            height={38}
            alt="Hepfol logo"
          />
        </div>

        <p className="text-sm font-medium tracking-wide text-muted-foreground sm:text-base">
          Ready to multiply your reach?
        </p>

        <h1 className="mt-2 font-heading text-3xl font-semibold tracking-tight sm:text-5xl">
          Choose your repurposing workflow
        </h1>
      </div>

      <div className="mt-7 w-full max-w-3xl">
        <CreditGateNotice />
      </div>

      <div className="mt-5 grid w-full grid-cols-1 gap-5 sm:grid-cols-3">
        {WORKFLOWS.map((workflow) => {
          const Icon = workflow.icon;
          return (
            <button
              key={workflow.id}
              type="button"
              onClick={() => openComposer(workflow.id)}
              className={cn(
                "group flex flex-col items-start rounded-2xl border border-border bg-card p-6 text-left shadow-sm transition-all",
                "hover:-translate-y-1 hover:border-primary/60 hover:shadow-lg",
              )}
            >
              <div
                className={cn(
                  "mb-5 grid size-11 place-items-center rounded-xl transition-transform group-hover:scale-105",
                  workflow.iconClass,
                )}
              >
                <Icon className="size-5" />
              </div>

              <div className="flex w-full items-center justify-between gap-2">
                <h2 className="font-heading text-xl font-medium transition-colors group-hover:text-primary">
                  {workflow.title}
                </h2>
                {workflow.id === "connect_channel" &&
                  socialAccounts.length > 0 && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {
                        socialAccounts.filter(
                          (account) => account.status === "active",
                        ).length
                      }{" "}
                      active
                    </span>
                  )}
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {workflow.description}
              </p>
            </button>
          );
        })}
      </div>

      {socialStatus === "error" && (
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Connected accounts couldn’t be loaded yet. Open Connect channels to
          retry.
        </p>
      )}
      <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span>AI transcription</span>
        <span aria-hidden>•</span>
        <span>
          {entitlementsStatus === "ready" &&
          entitlements?.features.canUseCustomPrompts
            ? "Custom AI prompts"
            : "Tone and language controls"}
        </span>
        <span aria-hidden>•</span>
        <span>Multi-platform optimization</span>
        <span aria-hidden>•</span>
        <span>Browser-saved drafts</span>
      </div>
    </section>
  );
}
