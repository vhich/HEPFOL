import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CHANNELS_BY_ID } from "@/lib/channels";
import { cn } from "@/lib/utils";
import type { ChannelAvatarProps } from "./types";

function initials(label: string) {
  const value = label
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return value || "CH";
}

export function ChannelAvatar({
  platform,
  label,
  src,
  size = "default",
  showPlatformBadge = true,
}: ChannelAvatarProps) {
  const channel = CHANNELS_BY_ID[platform];
  const Icon = channel?.icon;

  return (
    <span className="relative inline-flex shrink-0">
      <Avatar size={size} aria-hidden="true">
        <AvatarImage src={src ?? ""} alt="" />
        <AvatarFallback className={cn(channel?.iconBackground, channel?.iconForeground)}>
          {src ? initials(label) : Icon ? <Icon className="size-4" /> : initials(label)}
        </AvatarFallback>
      </Avatar>
      {showPlatformBadge && Icon ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full border-2 border-background",
            channel.iconBackground,
            channel.iconForeground,
          )}
        >
          <Icon className="size-2.5" />
        </span>
      ) : null}
    </span>
  );
}
