"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  type AuthStatus,
  type AuthUser,
  mapSupabaseUser,
} from "@/lib/types/user";
import { create } from "zustand";

type AuthStore = {
  user: AuthUser | null;
  status: AuthStatus;
  /** True once the first session lookup has settled. */
  initialized: boolean;
  setUser: (user: AuthUser | null) => void;
  /** Loads the current session and keeps the store in sync with Supabase. */
  bootstrap: () => () => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  status: "loading",
  initialized: false,

  setUser: (user) =>
    set({
      user,
      status: user ? "authenticated" : "anonymous",
      initialized: true,
    }),

  bootstrap: () => {
    const supabase = getSupabaseBrowserClient();

    void supabase.auth.getSession().then(({ data }) => {
      const sessionUser = data.session?.user;
      set({
        user: sessionUser ? mapSupabaseUser(sessionUser) : null,
        status: sessionUser ? "authenticated" : "anonymous",
        initialized: true,
      });
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user;
      set({
        user: sessionUser ? mapSupabaseUser(sessionUser) : null,
        status: sessionUser ? "authenticated" : "anonymous",
        initialized: true,
      });
    });

    return () => subscription.unsubscribe();
  },

  refresh: async () => {
    const supabase = getSupabaseBrowserClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const sessionUser = session?.user;
    set({
      user: sessionUser ? mapSupabaseUser(sessionUser) : null,
      status: sessionUser ? "authenticated" : "anonymous",
      initialized: true,
    });
  },

  signOut: async () => {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
    set({ user: null, status: "anonymous", initialized: true });
  },
}));
