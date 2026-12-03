"use client";

import { useAuthStore } from "@/stores/auth-store";
import { useEntitlementStore } from "@/stores/entitlement-store";
import { useSocialAccountStore } from "@/stores/social-account-store";
import { setDraftOwner } from "@/stores/workspace-store";
import { useEffect, useRef } from "react";

export function EntitlementsBootstrap() {
  const user = useAuthStore((state) => state.user);
  const authStatus = useAuthStore((state) => state.status);
  const load = useEntitlementStore((state) => state.load);
  const clear = useEntitlementStore((state) => state.clear);
  const clearAccounts = useSocialAccountStore((state) => state.clear);
  const loadAccounts = useSocialAccountStore((state) => state.load);
  const previousUserId = useRef<string | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (authStatus === "loading") return;
    if (userId) {
      if (previousUserId.current !== userId) {
        previousUserId.current = userId;
        clear();
        clearAccounts();
        void loadAccounts(true);
      }
      setDraftOwner(userId);
      void load(true);
    }
    else {
      previousUserId.current = null;
      setDraftOwner(null);
      clear();
      clearAccounts();
    }
  }, [authStatus, userId, load, clear, clearAccounts, loadAccounts]);

  return null;
}
