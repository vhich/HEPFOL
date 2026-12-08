"use client";

import { getErrorMessage } from "@/lib/api/client";
import {
  disconnectSocialAccount,
  getDefaultWorkspaceId,
  getConnectedSocialAccounts,
  syncConnectedSocialAccounts,
} from "@/lib/api/social-accounts";
import type { ConnectedSocialAccount } from "@/lib/api/types";
import { create } from "zustand";

let requestSequence = 0;

type SocialAccountState = {
  workspaceId: string | null;
  accounts: ConnectedSocialAccount[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  load: (force?: boolean) => Promise<void>;
  sync: () => Promise<void>;
  disconnect: (accountId: string) => Promise<void>;
  clear: () => void;
};

export const useSocialAccountStore = create<SocialAccountState>((set, get) => ({
  workspaceId: null,
  accounts: [],
  status: "idle",
  error: null,

  load: async (force = false) => {
    if (get().status === "loading" || (get().status === "ready" && !force)) return;
    set({ status: "loading", error: null });
    const sequence = ++requestSequence;
    try {
      const workspaceId = await getDefaultWorkspaceId();
      if (!workspaceId) {
        if (sequence === requestSequence) {
          set({
            workspaceId: null,
            accounts: [],
            status: "error",
            error: "Your account isn’t ready yet. Refresh and try again.",
          });
        }
        return;
      }
      const result = await getConnectedSocialAccounts(workspaceId);
      if (sequence === requestSequence) {
        set({
          workspaceId,
          accounts: result.accounts,
          status: "ready",
          error: null,
        });
      }
    } catch (error) {
      if (sequence === requestSequence) {
        set({
          status: "error",
          error: getErrorMessage(error, "We couldn't load connected accounts."),
        });
      }
    }
  },

  sync: async () => {
    const workspaceId = get().workspaceId;
    if (!workspaceId) return get().load(true);
    set({ status: "loading", error: null });
    const sequence = ++requestSequence;
    try {
      const result = await syncConnectedSocialAccounts(workspaceId);
      if (sequence === requestSequence) {
        set({ accounts: result.accounts, status: "ready", error: null });
      }
    } catch (error) {
      if (sequence === requestSequence) {
        set({
          status: "error",
          error: getErrorMessage(error, "We couldn't refresh connected accounts."),
        });
      }
    }
  },

  disconnect: async (accountId) => {
    const workspaceId = get().workspaceId;
    if (!workspaceId) return;
    set({ status: "loading", error: null });
    const sequence = ++requestSequence;
    try {
      await disconnectSocialAccount(workspaceId, accountId);
      const result = await getConnectedSocialAccounts(workspaceId);
      if (sequence === requestSequence) {
        set({ accounts: result.accounts, status: "ready", error: null });
      }
    } catch (error) {
      if (sequence === requestSequence) {
        set({
          status: "error",
          error: getErrorMessage(error, "We couldn't disconnect that account."),
        });
      }
      throw error;
    }
  },

  clear: () => {
    requestSequence += 1;
    set({
      workspaceId: null,
      accounts: [],
      status: "idle",
      error: null,
    });
  },
}));
