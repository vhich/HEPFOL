import type { SocialChannel } from "./channels";

export type WorkspaceContext = {
  id: string;
};

export type ConnectedSocialAccount = {
  id: string;
  workspace_id: string;
  platform: SocialChannel;
  account_name: string;
  platform_account_id: string | null;
  avatar_url: string | null;
  status: "active" | "expired" | "inactive" | "disconnected";
  postproxy_profile_id: string;
  needsReconnect: boolean;
  placements: ConnectedPlacement[];
};

export type ConnectedPlacement = {
  id: string;
  name: string;
  destination_type: string;
  status: string;
  avatar_url?: string | null;
};
