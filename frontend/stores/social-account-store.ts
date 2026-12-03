"use client";

import { getErrorMessage } from "@/lib/api/client";
import {
  disconnectSocialAccount,
  getConnectedSocialAccounts,
  getWorkspaces,
  syncConnectedSocialAccounts,
} from "@/lib/api/social-accounts";
import type { ConnectedSocialAccount, WorkspaceRecord } from "@/lib/api/types";
import { create } from "zustand";

let requestSequence = 0;

type SocialAccountState = {
  workspace: WorkspaceRecord | null;
  accounts: ConnectedSocialAccount[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  load: (force?: boolean) => Promise<void>;
  sync: () => Promise<void>;
  disconnect: (accountId: string) => Promise<void>;
  clear: () => void;
};

export const useSocialAccountStore = create<SocialAccountState>((set, get) => ({
  workspace: null,
  accounts: [],
  status: "idle",
  error: null,

  load: async (force = false) => {
    if (get().status === "loading" || (get().status === "ready" && !force)) return;
    set({ status: "loading", error: null });
    const sequence = ++requestSequence;
    try {
      const { workspaces } = await getWorkspaces();
      const workspace = workspaces[0] ?? null;
      if (!workspace) {
        if (sequence === requestSequence) {
          set({ workspace: null, accounts: [], status: "ready", error: null });
        }
        return;
      }
      const result = await getConnectedSocialAccounts(workspace.id);
      if (sequence === requestSequence) {
        set({ workspace, accounts: result.accounts, status: "ready", error: null });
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
    const workspace = get().workspace;
    if (!workspace) return get().load(true);
    set({ status: "loading", error: null });
    const sequence = ++requestSequence;
    try {
      const result = await syncConnectedSocialAccounts(workspace.id);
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
    const workspace = get().workspace;
    if (!workspace) return;
    set({ status: "loading", error: null });
    const sequence = ++requestSequence;
    try {
      await disconnectSocialAccount(workspace.id, accountId);
      const result = await getConnectedSocialAccounts(workspace.id);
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
    set({ workspace: null, accounts: [], status: "idle", error: null });
  },
}));
