"use client";

import type { PostPreviewProps } from "@/lib/types/preview";
import { ChannelAvatar } from "../../channels/ChannelAvatar";
import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import Image from "next/image";

export function TikTokPost({ post, content, media = [] }: PostPreviewProps) {
  const hasMedia = media.length > 0;
  const first = media[0];

  return (
    <div className="mx-auto w-full max-w-[280px]">
      <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-black text-white shadow-xl">
        {hasMedia ? (
          first.type === "video" ? (
            <video
              src={first.previewUrl}
              className="absolute inset-0 h-full w-full object-cover"
              muted
              loop
              autoPlay
              playsInline
            />
          ) : (
            <Image
              width={100}
              height={100}
              src={first.previewUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />
          )
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-sm text-white/60">Video preview</span>
          </div>
        )}

        {post.hookOverlay && (
          <div className="absolute inset-x-5 top-10 z-10 rounded-lg bg-black/60 px-4 py-3 text-center text-sm font-semibold">
            {post.hookOverlay}
          </div>
        )}

        <div className="absolute bottom-5 left-4 right-14 z-10">
          <div className="mb-2 flex items-center gap-2">
            <ChannelAvatar platform="tiktok" label={post.accountName ?? "yourbrand"} src={post.avatarUrl} size="sm" />
            <p className="text-sm font-semibold">@{post.accountName?.replace(/^@/, "") ?? "yourbrand"}</p>
          </div>
          <p className="mt-2 line-clamp-3 text-sm leading-5">{content}</p>
        </div>

        <div className="absolute bottom-6 right-3 z-10 flex flex-col items-center gap-5">
          <Heart className="size-6" />
          <MessageCircle className="size-6" />
          <Bookmark className="size-6" />
          <Share2 className="size-6" />
        </div>
      </div>
    </div>
  );
}
