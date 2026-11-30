"use client";

import type { SocialChannel } from "@/lib/api/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SavedPostStatus = "draft" | "scheduled" | "published";

export type SavedPost = {
  id: string;
  channel: SocialChannel;
  label: string;
  content: string;
  hook?: string;
  firstComment?: string;
  status: SavedPostStatus;
  scheduledFor?: string;
  createdAt: string;
};

type WorkspaceStore = {
  posts: SavedPost[];
  connectedChannels: SocialChannel[];

  savePosts: (
    items: Array<Omit<SavedPost, "id" | "createdAt">>,
  ) => void;
  deletePost: (id: string) => void;
  updatePostStatus: (
    id: string,
    status: SavedPostStatus,
    scheduledFor?: string,
  ) => void;
  toggleConnectedChannel: (channel: SocialChannel) => void;
};

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set) => ({
      posts: [],
      connectedChannels: [],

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

      updatePostStatus: (id, status, scheduledFor) =>
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === id ? { ...post, status, scheduledFor } : post,
          ),
        })),

      toggleConnectedChannel: (channel) =>
        set((state) => ({
          connectedChannels: state.connectedChannels.includes(channel)
            ? state.connectedChannels.filter((item) => item !== channel)
            : [...state.connectedChannels, channel],
        })),
    }),
    {
      name: "hepfol-workspace",
    },
  ),
);
