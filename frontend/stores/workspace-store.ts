"use client";

import type { SocialChannel } from "@/lib/api/types";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

let draftOwnerId: string | null = null;
let switchingDraftOwner = false;
let draftOwnerSequence = 0;

const userScopedDraftStorage = {
  getItem: (key: string) =>
    draftOwnerId
      ? window.localStorage.getItem(key + ":" + draftOwnerId)
      : null,
  setItem: (key: string, value: string) => {
    if (draftOwnerId && !switchingDraftOwner) {
      window.localStorage.setItem(key + ":" + draftOwnerId, value);
    }
  },
  removeItem: (key: string) => {
    if (draftOwnerId) window.localStorage.removeItem(key + ":" + draftOwnerId);
  },
};

export type SavedPostStatus = "draft";

export type SavedPost = {
  id: string;
  channel: SocialChannel;
  label: string;
  content: string;
  hook?: string;
  firstComment?: string;
  status: SavedPostStatus;
  createdAt: string;
};

type WorkspaceStore = {
  posts: SavedPost[];

  savePosts: (
    items: Array<Omit<SavedPost, "id" | "createdAt">>,
  ) => void;
  deletePost: (id: string) => void;
};

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set) => ({
      posts: [],

      savePosts: (items) =>
        set((state) => {
          const now = new Date().toISOString();
          const created: SavedPost[] = items.map((item, idx) => ({
            ...item,
            id: `${item.channel}-${Date.now()}-${idx}`,
            createdAt: now,
          }));
          return { posts: [...created, ...state.posts] };
        }),

      deletePost: (id) =>
        set((state) => ({
          posts: state.posts.filter((post) => post.id !== id),
        })),

    }),
    {
      name: "hepfol-workspace",
      storage: createJSONStorage(() => userScopedDraftStorage),
      version: 1,
      skipHydration: true,
      migrate: (persistedState) => {
        const previous = persistedState as {
          posts?: Array<
            Omit<SavedPost, "status"> & {
              status?: string;
              scheduledFor?: string;
            }
          >;
        };
        return {
          posts: (previous.posts ?? []).map((post) => {
            const { scheduledFor: _scheduledFor, status: _status, ...draft } = post;
            return { ...draft, status: "draft" as const };
          }),
        };
      },
    },
  ),
);

export function setDraftOwner(userId: string | null): void {
  if (draftOwnerId === userId) return;
  const sequence = ++draftOwnerSequence;
  switchingDraftOwner = true;
  draftOwnerId = userId;
  useWorkspaceStore.setState({ posts: [] });
  if (userId) {
    void Promise.resolve(useWorkspaceStore.persist.rehydrate()).finally(() => {
      if (sequence === draftOwnerSequence) switchingDraftOwner = false;
    });
  } else {
    switchingDraftOwner = false;
  }
}
