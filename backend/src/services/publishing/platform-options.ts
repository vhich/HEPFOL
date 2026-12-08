import { z } from "zod";
import {
  POSTPROXY_SUPPORTED_PLATFORMS,
  type PostproxyPlatform,
} from "../../lib/postproxy";
import { uuidSchema } from "../../lib/mediaValidation";

const altTextSchema = z.union([
  z.string().max(1_000),
  z.array(z.string().max(1_000)).max(35),
]);

const facebookOptionsSchema = z
  .object({
    format: z.enum(["post", "reel", "story"]).optional(),
    page_id: z.string().trim().min(1).optional(),
    first_comment: z.string().max(2_200).optional(),
    title: z.string().max(100).optional(),
    collaborators: z.union([z.array(z.string()), z.string()]).optional(),
    location_id: z.string().optional(),
    countries: z.union([z.array(z.string()), z.string()]).optional(),
    link: z.string().url().optional(),
    made_with_ai: z.boolean().optional(),
    alt_text: altTextSchema.optional(),
  })
  .strict();

const instagramOptionsSchema = z
  .object({
    format: z.enum(["post", "reel", "story"]).optional(),
    first_comment: z.string().max(2_200).optional(),
    collaborators: z.array(z.string().min(1)).max(3).optional(),
    disable_comment: z.boolean().optional(),
    location_id: z.string().optional(),
    user_tags: z
      .array(
        z
          .object({
            username: z.string().min(1),
            x: z.number().min(0).max(1).optional(),
            y: z.number().min(0).max(1).optional(),
            media_index: z.number().int().min(0).optional(),
          })
          .strict(),
      )
      .optional(),
    alt_text: altTextSchema.optional(),
    made_with_ai: z.boolean().optional(),
    strip_audio: z.boolean().optional(),
    cover_url: z.string().url().optional(),
    thumb_offset: z.string().optional(),
    share_to_feed: z.boolean().optional(),
    audio_name: z.string().optional(),
    audio_id: z.string().optional(),
    audio_volume: z.number().int().min(1).max(100).optional(),
    video_volume: z.number().int().min(1).max(100).optional(),
  })
  .strict();

const threadsOptionsSchema = z
  .object({
    topic_tag: z.string().trim().max(50).optional(),
    alt_text: altTextSchema.optional(),
  })
  .strict();

const twitterOptionsSchema = z
  .object({
    format: z.enum(["post", "poll"]).optional(),
    alt_text: altTextSchema.optional(),
    reply_settings: z
      .enum(["following", "mentionedUsers", "subscribers", "verified"])
      .optional(),
    quote_tweet_id: z.string().optional(),
    reply_to_tweet_id: z.string().optional(),
    made_with_ai: z.boolean().optional(),
    paid_partnership: z.boolean().optional(),
    poll_options: z.array(z.string().max(25)).min(2).max(4).optional(),
    poll_duration_minutes: z.number().int().min(5).max(10_080).optional(),
  })
  .strict();

const linkedinOptionsSchema = z
  .object({
    format: z.enum(["post", "poll"]).optional(),
    organization_id: z.string().optional(),
    first_comment: z.string().max(1_250).optional(),
    reshare_urn: z.string().optional(),
    alt_text: altTextSchema.optional(),
    document_title: z.string().max(200).optional(),
    countries: z.union([z.array(z.string()), z.string()]).optional(),
    poll_question: z.string().min(1).max(140).optional(),
    poll_options: z.array(z.string().max(30)).min(2).max(4).optional(),
    poll_duration_days: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(14)]).optional(),
  })
  .strict();

const tiktokOptionsSchema = z
  .object({
    format: z.enum(["video", "image"]).optional(),
    upload_as_draft: z.boolean().optional(),
    privacy_status: z
      .enum([
        "PUBLIC_TO_EVERYONE",
        "MUTUAL_FOLLOW_FRIENDS",
        "FOLLOWER_OF_CREATOR",
        "SELF_ONLY",
      ])
      .optional(),
    made_with_ai: z.boolean().optional(),
    disable_comment: z.boolean().optional(),
    disable_duet: z.boolean().optional(),
    disable_stitch: z.boolean().optional(),
    brand_content_toggle: z.boolean().optional(),
    brand_organic_toggle: z.boolean().optional(),
    cover_url: z.string().url().optional(),
    thumb_offset: z.string().optional(),
    audio_id: z.string().optional(),
    audio_volume: z.number().int().min(0).max(100).optional(),
    video_volume: z.number().int().min(0).max(100).optional(),
    title: z.string().max(90).optional(),
    photo_cover_index: z.number().int().min(0).optional(),
    auto_add_music: z.boolean().optional(),
  })
  .strict();

const platformSchemas = {
  facebook: facebookOptionsSchema,
  instagram: instagramOptionsSchema,
  threads: threadsOptionsSchema,
  twitter: twitterOptionsSchema,
  linkedin: linkedinOptionsSchema,
  tiktok: tiktokOptionsSchema,
} satisfies Record<PostproxyPlatform, z.ZodType>;

