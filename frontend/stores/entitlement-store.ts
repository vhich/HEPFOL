"use client";

import { getErrorMessage } from "@/lib/api/client";
import { getMyEntitlements } from "@/lib/api/entitlements";
import type { UserEntitlements } from "@/lib/api/types";
import { create } from "zustand";

type EntitlementState = {
  entitlements: UserEntitlements | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  load: (force?: boolean) => Promise<void>;
  clear: () => void;
};

let currentLoad: Promise<void> | null = null;
let loadSequence = 0;

export const useEntitlementStore = create<EntitlementState>((set, get) => ({
  entitlements: null,
  status: "idle",
  error: null,

  load: async (force = false) => {
    if (currentLoad && !force) return currentLoad;
    if (get().status === "ready" && !force) return;

    set({ status: "loading", error: null });
    const sequence = ++loadSequence;
    currentLoad = getMyEntitlements()
      .then(({ entitlements }) => {
        if (sequence === loadSequence) {
          set({ entitlements, status: "ready", error: null });
        }
      })
      .catch((error: unknown) => {
        if (sequence === loadSequence) {
          set({
            status: "error",
            error: getErrorMessage(error, "We couldn't load your plan details."),
          });
        }
      })
      .finally(() => {
        if (sequence === loadSequence) currentLoad = null;
      });

    return currentLoad;
  },

  clear: () => {
    loadSequence += 1;
    currentLoad = null;
    set({ entitlements: null, status: "idle", error: null });
  },
}));
