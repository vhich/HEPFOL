import path from "node:path";
import { z } from "zod";

export const ALLOWED_CHANNELS = [
  "facebook",
  "tiktok",
  "linkedin",
  "instagram",
  "twitter",
  "threads",
] as const;

export type SocialChannel = (typeof ALLOWED_CHANNELS)[number];

export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_FILES_PER_REQUEST = 10;
export const MAX_DURATION_SECONDS = 1800; // 30 minutes
export const MAX_TRANSCRIPT_CHARS = 120_000;

export const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
export const PDF_EXTENSIONS = new Set([".pdf"]);
export const AUDIO_VIDEO_EXTENSIONS = new Set([
  ".mp3",
  ".wav",
  ".m4a",
  ".aac",
  ".ogg",
  ".mp4",
  ".mov",
  ".avi",
  ".webm",
]);

/**
 * Extension -> allowed MIME types list.
 * Using readonly string[] per extension prevents Map key overwrites (such as ".m4a").
 */
export const ALLOWED_TYPES = new Map<string, readonly string[]>([
  [".mp3", ["audio/mpeg", "audio/mp3"]],
  [".wav", ["audio/wav", "audio/x-wav"]],
  [".m4a", ["audio/mp4", "audio/x-m4a"]],
  [".aac", ["audio/aac"]],
  [".ogg", ["audio/ogg"]],

  [".mp4", ["video/mp4"]],
  [".mov", ["video/quicktime"]],
  [".avi", ["video/x-msvideo"]],
  [".webm", ["video/webm"]],

  [".jpg", ["image/jpeg"]],
  [".jpeg", ["image/jpeg"]],
  [".png", ["image/png"]],
  [".webp", ["image/webp"]],

  [".pdf", ["application/pdf"]],
]);

export const jobIdSchema = z
  .string()
  .regex(/^[a-f0-9]{32}$/, "Invalid job ID format.");

export const uuidSchema = z.string().uuid("Invalid identifier format.");

export const generationPayloadSchema = z.object({
  transcript: z
    .string()
    .trim()
    .min(10, "Transcript must be at least 10 characters.")
    .max(
      MAX_TRANSCRIPT_CHARS,
      `Transcript cannot exceed ${MAX_TRANSCRIPT_CHARS} characters.`,
    ),
  channels: z
    .array(z.enum(ALLOWED_CHANNELS))
    .min(1, "Select at least one target channel.")
    .max(ALLOWED_CHANNELS.length)
    .transform((items) => Array.from(new Set(items))),
  tone: z
    .string()
    .trim()
    .min(2, "Tone is required.")
    .max(80, "Tone must be at most 80 characters.")
    .default("Professional & Engaging"),
  language: z
    .string()
    .trim()
    .min(2, "Language is required.")
    .max(60, "Language must be at most 60 characters.")
    .default("English"),
  additionalInstructions: z
    .string()
    .trim()
    .max(500, "Additional instructions must be at most 500 characters.")
    .optional(),
});

export function normalizeExtension(filename: string): string {
  return path.extname(filename || "").toLowerCase();
}

/** Strips directory traversal segments and control characters for safe display metadata. */
export function safeDisplayName(filename: string): string {
  const normalized = path
    .basename(filename || "")
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, "");

  return normalized.slice(0, 255) || "uploaded-file";
}

export function isAllowedExtensionAndMime(
  filename: string,
  mimeType: string,
): boolean {
  const ext = normalizeExtension(filename);
  const allowedMimes = ALLOWED_TYPES.get(ext);
  if (!allowedMimes) return false;

  const normalizedMime = (mimeType || "").toLowerCase().trim();
  return allowedMimes.includes(normalizedMime);
}

/**
 * Verifies leading magic bytes against the extension and MIME type
 * to reject renamed/spoofed files.
 */
