"use client";

import type { WorkFlowType } from "@/lib/dashboard_types";
import { create } from "zustand";

type UiStore = {
  /* Sidebar */
  isSidebarCollapsed: boolean;
  isMobileSidebarOpen: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleMobileSidebar: () => void;
  closeMobileSidebar: () => void;

  /* Composer modal */
  isComposerOpen: boolean;
  workFlow: WorkFlowType;
  isPostPreview: boolean;
  openComposer: (workFlow: Exclude<WorkFlowType, "">) => void;
  closeComposer: () => void;
  togglePostPreview: () => void;
  setPostPreview: (visible: boolean) => void;
};

export const useUiStore = create<UiStore>((set) => ({
  isSidebarCollapsed: false,
  isMobileSidebarOpen: false,

  toggleSidebar: () =>
    set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),

  setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),
  toggleMobileSidebar: () =>
    set((state) => ({ isMobileSidebarOpen: !state.isMobileSidebarOpen })),
  closeMobileSidebar: () => set({ isMobileSidebarOpen: false }),

  isComposerOpen: false,
  workFlow: "",
  isPostPreview: true,

  openComposer: (workFlow) =>
    set({ isComposerOpen: true, workFlow, isPostPreview: true }),

  closeComposer: () => set({ isComposerOpen: false, workFlow: "" }),

  togglePostPreview: () =>
    set((state) => ({ isPostPreview: !state.isPostPreview })),

  setPostPreview: (visible) => set({ isPostPreview: visible }),
}));
