export const SOCIAL_CHANNELS = [
  "facebook",
  "tiktok",
  "linkedin",
  "instagram",
  "twitter",
  "threads",
] as const;

export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];
