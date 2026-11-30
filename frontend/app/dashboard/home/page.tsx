"use client";

import type { WorkFlowType } from "@/lib/dashboard_types";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { Globe, PenTool, Sparkles } from "lucide-react";
import Image from "next/image";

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
  const connectedCount = useWorkspaceStore(
    (state) => state.connectedChannels.length,
  );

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

      <div className="mt-10 grid w-full grid-cols-1 gap-5 sm:grid-cols-3">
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
                {workflow.id === "connect_channel" && connectedCount > 0 && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {connectedCount} active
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

      <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span>AI transcription</span>
        <span aria-hidden>•</span>
        <span>Custom AI prompts</span>
        <span aria-hidden>•</span>
        <span>Multi-platform optimization</span>
        <span aria-hidden>•</span>
        <span>Platform-native previews</span>
      </div>
    </section>
  );
}
