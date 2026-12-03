import crypto from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { execa } from "execa";
import type { PlanTier } from "../config/plans";
import { openai } from "../lib/openai";
import {
  modelRouterService,
  type TranscriptionModel,
} from "./model-router.service";

/** OpenAI Whisper API enforces a strict 25 MiB file upload limit; stay slightly below it. */
const WHISPER_MAX_BYTES = 24 * 1024 * 1024;
const WHISPER_SUPPORTED_EXTENSIONS = new Set([
  ".flac",
  ".m4a",
  ".mp3",
  ".mp4",
  ".mpeg",
  ".mpga",
  ".oga",
  ".ogg",
  ".wav",
  ".webm",
]);

export type TranscriptSegment = {
  id: number;
  start: number;
  end: number;
  text: string;
};

export type TranscriptionResult = {
  text: string;
  language: string;
  durationSeconds: number;
  segments: TranscriptSegment[];
  model: TranscriptionModel;
};

export type TranscribeMediaInput = {
  inputPath: string;
  workDir: string;
  language?: string;
  tier?: PlanTier;
};

/**
 * Compresses or extracts a mono 16 kHz 48 kbps MP3 track when the input file is
 * a video/unsupported container or exceeds Whisper's 25 MiB upload ceiling.
 */
export async function prepareAudioForWhisper(
  inputPath: string,
  workDir: string,
): Promise<{ audioPath: string; createdTempFile: string | null }> {
  const stats = await fs.stat(inputPath);
  const ext = path.extname(inputPath).toLowerCase();

  if (
    WHISPER_SUPPORTED_EXTENSIONS.has(ext) &&
    stats.size > 0 &&
    stats.size <= WHISPER_MAX_BYTES
  ) {
    return { audioPath: inputPath, createdTempFile: null };
  }

  const tempAudioPath = path.join(
    workDir,
    `whisper-${crypto.randomBytes(12).toString("hex")}.mp3`,
  );

  await execa(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-y",
      "-i",
      inputPath,
      "-vn",
      // 16 kHz mono at 48 kbps keeps 30 minutes of speech around ~10.8 MiB.
      "-ac",
      "1",
      "-ar",
      "16000",
      "-acodec",
      "libmp3lame",
      "-b:a",
      "48k",
      tempAudioPath,
    ],
    {
      timeout: 5 * 60_000,
      maxBuffer: 256 * 1024,
    },
  );

  const compressedStats = await fs.stat(tempAudioPath);
  if (compressedStats.size === 0) {
    throw new Error("Prepared audio file is empty.");
  }
  if (compressedStats.size > WHISPER_MAX_BYTES) {
    throw new Error(
      "Prepared audio exceeds Whisper's maximum upload size limit.",
    );
  }

  return { audioPath: tempAudioPath, createdTempFile: tempAudioPath };
}

/** Normalizes raw Whisper verbose output into clean, structured transcript data. */
export function formatWhisperResponse(
  raw: {
    text?: string;
    language?: string;
    duration?: number;
    segments?: Array<{ id?: number; start?: number; end?: number; text?: string }>;
  },
  model: TranscriptionModel = "whisper-1",
): TranscriptionResult {
  const cleanedText = (raw.text ?? "").replace(/\s+/g, " ").trim();
  if (!cleanedText) {
    throw new Error("No speech could be transcribed from the provided media.");
  }

  const segments: TranscriptSegment[] = (raw.segments ?? [])
    .map((segment, index) => ({
      id: typeof segment.id === "number" ? segment.id : index,
      start: Number((segment.start ?? 0).toFixed(2)),
      end: Number((segment.end ?? 0).toFixed(2)),
      text: (segment.text ?? "").trim(),
    }))
    .filter((segment) => segment.text.length > 0);

  return {
    text: cleanedText,
    language: raw.language || "unknown",
    durationSeconds: Number((raw.duration ?? 0).toFixed(2)),
    segments,
    model,
  };
}

/** Sends a prepared audio file to OpenAI Whisper. */
export async function transcribeAudioFile(
  audioPath: string,
  language?: string,
  model: TranscriptionModel = "whisper-1",
): Promise<TranscriptionResult> {
  const fileStream = createReadStream(audioPath);

  try {
    const response = await openai.audio.transcriptions.create({
      file: fileStream,
      model,
      response_format: "verbose_json",
      ...(language ? { language } : {}),
    });

    return formatWhisperResponse(response, model);
  } finally {
    fileStream.destroy();
  }
}

/**
 * Single entry point for transcribing a local audio/video file.
 * Always cleans up any intermediate compressed audio file created for Whisper.
 */
export async function transcribeMedia(
  input: TranscribeMediaInput,
): Promise<TranscriptionResult> {
  let createdTempFile: string | null = null;
  const model = modelRouterService.resolveTranscriptionModel(
    input.tier ?? "free_trial",
  );

  try {
    const prepared = await prepareAudioForWhisper(input.inputPath, input.workDir);
    createdTempFile = prepared.createdTempFile;
    return await transcribeAudioFile(prepared.audioPath, input.language, model);
  } finally {
    if (createdTempFile) {
      await fs.rm(createdTempFile, { force: true }).catch(() => {});
    }
  }
}
