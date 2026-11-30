"use client";

import { API_BASE_URL } from "@/lib/api/config";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

type ApiHealth = "checking" | "online" | "offline";

const HEALTH_CHECK_INTERVAL_MS = 60_000;

const COPY: Record<ApiHealth, string> = {
  checking: "Checking API",
  online: "All systems normal",
  offline: "API unreachable",
};

/**
 * Live backend indicator. Pings the Fastify `/health` endpoint (no auth) so the
 * header reflects a real state instead of a hardcoded "active" badge.
 */
export function WorkspaceStatus() {
  const [health, setHealth] = useState<ApiHealth>("checking");

  useEffect(() => {
    let isSubscribed = true;
    const controller = new AbortController();

    const check = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/health`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (isSubscribed) setHealth(response.ok ? "online" : "offline");
      } catch {
        if (isSubscribed) setHealth("offline");
      }
    };

    void check();
    const timer = setInterval(check, HEALTH_CHECK_INTERVAL_MS);

    return () => {
      isSubscribed = false;
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  return (
    <span
      title={COPY[health]}
      className={cn(
        "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.7rem] font-medium md:inline-flex",
        health === "online" &&
          "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
        health === "offline" &&
          "border-destructive/25 bg-destructive/10 text-destructive",
        health === "checking" &&
          "border-border/70 bg-muted/60 text-muted-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          health === "online" && "bg-emerald-500",
          health === "offline" && "bg-destructive",
          health === "checking" && "animate-pulse bg-muted-foreground",
        )}
      />
      <span className="max-w-40 truncate">{COPY[health]}</span>
    </span>
  );
}
