import type { InputType } from "@/lib/dashboard_types";

/**
 * Client-side mirror of `backend/src/lib/mediaValidation.ts`.
 *
 * The server is authoritative — these values exist so the UI can reject a file
 * before it is uploaded and show accurate limits in copy.
 */
export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024;
export const MAX_FILE_SIZE_MB = 100;
export const MAX_FILES_PER_REQUEST = 10;
export const MAX_DURATION_SECONDS = 1800; // 30 minutes
export const MAX_IMAGE_COUNT = MAX_FILES_PER_REQUEST;
export const MIN_TRANSCRIPT_CHARS = 10;
export const MAX_TRANSCRIPT_CHARS = 120_000;
export const MAX_ADDITIONAL_INSTRUCTIONS_CHARS = 500;

export const AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".aac", ".ogg"] as const;
export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".avi", ".webm"] as const;
export const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const PDF_EXTENSIONS = [".pdf"] as const;

export const ACCEPT_BY_INPUT_TYPE: Record<InputType, string> = {
  audio: ".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg",
  video: ".mp4,.mov,.avi,.webm,video/mp4,video/quicktime,video/x-msvideo,video/webm",
  images: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
  pdf: ".pdf,application/pdf",
};

export const LIMIT_COPY_BY_INPUT_TYPE: Record<InputType, string> = {
  audio: `MP3, WAV, M4A, AAC, OGG • up to ${MAX_FILE_SIZE_MB} MB • ${MAX_DURATION_SECONDS / 60} min`,
  video: `MP4, MOV, AVI, WebM • up to ${MAX_FILE_SIZE_MB} MB • ${MAX_DURATION_SECONDS / 60} min`,
  images: `JPG, PNG, WEBP • up to ${MAX_IMAGE_COUNT} images • ${MAX_FILE_SIZE_MB} MB each`,
  pdf: `PDF only • up to ${MAX_FILE_SIZE_MB} MB • max 10 pages`,
};

function fileExtension(name: string): string {
  const dotIndex = name.lastIndexOf(".");
  return dotIndex === -1 ? "" : name.slice(dotIndex).toLowerCase();
}

export function isImageFile(file: File): boolean {
  const ext = fileExtension(file.name);
  return (IMAGE_EXTENSIONS as readonly string[]).includes(ext);
}

export function matchesInputType(file: File, inputType: InputType): boolean {
  const extension = fileExtension(file.name);

  switch (inputType) {
    case "audio":
      return (AUDIO_EXTENSIONS as readonly string[]).includes(extension);
    case "video":
      return (VIDEO_EXTENSIONS as readonly string[]).includes(extension);
    case "images":
      return (IMAGE_EXTENSIONS as readonly string[]).includes(extension);
    case "pdf":
      return (PDF_EXTENSIONS as readonly string[]).includes(extension);
    default:
      return false;
  }
}

/**
 * Returns a human-readable problem with the selection, or `null` when the batch
 * satisfies the backend contract (1 arbitrary file, or 1-10 images).
 */
export function getSelectionError(
  files: File[],
  inputType: InputType,
): string | null {
  if (files.length === 0) {
    return "Select at least one file.";
  }

  const unsupported = files.find((file) => !matchesInputType(file, inputType));
  if (unsupported) {
    return `${unsupported.name} is not a supported ${inputType} file.`;
  }

  const tooLarge = files.find((file) => file.size > MAX_FILE_SIZE_BYTES);
  if (tooLarge) {
    return `${tooLarge.name} exceeds the ${MAX_FILE_SIZE_MB} MB limit.`;
  }

  if (files.length > MAX_FILES_PER_REQUEST) {
    return `You can upload at most ${MAX_FILES_PER_REQUEST} files at once.`;
  }

  if (files.length > 1 && !files.every(isImageFile)) {
    return "Upload non-image files one at a time.";
  }

  return null;
}

/**
 * Best-effort client-side duration guard for audio/video files.
 * Returns an error string if the browser confirms duration > 30 min, or `null`
 * if within limits (or if the container cannot be decoded by the browser; the
 * backend `ffprobe` check remains authoritative).
 */
export function validateMediaDuration(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const ext = fileExtension(file.name);
    const isAudio = (AUDIO_EXTENSIONS as readonly string[]).includes(ext);
    const isVideo = (VIDEO_EXTENSIONS as readonly string[]).includes(ext);
    if (!isAudio && !isVideo) {
      resolve(null);
      return;
    }

    const element = document.createElement(isAudio ? "audio" : "video");
    const objectUrl = URL.createObjectURL(file);
    element.preload = "metadata";

    const cleanup = () => URL.revokeObjectURL(objectUrl);

    element.onloadedmetadata = () => {
      const duration = element.duration;
      cleanup();
      if (Number.isFinite(duration) && duration > MAX_DURATION_SECONDS) {
        resolve(
          `${file.name} is longer than ${MAX_DURATION_SECONDS / 60} minutes.`,
        );
        return;
      }
      resolve(null);
    };

    element.onerror = () => {
      cleanup();
      // Let the backend ffprobe decide for formats browsers can't decode (e.g. AVI).
      resolve(null);
    };

    element.src = objectUrl;
  });
}