const mediaUrlSchema = z
  .string()
  .url()
  .refine((value) => /^https:\/\//i.test(value), "Media must be a public HTTPS URL.");

export const postTargetInputSchema = z
  .object({
    connectedAccountId: uuidSchema,
    placementId: uuidSchema.optional(),
    caption: z.string().max(63_206).optional(),
    media: z.array(mediaUrlSchema).max(35).optional(),
    scheduledAt: z.string().datetime({ offset: true }).optional(),
    platformOptions: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const createPostInputSchema = z
  .object({
    body: z.string().max(63_206).default(""),
    media: z.array(mediaUrlSchema).max(35).default([]),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
    draft: z.boolean().default(false),
    targets: z.array(postTargetInputSchema).min(1).max(100),
  })
  .strict();

export const updatePostInputSchema = z
  .object({
    body: z.string().max(63_206).optional(),
    media: z.array(mediaUrlSchema).max(35).optional(),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
    targets: z
      .array(
        z
          .object({
            id: uuidSchema,
            caption: z.string().max(63_206).nullable().optional(),
            media: z.array(mediaUrlSchema).max(35).nullable().optional(),
            scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
            platformOptions: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one post field to update.");

export type PostTargetInput = z.infer<typeof postTargetInputSchema>;
export type CreatePostInput = z.infer<typeof createPostInputSchema>;
export type UpdatePostInput = z.infer<typeof updatePostInputSchema>;

export type PlatformTargetContext = {
  platform: PostproxyPlatform;
  hasPlacement: boolean;
  placementDestinationType?: string;
  placementExternalId?: string | null;
};

export type PostproxyCreatePostInput = {
  body: string;
  profileId: string;
  platform: PostproxyPlatform;
  media: readonly string[];
  scheduledAt?: string | null;
  draft: boolean;
  platformOptions: Record<string, unknown>;
};

export function buildPostproxyCreatePostPayload(
  input: PostproxyCreatePostInput,
): Record<string, unknown> {
  const post: Record<string, unknown> = {
    body: input.body,
    draft: input.draft,
  };
  if (input.scheduledAt) post.scheduled_at = input.scheduledAt;

  return {
    post,
    profiles: [input.profileId],
    media: [...input.media],
    platforms: {
      [input.platform]: input.platformOptions,
    },
  };
}

export class PlatformValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformValidationError";
  }
}

export function assertUniqueTargets(targets: PostTargetInput[]): void {
  const keys = targets.map((target) =>
    [target.connectedAccountId, target.placementId ?? "profile"].join(":"),
  );
  if (new Set(keys).size !== keys.length) {
    throw new PlatformValidationError(
      "A connected account and placement can only be selected once.",
    );
  }
}

export function parseAndValidatePlatformOptions(
  platform: PostproxyPlatform,
  options: Record<string, unknown> | undefined,
  context: PlatformTargetContext,
  media: readonly string[],
  body: string,
): Record<string, unknown> {
  if (!POSTPROXY_SUPPORTED_PLATFORMS.includes(platform)) {
    throw new PlatformValidationError(`Unsupported platform: ${platform}`);
  }

  const parsed: Record<string, unknown> = {
    ...platformSchemas[platform].parse(options ?? {}),
  };

  if (platform === "facebook") {
    if (!context.hasPlacement || context.placementDestinationType !== "page") {
      throw new PlatformValidationError("Select a Facebook Page before creating a post.");
    }
    const pageId = context.placementExternalId;
    if (!pageId) {
      throw new PlatformValidationError(
        "The selected Facebook Page has no platform ID.",
      );
    }
    if (parsed.page_id && parsed.page_id !== pageId) {
      throw new PlatformValidationError("Facebook page_id must match the selected Page.");
    }
    parsed.page_id = pageId;
    const format = parsed.format ?? "post";
    if (format === "story" && (body.trim() || media.length !== 1)) {
      throw new PlatformValidationError(
        "Facebook Stories require exactly one media item and no caption.",
      );
    }
    if (format === "reel" && media.length !== 1) {
      throw new PlatformValidationError(
        "Facebook Reels require exactly one media item.",
      );
    }
    if (format === "post" && media.length > 10) {
      throw new PlatformValidationError(
        "Facebook feed posts support up to 10 media items.",
      );
    }
    const maxCaptionLength = format === "reel" ? 2_200 : 5_000;
    if (body.length > maxCaptionLength) {
      throw new PlatformValidationError(
        `Facebook ${format} captions cannot exceed ${maxCaptionLength} characters.`,
      );
    }
  } else if (platform === "linkedin") {
    if (context.hasPlacement) {
      if (context.placementDestinationType === "organization") {
        if (!context.placementExternalId) {
          throw new PlatformValidationError(
            "The selected LinkedIn organization has no platform ID.",
          );
        }
        if (
          parsed.organization_id &&
          parsed.organization_id !== context.placementExternalId
        ) {
          throw new PlatformValidationError(
            "LinkedIn organization_id must match the selected organization.",
          );
        }
        parsed.organization_id = context.placementExternalId;
      } else if (context.placementDestinationType === "personal") {
        if (parsed.organization_id) {
          throw new PlatformValidationError(
            "Do not set organization_id for a personal LinkedIn placement.",
          );
        }
      } else {
        throw new PlatformValidationError(
          "Select a LinkedIn personal profile or organization.",
        );
      }
    } else if (parsed.organization_id) {
      throw new PlatformValidationError(
        "Select a LinkedIn organization through a workspace placement.",
      );
    }
    if (media.length > 20) {
      throw new PlatformValidationError(
        "LinkedIn posts support up to 20 media items.",
      );
    }
  } else if (context.hasPlacement) {
    throw new PlatformValidationError(
      `${platform} does not accept a placement selection.`,
    );
  }

  if (platform === "instagram") {
    const format = parsed.format ?? "post";
    if (format === "story" && (body.trim() || media.length !== 1)) {
      throw new PlatformValidationError(
        "Instagram Stories require exactly one media item and no caption.",
      );
    }
    if (format === "reel" && media.length !== 1) {
      throw new PlatformValidationError(
        "Instagram Reels require exactly one media item.",
      );
    }
    if (format === "post" && media.length === 0) {
      throw new PlatformValidationError("Instagram feed posts require media.");
    }
    if (format === "post" && media.length > 10) {
      throw new PlatformValidationError(
        "Instagram feed posts support up to 10 media items.",
      );
    }
    if (Array.isArray(parsed.user_tags)) {
      for (const tag of parsed.user_tags as Array<Record<string, unknown>>) {
        if (
          typeof tag.media_index === "number" &&
          tag.media_index >= media.length
        ) {
          throw new PlatformValidationError(
            "Instagram user tag media_index must refer to an attached media item.",
          );
        }
      }
    }
  }

  if (platform === "tiktok") {
    if (media.length === 0) {
      throw new PlatformValidationError("TikTok posts require media.");
    }
    if (parsed.format === "video" && media.length !== 1) {
      throw new PlatformValidationError(
        "TikTok video posts require exactly one video.",
      );
    }
    if (parsed.format === "image" && media.length > 35) {
      throw new PlatformValidationError(
        "TikTok image posts support up to 35 images.",
      );
    }
    if (
      typeof parsed.photo_cover_index === "number" &&
      parsed.photo_cover_index >= media.length
    ) {
      throw new PlatformValidationError(
        "TikTok photo_cover_index must refer to an attached image.",
      );
    }
  }

  if (platform === "twitter" && parsed.format === "poll") {
    if (media.length > 0) {
      throw new PlatformValidationError("X polls cannot include media.");
    }
    if (!parsed.poll_options || !parsed.poll_duration_minutes) {
      throw new PlatformValidationError(
        "X polls require poll_options and poll_duration_minutes.",
      );
    }
    if (body.length > 280) {
      throw new PlatformValidationError(
        "X poll text cannot exceed 280 characters.",
      );
    }
  }

  if (platform === "twitter" && media.length > 4) {
    throw new PlatformValidationError(
      "X posts support up to 4 images or one video.",
    );
  }

  if (platform === "linkedin" && parsed.format === "poll") {
    if (media.length > 0) {
      throw new PlatformValidationError("LinkedIn polls cannot include media.");
    }
    if (!parsed.poll_question || !parsed.poll_options) {
      throw new PlatformValidationError(
        "LinkedIn polls require poll_question and poll_options.",
      );
    }
  }

  if (platform === "threads" && typeof parsed.topic_tag === "string") {
    if (parsed.topic_tag.length > 50 || /[.&]/.test(parsed.topic_tag)) {
      throw new PlatformValidationError(
        "Threads topic_tag cannot contain periods or ampersands and must be at most 50 characters.",
      );
    }
  }

  if (platform === "threads" && media.length > 20) {
    throw new PlatformValidationError(
      "Threads posts support up to 20 media items.",
    );
  }

  const textLimits: Partial<Record<PostproxyPlatform, number>> = {
    instagram: 2_200,
    twitter: 280,
    linkedin: 3_000,
    tiktok: 2_200,
  };
  const maxLength = textLimits[platform];
  if (maxLength !== undefined && body.length > maxLength) {
    throw new PlatformValidationError(
      `${platform} content cannot exceed ${maxLength} characters.`,
    );
  }

  if (platform === "threads" && Buffer.byteLength(body, "utf8") > 500) {
    throw new PlatformValidationError(
      "Threads content cannot exceed 500 UTF-8 bytes.",
    );
  }

  return parsed;
}
