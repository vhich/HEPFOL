import type { ConnectedSocialAccount, SocialChannel } from "@/lib/api/types";

export type ChannelAvatarProps = {
  platform: SocialChannel;
  label: string;
  src?: string | null;
  size?: "sm" | "default" | "lg";
  showPlatformBadge?: boolean;
};

export type ChannelDisconnectTarget = {
  id: string;
  name: string;
};

export type ConnectChannelsPanelProps = {
  mode?: "manage" | "picker";
};

export type ChannelConnectDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnect: (platform: SocialChannel) => void;
  loadingPlatform: SocialChannel | null;
  disabled: boolean;
  remainingSlots: number;
  accountLimit: number;
  planName: string;
};

export type ChannelAccountRowProps = {
  account: ConnectedSocialAccount;
  busy: boolean;
  onRefresh: () => void;
  onDisconnect: () => void;
};

export type OAuthCallbackFeedback = {
  status: "error";
  code: string | null;
  message: string;
  platform: SocialChannel | null;
};
