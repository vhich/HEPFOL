import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AUDIO_VIDEO_EXTENSIONS,
  IMAGE_EXTENSIONS,
  MAX_FILE_SIZE_BYTES,
  hasValidMagicSignature,
  isAllowedExtensionAndMime,
  normalizeExtension,
  safeDisplayName,
} from "../../lib/mediaValidation";
import { supabase } from "../../lib/supabase";
import { createSupabasePublishingDb, type PublishingDb } from "./db";

const SIGNED_URL_LIFETIME_SECONDS = 60 * 60 * 24 * 365 * 10;

export class PublishingMediaError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "PublishingMediaError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createPublishingMediaService(deps?: {
  db?: PublishingDb;
  client?: SupabaseClient;
}) {
  const db = deps?.db ?? createSupabasePublishingDb();
  const client = deps?.client ?? supabase;

  return {
    async upload(
      userId: string,
      workspaceId: string,
      input: { filename: string; contentType: string; body: Buffer },
    ) {
      const workspace = await db.getWorkspaceRole(userId, workspaceId);
      if (!workspace) {
        throw new PublishingMediaError("Workspace not found.", 404, "workspace_not_found");
      }

      const filename = safeDisplayName(input.filename);
      const extension = normalizeExtension(filename);
      const isMedia =
        IMAGE_EXTENSIONS.has(extension) ||
        [".mp4", ".mov", ".avi", ".webm"].includes(extension);
      if (!isMedia || !isAllowedExtensionAndMime(filename, input.contentType)) {
        throw new PublishingMediaError(
          "Upload a supported image or video file.",
          400,
          "unsupported_media_type",
        );
      }
      if (input.body.length === 0 || input.body.length > MAX_FILE_SIZE_BYTES) {
        throw new PublishingMediaError(
          "Media files must be between 1 byte and 100 MB.",
          413,
          "media_too_large",
        );
      }
      if (
        !hasValidMagicSignature(
          input.body.subarray(0, 16),
          filename,
          input.contentType,
        )
      ) {
        throw new PublishingMediaError(
          "File content does not match its declared type.",
          400,
          "invalid_media_signature",
        );
      }

      const path = `publishing/${workspaceId}/${userId}/${crypto.randomUUID()}${extension}`;
      const { error: uploadError } = await client.storage
        .from("media-bucket")
        .upload(path, input.body, {
          contentType: input.contentType,
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data, error: signedUrlError } = await client.storage
        .from("media-bucket")
        .createSignedUrl(path, SIGNED_URL_LIFETIME_SECONDS);
      if (signedUrlError) {
        const { error: cleanupError } = await client.storage
          .from("media-bucket")
          .remove([path]);
        if (cleanupError) {
          throw new AggregateError(
            [signedUrlError, cleanupError],
            "Unable to create a media URL and clean up its uploaded file.",
          );
        }
        throw signedUrlError;
      }

      return {
        url: data.signedUrl,
        filename,
        contentType: input.contentType,
        mediaType: IMAGE_EXTENSIONS.has(extension) ? "image" : "video",
      };
    },
  };
}

export const publishingMediaService = createPublishingMediaService();
