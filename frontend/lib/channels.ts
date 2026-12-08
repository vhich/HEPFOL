import type { ConnectedSocialAccount, SocialChannel } from "@/lib/api/types";
import type { ChannelMeta } from "@/lib/types/channel";
import { FaFacebook, FaInstagram, FaLinkedin, FaTiktok } from "react-icons/fa";
import { FaThreads, FaXTwitter } from "react-icons/fa6";

/**
 * Single source of truth for the six channels the backend accepts
 * (`ALLOWED_CHANNELS` in `backend/src/lib/mediaValidation.ts`).
 */
export const CHANNELS: ChannelMeta[] = [
  {
    id: "facebook",
    label: "Facebook",
    icon: FaFacebook,
    iconBackground: "bg-blue-600",
    iconForeground: "text-white",
    accountKinds: ["page"],
    maxCharacters: 63206,
  },
  {
    id: "tiktok",
    label: "TikTok",
    icon: FaTiktok,
    iconBackground: "bg-slate-200",
    iconForeground: "text-slate-950",
    accountKinds: ["profile"],
    maxCharacters: 2200,
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    icon: FaLinkedin,
    iconBackground: "bg-blue-500",
    iconForeground: "text-white",
    accountKinds: ["page", "profile"],
    maxCharacters: 3000,
  },
  {
    id: "instagram",
    label: "Instagram",
    icon: FaInstagram,
    iconBackground: "bg-pink-600",
    iconForeground: "text-white",
    accountKinds: ["business", "personal", "creator"],
    maxCharacters: 2200,
  },
  {
    id: "twitter",
    label: "X",
    icon: FaXTwitter,
    iconBackground: "bg-slate-900",
    iconForeground: "text-white",
    accountKinds: ["profile"],
    maxCharacters: 280,
  },
  {
    id: "threads",
    label: "Threads",
    icon: FaThreads,
    iconBackground: "bg-slate-200",
    iconForeground: "text-slate-950",
    accountKinds: ["profile"],
    maxCharacters: 500,
  },
];

export const CHANNELS_BY_ID: Record<SocialChannel, ChannelMeta> =
  CHANNELS.reduce(
    (acc, channel) => ({ ...acc, [channel.id]: channel }),
    {} as Record<SocialChannel, ChannelMeta>,
  );

export function channelLabel(id: SocialChannel): string {
  return CHANNELS_BY_ID[id]?.label ?? id;
}

export function connectedAccountAvatar(
  account: ConnectedSocialAccount,
): string | null {
  if (account.placements.length === 0) return account.avatar_url;

  return (
    account.placements.find(
      (placement) => placement.status === "active" && placement.avatar_url,
    )?.avatar_url ?? null
  );
}
