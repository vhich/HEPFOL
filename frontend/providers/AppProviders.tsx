"use client";

import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { useAuthStore } from "@/stores/auth-store";
import { useEffect, type ReactNode } from "react";

/**
 * Single client-side provider tree.
 *
 * - `next-themes` owns the light/dark class on `html`.
 * - `Toaster` mounts the global toast viewport.
 * - The auth store subscribes to Supabase exactly once for the whole app.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const bootstrap = useAuthStore((state) => state.bootstrap);

  useEffect(() => bootstrap(), [bootstrap]);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <Toaster>{children}</Toaster>
    </ThemeProvider>
  );
}
