import type { SocialChannel } from "@/lib/api/types";

export type PostFormat = "post" | "reel" | "story";

/** Media attached to a preview (object URL created client-side). */
export type PreviewMedia = {
  id: string;
  previewUrl: string;
  type: "image" | "video";
};

/** Minimal post shape the platform previews need to render. */
export type PreviewPost = {
  channel: SocialChannel;
  label: string;
  format?: PostFormat;
  hookOverlay?: string;
  accountName?: string;
  avatarUrl?: string | null;
};

export type PostPreviewProps = {
  post: PreviewPost;
  content: string;
  media?: PreviewMedia[];
  firstComment?: string;
  shareToFeed?: boolean;
};
