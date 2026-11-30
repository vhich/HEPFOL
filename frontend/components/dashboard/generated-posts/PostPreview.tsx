"use client";

import type { PostPreviewProps } from "@/lib/types/preview";
import { FacebookPost } from "./platforms/FacebookPost";
import { InstagramPost } from "./platforms/InstagramPost";
import { LinkedInPost } from "./platforms/LinkedInPost";
import { ThreadsPost } from "./platforms/ThreadPost";
import { TikTokPost } from "./platforms/TiktokPost";
import { TwitterPost } from "./platforms/TwitterPost";

export function PostPreview({
  post,
  content,
  media = [],
  firstComment = "",
  shareToFeed = true,
}: PostPreviewProps) {
  const common: PostPreviewProps = {
    post,
    content,
    media,
    firstComment,
    shareToFeed,
  };

  switch (post.channel) {
    case "instagram":
      return <InstagramPost {...common} />;
    case "facebook":
      return <FacebookPost {...common} />;
    case "twitter":
      return <TwitterPost {...common} />;
    case "linkedin":
      return <LinkedInPost {...common} />;
    case "tiktok":
      return <TikTokPost {...common} />;
    case "threads":
      return <ThreadsPost {...common} />;
    default:
      return (
        <div className="flex h-64 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
          Preview not available for this platform
        </div>
      );
  }
}
