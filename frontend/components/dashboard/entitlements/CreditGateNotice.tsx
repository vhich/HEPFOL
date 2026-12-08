"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { AlertCircle, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";

export function CreditGateNotice({ compact = false }: { compact?: boolean }) {
  const entitlements = useEntitlementStore((state) => state.entitlements);
  const status = useEntitlementStore((state) => state.status);
  const error = useEntitlementStore((state) => state.error);
  const load = useEntitlementStore((state) => state.load);

  if (status === "loading" && !entitlements) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Loading your credits…
      </div>
    );
  }

  if (status === "error" || !entitlements) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm">
        <span className="flex items-center gap-2 text-foreground">
          <AlertCircle className="size-4 text-destructive" aria-hidden />
          {error ?? "Your plan details are unavailable."}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => void load(true)}>
          <RefreshCw className="size-3.5" />
          Retry
        </Button>
        {error?.toLowerCase().includes("sign in again") && (
          <Link
            href="/auth/signin"
            className="text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            Sign in again
          </Link>
        )}
      </div>
    );
  }

  const { totalAvailableCredits, trialMessage, displayName } = entitlements;
  if (totalAvailableCredits > 0) {
    return (
      <section id="credit-options" className="space-y-2 rounded-xl border border-border bg-card px-3 py-2.5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium">
            <Sparkles className="size-4 text-primary" aria-hidden />
            {totalAvailableCredits} {totalAvailableCredits === 1 ? "credit" : "credits"} remaining
          </span>
          {!compact && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {status === "loading" && <LoaderCircle className="size-3 animate-spin" aria-hidden />}
              {status === "loading" ? "Updating balance…" : displayName + " · generation uses 1 credit"}
            </span>
          )}
        </div>
        {!compact && (
          <details className="text-xs text-muted-foreground">
            <summary className="w-fit cursor-pointer font-medium text-primary">View plan and credit prices</summary>
            <div className="mt-2 space-y-2">
              <p>{entitlements.creditsBalance} plan credits · {entitlements.addonCreditsBalance} extra credits</p>
              <ul className="space-y-1">
                {entitlements.availablePlans.map((plan) => (
                  <li key={plan.tier}>
                    {plan.displayName} · ${plan.priceUsdMonthly}/month · {plan.monthlyCredits} credits · {plan.maxSocialAccounts} channels
                  </li>
                ))}
                {entitlements.creditPacks.map((pack) => (
                  <li key={pack.id}>
                    {pack.credits} extra credits · ${pack.priceUsd}
                    {!entitlements.features.canPurchaseAddons && " (on paid plans)"}
                  </li>
                ))}
              </ul>
              {!entitlements.features.canPurchaseAddons && (
                <p>Extra credit packs are available on paid plans.</p>
              )}
              <p>Purchases aren’t available yet. These options are for information only.</p>
            </div>
          </details>
        )}
      </section>
    );
  }

  return (
    <section id="credit-options" className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-sm">
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
        <div>
          <p className="font-semibold">You’re out of credits</p>
          <p className="mt-0.5 text-muted-foreground">
            {trialMessage ?? "Generation is paused until your credits are replenished."}
          </p>
        </div>
      </div>
      <details className="rounded-lg border border-border/70 bg-background/70 px-3 py-2">
        <summary className="cursor-pointer font-medium text-primary">View plan and credit options</summary>
        <div className="mt-3 space-y-3 text-muted-foreground">
          {entitlements.availablePlans.length > 0 && (
            <div>
              <p className="font-medium text-foreground">Plans</p>
              <ul className="mt-1 space-y-1">
                {entitlements.availablePlans.map((plan) => (
                  <li key={plan.tier}>
                    {plan.displayName} · ${plan.priceUsdMonthly}/month · {plan.monthlyCredits} credits · up to {plan.maxSocialAccounts} channels
                  </li>
                ))}
              </ul>
            </div>
          )}
          {entitlements.creditPacks.length > 0 && (
            <div>
              <p className="font-medium text-foreground">
                {entitlements.features.canPurchaseAddons
                  ? "Extra credits"
                  : "Extra credits on paid plans"}
              </p>
              <ul className="mt-1 space-y-1">
                {entitlements.creditPacks.map((pack) => (
                  <li key={pack.id}>
                    {pack.credits} credits · ${pack.priceUsd} · no monthly expiry
                    {!entitlements.features.canPurchaseAddons && " (on paid plans)"}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs">Purchases aren’t available yet. These options are for information only.</p>
        </div>
      </details>
      {status === "loading" && (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Updating balance…
        </span>
      )}
    </section>
  );
}