export function hasValidMagicSignature(
  headerBytes: Buffer,
  filename: string,
  mimeType: string,
): boolean {
  if (headerBytes.length < 4) return false;

  const ext = normalizeExtension(filename);
  const mime = (mimeType || "").toLowerCase().trim();

  // PDF: %PDF-
  if (ext === ".pdf" || mime === "application/pdf") {
    return (
      headerBytes.length >= 5 &&
      headerBytes.subarray(0, 5).toString("ascii") === "%PDF-"
    );
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (ext === ".png" || mime === "image/png") {
    return (
      headerBytes.length >= 8 &&
      headerBytes[0] === 0x89 &&
      headerBytes[1] === 0x50 &&
      headerBytes[2] === 0x4e &&
      headerBytes[3] === 0x47 &&
      headerBytes[4] === 0x0d &&
      headerBytes[5] === 0x0a &&
      headerBytes[6] === 0x1a &&
      headerBytes[7] === 0x0a
    );
  }

  // JPEG: FF D8 FF
  if (ext === ".jpg" || ext === ".jpeg" || mime === "image/jpeg") {
    return (
      headerBytes[0] === 0xff &&
      headerBytes[1] === 0xd8 &&
      headerBytes[2] === 0xff
    );
  }

  // WEBP: RIFF....WEBP
  if (ext === ".webp" || mime === "image/webp") {
    return (
      headerBytes.length >= 12 &&
      headerBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      headerBytes.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }

  // WAV: RIFF....WAVE
  if (ext === ".wav" || mime === "audio/wav" || mime === "audio/x-wav") {
    return (
      headerBytes.length >= 12 &&
      headerBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      headerBytes.subarray(8, 12).toString("ascii") === "WAVE"
    );
  }

  // AVI: RIFF....AVI
  if (ext === ".avi" || mime === "video/x-msvideo") {
    return (
      headerBytes.length >= 12 &&
      headerBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      headerBytes.subarray(8, 12).toString("ascii") === "AVI "
    );
  }

  // OGG: OggS
  if (ext === ".ogg" || mime === "audio/ogg") {
    return headerBytes.subarray(0, 4).toString("ascii") === "OggS";
  }

  // MP3: ID3 header or MPEG frame sync (0xFF followed by frame sync bits)
  if (ext === ".mp3" || mime === "audio/mpeg" || mime === "audio/mp3") {
    const hasId3 = headerBytes.subarray(0, 3).toString("ascii") === "ID3";
    const hasFrameSync =
      headerBytes[0] === 0xff && (headerBytes[1] & 0xe0) === 0xe0;
    return hasId3 || hasFrameSync;
  }

  // AAC: ADTS frame sync (0xFFF0 or 0xFFF1 / 0xFFF8 / 0xFFF9)
  if (ext === ".aac" || mime === "audio/aac") {
    return headerBytes[0] === 0xff && (headerBytes[1] & 0xf6) === 0xf0;
  }

  // MP4 / M4A / MOV: ISO Base Media File Format ("ftyp" at byte offset 4)
  if (
    ext === ".mp4" ||
    ext === ".m4a" ||
    ext === ".mov" ||
    mime === "video/mp4" ||
    mime === "audio/mp4" ||
    mime === "audio/x-m4a" ||
    mime === "video/quicktime"
  ) {
    return (
      headerBytes.length >= 8 &&
      headerBytes.subarray(4, 8).toString("ascii") === "ftyp"
    );
  }

  // WEBM: EBML header (1A 45 DF A3)
  if (ext === ".webm" || mime === "video/webm") {
    return (
      headerBytes[0] === 0x1a &&
      headerBytes[1] === 0x45 &&
      headerBytes[2] === 0xdf &&
      headerBytes[3] === 0xa3
    );
  }

  return false;
}

export function parseSelectedChannels(raw: unknown): SocialChannel[] {
  let list: unknown[] = [];

  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string" && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : raw.split(",");
    } catch {
      list = raw.split(",");
    }
  }

  const cleaned = list
    .map((item) => String(item).trim().toLowerCase())
    .filter((ch): ch is SocialChannel =>
      (ALLOWED_CHANNELS as readonly string[]).includes(ch),
    );

  return Array.from(new Set(cleaned));
}
