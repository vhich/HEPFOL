import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ZodError } from "zod";
import {
  PlatformValidationError,
  assertUniqueTargets,
  buildPostproxyCreatePostPayload,
  createPostInputSchema,
  parseAndValidatePlatformOptions,
} from "../src/services/publishing/platform-options";

const accountId = "88631306-9dc8-4ed1-8c78-c7c88f201000";
const secondAccountId = "88631306-9dc8-4ed1-8c78-c7c88f201001";

describe("publishing platform options", () => {
  it("accepts valid workspace-targeted Facebook and LinkedIn posts", () => {
    const facebook = parseAndValidatePlatformOptions(
      "facebook",
      { format: "post", first_comment: "More details in the comments." },
      {
        platform: "facebook",
        hasPlacement: true,
        placementDestinationType: "page",
        placementExternalId: "page-42",
      },
      [],
      "Hello",
    );
    assert.equal(facebook.page_id, "page-42");

    const linkedin = parseAndValidatePlatformOptions(
      "linkedin",
      {},
      {
        platform: "linkedin",
        hasPlacement: true,
        placementDestinationType: "personal",
      },
      [],
      "Hello",
    );
    assert.deepEqual(linkedin, {});
  });

  it("builds Postproxy's documented post, profile, media, and platform payload", () => {
    assert.deepEqual(
      buildPostproxyCreatePostPayload({
        body: "A scheduled update",
        profileId: "prof_123",
        platform: "instagram",
        media: ["https://cdn.example.com/image.jpg"],
        scheduledAt: "2030-01-01T10:00:00Z",
        draft: false,
        platformOptions: { format: "post", first_comment: "Details below" },
      }),
      {
        post: {
          body: "A scheduled update",
          draft: false,
          scheduled_at: "2030-01-01T10:00:00Z",
        },
        profiles: ["prof_123"],
        media: ["https://cdn.example.com/image.jpg"],
        platforms: {
          instagram: { format: "post", first_comment: "Details below" },
        },
      },
    );
  });

  it("rejects mismatched destination IDs, unsupported settings, and invalid formats", () => {
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "facebook",
          { page_id: "other-page" },
          {
            platform: "facebook",
            hasPlacement: true,
            placementDestinationType: "page",
            placementExternalId: "page-42",
          },
          [],
          "Hello",
        ),
      PlatformValidationError,
    );
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "threads",
          { topic_tag: "bad.tag" },
          { platform: "threads", hasPlacement: false },
          [],
          "Hello",
        ),
      PlatformValidationError,
    );
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "instagram",
          { unknown_option: true },
          { platform: "instagram", hasPlacement: false },
          ["https://cdn.example.com/image.jpg"],
          "Hello",
        ),
      ZodError,
    );
  });

  it("requires media for Instagram and rejects repeated account/placement targets", () => {
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "instagram",
          {},
          { platform: "instagram", hasPlacement: false },
          [],
          "Hello",
        ),
      PlatformValidationError,
    );
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "instagram",
          { format: "post" },
          { platform: "instagram", hasPlacement: false },
          Array.from(
            { length: 11 },
            (_, index) => `https://cdn.example.com/image-${index}.jpg`,
          ),
          "Hello",
        ),
      PlatformValidationError,
    );
    assert.doesNotThrow(() =>
      parseAndValidatePlatformOptions(
        "twitter",
        {},
        { platform: "twitter", hasPlacement: false },
        [],
        "x".repeat(280),
      ),
    );
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "twitter",
          {},
          { platform: "twitter", hasPlacement: false },
          [],
          "x".repeat(281),
        ),
      PlatformValidationError,
    );
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "threads",
          {},
          { platform: "threads", hasPlacement: false },
          [],
          "😀".repeat(126),
        ),
      PlatformValidationError,
    );
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "facebook",
          { format: "post" },
          {
            platform: "facebook",
            hasPlacement: true,
            placementDestinationType: "page",
            placementExternalId: "page-42",
          },
          [],
          "x".repeat(5_001),
        ),
      PlatformValidationError,
    );

    const parsed = createPostInputSchema.parse({
      targets: [
        { connectedAccountId: accountId },
        { connectedAccountId: secondAccountId },
      ],
    });
    assert.equal(parsed.body, "");
    assert.deepEqual(parsed.media, []);
    assert.doesNotThrow(() => assertUniqueTargets(parsed.targets));
    assert.throws(
      () =>
        assertUniqueTargets([
          { connectedAccountId: accountId },
          { connectedAccountId: accountId },
        ]),
      PlatformValidationError,
    );
  });

  it("enforces TikTok's single-video format while allowing its image carousel limit", () => {
    assert.throws(
      () =>
        parseAndValidatePlatformOptions(
          "tiktok",
          { format: "video" },
          { platform: "tiktok", hasPlacement: false },
          [
            "https://cdn.example.com/one.mp4",
            "https://cdn.example.com/two.mp4",
          ],
          "Video caption",
        ),
      PlatformValidationError,
    );
    assert.doesNotThrow(() =>
      parseAndValidatePlatformOptions(
        "tiktok",
        { format: "image" },
        { platform: "tiktok", hasPlacement: false },
        Array.from(
          { length: 35 },
          (_, index) => `https://cdn.example.com/image-${index}.jpg`,
        ),
        "Photo caption",
      ),
    );
  });
});
