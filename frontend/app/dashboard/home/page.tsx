"use client";

import { ChannelAvatar } from "@/components/dashboard/channels/ChannelAvatar";
import type { OAuthCallbackFeedback } from "@/components/dashboard/channels/types";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SOCIAL_CHANNELS } from "@/lib/api/types";
import { connectedAccountAvatar } from "@/lib/channels";
import type { WorkFlowType } from "@/lib/dashboard_types";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { useUiStore } from "@/stores/ui-store";
import { headingSix } from "@/utils/general_styles";
import {
  ArrowRight,
  Check,
  CircleAlert,
  Coins,
  Globe,
  PenTool,
  Plus,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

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
  const router = useRouter();
  const openComposer = useUiStore((state) => state.openComposer);
  const socialAccounts = useSocialAccountStore((state) => state.accounts);
  const loadSocialAccounts = useSocialAccountStore((state) => state.load);
  const socialStatus = useSocialAccountStore((state) => state.status);
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const entitlementsStatus = useEntitlementStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const [connectionSucceeded, setConnectionSucceeded] = useState(false);
  const [connectionError, setConnectionError] =
    useState<OAuthCallbackFeedback | null>(null);
  const [connectionPlatform, setConnectionPlatform] =
    useState<OAuthCallbackFeedback["platform"]>(null);

  useEffect(() => {
    void loadSocialAccounts();
  }, [loadSocialAccounts]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("postproxy_status");
    const message = url.searchParams.get("postproxy_message");
    const code = url.searchParams.get("postproxy_error_code");
    const requestedPlatform = url.searchParams.get("platform");
    const platform =
      SOCIAL_CHANNELS.find((item) => item === requestedPlatform) ?? null;
    if (!status) return;

    if (status === "connected") {
      queueMicrotask(() => setConnectionPlatform(platform));
      queueMicrotask(() => setConnectionSucceeded(true));
    } else {
      queueMicrotask(() =>
        setConnectionError({
          status: "error",
          code,
          message:
            message ??
            "The social profile could not be connected. Please try again.",
          platform,
        }),
      );
    }
    const accountStore = useSocialAccountStore.getState();
    void accountStore.load(true);
    void useEntitlementStore.getState().load(true);
    url.searchParams.delete("postproxy_status");
    url.searchParams.delete("postproxy_message");
    url.searchParams.delete("platform");
    url.searchParams.delete("workspace_id");
    url.searchParams.delete("postproxy_error_code");
    window.history.replaceState({}, "", url);
  }, []);

  const connectedAccount = connectionPlatform
    ? socialAccounts.find(
        (account) =>
          account.platform === connectionPlatform &&
          account.status === "active",
      )
    : undefined;

  const activeAccounts = socialAccounts.filter(
    (account) => account.status === "active",
  );

  return (
    <section className="mx-auto max-w-7xl space-y-7 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-purple-400">
          Your publishing desk
        </p>
        <h1 className="mt-2 font-heading text-3xl tracking-wider sm:text-4xl">
          Welcome
          {user?.fullName ? `, ${user.fullName.split(" ")[0]}` : " back"}
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
          Turn one piece of content into platform-ready posts and keep every
          channel in sync.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Credits available</span>
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <Coins className="size-4" />
            </span>
          </div>
          <p className="mt-3 font-heading text-3xl font-semibold tabular-nums">
            {entitlementsStatus === "ready" && entitlements
              ? entitlements.totalAvailableCredits
              : "—"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {entitlements?.displayName ?? "Plan balance"}
          </p>
        </article>
        <article className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Connected channels</span>
            <span className="grid size-9 place-items-center rounded-xl bg-sky-500/10 text-sky-500">
              <Globe className="size-4" />
            </span>
          </div>
          <p className="mt-3 font-heading text-3xl font-semibold tabular-nums">
            {socialStatus === "ready" ? activeAccounts.length : "—"}
            <span className="ml-1.5 text-base font-normal text-muted-foreground">
              / {entitlements?.maxSocialAccounts ?? "—"}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Active profiles ready to publish
          </p>
        </article>
        <article className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Publishing</span>
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600">
              <Check className="size-4" />
            </span>
          </div>
          <p className="mt-3 font-heading text-2xl font-semibold">
            {entitlements?.features.canSchedulePublish
              ? "Ready to schedule"
              : "Create and save"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {entitlements?.features.canSchedulePublish
              ? "Your plan includes scheduling"
              : "Upgrade to unlock scheduled publishing"}
          </p>
        </article>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.9fr]">
        <section className="rounded-2xl border border-border/80 bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-semibold">
                Start creating
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pick a workflow and Hepfol will take it from there.
              </p>
            </div>
            <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
              {entitlements?.features.canGeneratePosts
                ? "AI tools ready"
                : "Plan features"}
            </span>
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {WORKFLOWS.map((workflow) => {
              const Icon = workflow.icon;
              return (
                <button
                  key={workflow.id}
                  type="button"
                  onClick={() => openComposer(workflow.id)}
                  className="group flex min-h-40 flex-col items-start rounded-xl border border-border/80 bg-background/50 p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/4"
                >
                  <span
                    className={cn(
                      "grid size-10 place-items-center rounded-xl",
                      workflow.iconClass,
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="mt-4 flex w-full items-center justify-between gap-2 font-semibold group-hover:text-primary">
                    {workflow.title}
                    <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </span>
                  <span className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {workflow.description}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-heading text-xl font-semibold">
                Your channels
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Profiles connected to Hepfol
              </p>
            </div>
            <Link
              href="/dashboard/channels"
              className="inline-flex items-center gap-1 text-sm font-medium text-purple-400"
            >
              Manage <ArrowRight className="size-3.5" />
            </Link>
          </div>
          {socialStatus === "loading" && socialAccounts.length === 0 ? (
            <div aria-busy="true" className="space-y-3 p-5">
              <div className="h-12 animate-pulse rounded-lg bg-muted" />
              <div className="h-12 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : activeAccounts.length ? (
            <ul className="divide-y divide-border/70">
              {activeAccounts.slice(0, 5).map((account) => (
                <li
                  key={account.id}
                  className="flex items-center gap-3 px-4 py-3.5 sm:px-5"
                >
                  <ChannelAvatar
                    platform={account.platform}
                    label={account.account_name}
                    src={connectedAccountAvatar(account)}
                    size="default"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {account.account_name}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                    <Check className="size-3.5" />
                    Connected
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-5 py-8 text-center">
              <span className="mx-auto grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <Globe className="size-5" />
              </span>
              <p className="mt-3 text-sm font-medium">
                Connect your first channel
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Your profiles will appear here when ready to publish.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => openComposer("connect_channel")}
              >
                <Plus className="size-3.5" /> Connect channel
              </Button>
            </div>
          )}
          {socialStatus === "error" && (
            <p className="flex items-center gap-2 border-t border-border/70 px-4 py-3 text-xs text-muted-foreground">
              <CircleAlert className="size-3.5 text-destructive" />
              Channels could not be refreshed.{" "}
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => void loadSocialAccounts(true)}
              >
                Retry
              </button>
            </p>
          )}
        </section>
      </div>

      <AlertDialog
        open={connectionSucceeded}
        onOpenChange={setConnectionSucceeded}
      >
        <AlertDialogContent className="gap-4 p-6">
          <AlertDialogHeader>
            {connectedAccount && connectionPlatform ? (
              <ChannelAvatar
                platform={connectionPlatform}
                label={connectedAccount.account_name}
                src={connectedAccountAvatar(connectedAccount)}
                size="lg"
              />
            ) : (
              <span className="grid size-12 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600">
                <Globe className="size-6" />
              </span>
            )}
            <AlertDialogTitle className="text-xl">
              Account connected
            </AlertDialogTitle>
            <AlertDialogDescription>
              {connectedAccount?.account_name
                ? `${connectedAccount.account_name} is ready to use in Hepfol.`
                : "Your profile is ready to use in Hepfol."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            {WORKFLOWS.filter(
              (workflow) => workflow.id !== "connect_channel",
            ).map((workflow) => (
              <button
                key={workflow.id}
                type="button"
                onClick={() => {
                  openComposer(workflow.id);
                  setConnectionSucceeded(false);
                }}
                className="grid grid-cols-[14%_82%] py-4 px-3 hover:border hover:border-primary gap-4 rounded-lg bg-background/50 text-left transition-colors hover:bg-background/4"
              >
                <div
                  className={cn(
                    "grid h-12 w-full place-items-center rounded-md overflow-hidden",
                    workflow.iconClass,
                  )}
                >
                  <workflow.icon className={cn("text-20")} />
                </div>
                <div className={cn("text-left")}>
                  <h6 className={cn(headingSix)}>{workflow.title}</h6>
                  <p className="text-sm text-muted-foreground">
                    {workflow.description}
                  </p>
                </div>
              </button>
            ))}
            {/* <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setConnectionSucceeded(false);
                router.push("/dashboard/channels");
              }}
            >
              Manage channels
            </Button> */}
          </div>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(connectionError)}
        onOpenChange={(open: boolean) => {
          if (!open) setConnectionError(null);
        }}
      >
        <AlertDialogContent className="gap-4 p-6">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {connectionError?.code === "profile_already_connected"
                ? "This profile is already connected"
                : connectionError?.code === "platform_already_connected"
                  ? "This channel is already in use"
                  : "Connection couldn’t finish"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {connectionError?.code === "profile_already_connected" ||
              connectionError?.code === "platform_already_connected"
                ? "A profile for this platform is already connected. Manage or disconnect the connected profile before trying again."
                : connectionError?.message}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Button
              type="button"
              onClick={() => {
                setConnectionError(null);
                router.push("/dashboard/channels");
              }}
            >
              Open channels
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConnectionError(null)}
            >
              Got it
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
