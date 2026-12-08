import type { SocialChannel } from "@/lib/api/types";
import type { PlatformMediaRule } from "@/lib/platform-media-rules";
import type { PreviewMedia, PreviewPost } from "@/lib/types/preview";

export type ComposerTarget = {
  key: string;
  accountId: string;
  platform: SocialChannel;
  accountName: string;
  avatarUrl: string | null;
  placementId?: string;
  placementName?: string;
};

export type EditorMediaFile = PreviewMedia & {
  file: File;
  remoteUrl?: string;
};

export type PostEditorProps = {
  post: PreviewPost & { maxCharacters: number };
  value: string;
  onChange: (value: string) => void;
  media: EditorMediaFile[];
  onMediaChange: (files: EditorMediaFile[]) => void;
  platformRules?: PlatformMediaRule;
  firstComment?: string;
  onFirstCommentChange?: (value: string) => void;
  shareToFeed?: boolean;
  onShareToFeedChange?: (value: boolean) => void;
  showFirstComment?: boolean;
  showShareToFeed?: boolean;
};

export type PostActionBarProps = {
  scheduleAt: string;
  onScheduleAtChange: (value: string) => void;
  onSaveDrafts: () => void;
  onPublishNow: () => void;
  onSchedule: () => void;
  isSubmitting: boolean;
  disabled: boolean;
  canPublishImmediately: boolean;
  publishDisabledReason?: string;
  canSchedule: boolean;
  isCustomizingNetworks: boolean;
  onCustomizeEachNetwork: () => void;
  className?: string;
};

export type PostSchedulePickerProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};
