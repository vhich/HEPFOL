import type { ApiEnvelope } from "./base";
import type { SocialChannel } from "./channels";

export type PostTargetRecord = {
  id: string;
  post_id: string;
  connected_account_id: string | null;
  placement_id: string | null;
  platform: SocialChannel;
  account_name: string;
  caption_override: string | null;
  media_override: string[] | null;
  scheduled_at: string | null;
  status: string;
  platform_status: string | null;
  error: string | null;
  permalink: string | null;
  postproxy_post_id: string | null;
};

export type PostRecord = {
  id: string;
  workspace_id: string;
  created_by: string;
  body: string;
  media: string[];
  scheduled_at: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type PostBundle = {
  post: PostRecord;
  targets: PostTargetRecord[];
};

export type PublishingTargetInput = {
  connectedAccountId: string;
  placementId?: string;
  caption?: string;
  media?: string[];
  scheduledAt?: string;
  platformOptions?: Record<string, unknown>;
};

export type PublishingPostInput = {
  body: string;
  media: string[];
  scheduledAt?: string | null;
  draft: boolean;
  targets: PublishingTargetInput[];
};

export type PublishingPostUpdateInput = {
  body?: string;
  media?: string[];
  scheduledAt?: string | null;
  targets?: Array<{
    id: string;
    caption?: string | null;
    media?: string[] | null;
    scheduledAt?: string | null;
    platformOptions?: Record<string, unknown>;
  }>;
};

export type PublishingListResponse = ApiEnvelope<{
  posts: PostRecord[];
  targets: PostTargetRecord[];
  total: number;
}>;
