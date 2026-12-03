import "@fastify/multipart";
import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireAuth } from "../lib/authorization";
import {
  AUDIO_VIDEO_EXTENSIONS,
  generationPayloadSchema,
  hasValidMagicSignature,
  isAllowedExtensionAndMime,
  jobIdSchema,
  normalizeExtension,
  safeDisplayName,
} from "../lib/mediaValidation";
import { requireTranscriptionEntitlement } from "../policies/entitlement.policy";
import {
  enqueueTranscriptionJob,
  getOwnedAiJobStatus,
} from "../queues/ai.queue";
import {
  EntitlementError,
  idempotencyKeySchema,
} from "../schemas/entitlement.schema";
import { generationOrchestrator } from "../services/generation.service";
import {
  createUserTempDir,
  readMagicHeader,
  removeDirectory,
} from "../services/upload/file-utils";

const queueParamSchema = z.enum(["transcription", "generation"]);

/**
 * AI Processing Routes (BullMQ-backed)
 * All endpoints require authentication and enforce per-user ownership.
 */
export async function aiRoutes(server: FastifyInstance) {
  /**
   * Enqueues an asynchronous Whisper transcription job from a multipart
   * audio/video upload (written to an isolated per-user temp dir).
   */
  server.post(
    "/ai/transcribe",
    { preHandler: [requireAuth, requireTranscriptionEntitlement] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      if (!request.isMultipart()) {
        return reply.code(400).send({
          success: false,
          error: "Multipart audio/video file upload is required.",
        });
      }

      let tempWorkDir: string | undefined;

      try {
        const data = await request.file();
        if (!data) {
          return reply
            .code(400)
            .send({ success: false, error: "No media file uploaded." });
        }

        const rawFilename = data.filename || "";
        const mimetype = (data.mimetype || "").toLowerCase().trim();
        const ext = normalizeExtension(rawFilename);

        if (
          !AUDIO_VIDEO_EXTENSIONS.has(ext) ||
          !isAllowedExtensionAndMime(rawFilename, mimetype)
        ) {
          data.file.resume();
          return reply.code(400).send({
            success: false,
            error: `Unsupported audio/video file: ${safeDisplayName(rawFilename)}`,
          });
        }

        tempWorkDir = await createUserTempDir(user.id, "transcribe");
        const tempFilePath = path.join(
          tempWorkDir,
          `source-${crypto.randomBytes(12).toString("hex")}${ext}`,
        );

        await pipeline(
          data.file,
          createWriteStream(tempFilePath, { flags: "wx", mode: 0o600 }),
        );

        if (data.file.truncated) {
          await removeDirectory(tempWorkDir);
          return reply.code(413).send({
            success: false,
            error: "Media file exceeds maximum allowed size.",
          });
        }

        const headerBytes = await readMagicHeader(tempFilePath, 16);
        if (!hasValidMagicSignature(headerBytes, rawFilename, mimetype)) {
          await removeDirectory(tempWorkDir);
          return reply.code(400).send({
            success: false,
            error: "File signature does not match its declared media type.",
          });
        }

        const rawLanguageField = (
          data.fields?.language as { value?: unknown } | undefined
        )?.value;
        const language =
          typeof rawLanguageField === "string" && rawLanguageField.trim()
            ? rawLanguageField.trim()
            : undefined;

        if (language && !/^[a-z]{2}(-[A-Z]{2})?$/.test(language)) {
          await removeDirectory(tempWorkDir);
          return reply.code(400).send({
            success: false,
            error: "Use an ISO-639-1 language code (e.g. 'en').",
          });
        }

        const jobId = await enqueueTranscriptionJob({
          userId: user.id,
          tempFilePath,
          tempWorkDir,
          language,
        });

        // Worker now owns cleanup of `tempWorkDir`.
        tempWorkDir = undefined;

        return reply.code(202).send({
          success: true,
          jobId,
          queue: "transcription",
          status: "queued",
        });
      } catch (err) {
        await removeDirectory(tempWorkDir);
        console.error("[route:transcribe] multipart enqueue failed:", {
          message: err instanceof Error ? err.message : "Unknown error",
        });
        return reply.code(500).send({
          success: false,
          error: "Unable to queue transcription job.",
        });
      }
    },
  );

  /**
   * Enqueues an asynchronous social post generation job with entitlement checks,
   * idempotency protection, and atomic 1-credit reservation.
   */
  server.post(
    "/ai/generate",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const parsed = generationPayloadSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          error:
            parsed.error.issues[0]?.message || "Invalid generation request.",
        });
      }

      const rawIdemHeader = request.headers["idempotency-key"];
      const rawIdemBody = (request.body as { idempotencyKey?: unknown } | null)
        ?.idempotencyKey;
      const candidateKey =
        typeof rawIdemHeader === "string"
          ? rawIdemHeader
          : typeof rawIdemBody === "string"
            ? rawIdemBody
            : undefined;

      let idempotencyKey: string | undefined;
      if (candidateKey !== undefined) {
        const parsedKey = idempotencyKeySchema.safeParse(candidateKey);
        if (!parsedKey.success) {
          return reply.code(400).send({
            success: false,
            error:
              parsedKey.error.issues[0]?.message || "Invalid idempotency key.",
          });
        }
        idempotencyKey = parsedKey.data;
      }

      try {
        const result =
          await generationOrchestrator.enqueueRepurposingGeneration({
            userId: user.id,
            payload: parsed.data,
            idempotencyKey,
          });

        request.log.info(
          {
            userId: user.id,
            jobId: result.jobId,
            reused: result.reused,
            creditReserved: result.creditReserved,
          },
          "generation job queued",
        );

        return reply.code(202).send({
          success: true,
          ...result,
        });
      } catch (err) {
        if (err instanceof EntitlementError) {
          request.log.warn(
            { userId: user.id, code: err.code },
            "generation blocked by entitlement policy",
          );
          return reply.code(err.statusCode).send({
            success: false,
            error: err.message,
            code: err.code,
            ...(err.details ? { details: err.details } : {}),
          });
        }
        throw err;
      }
    },
  );

  /**
   * Polls BullMQ job status strictly scoped to the authenticated owner.
   */
  server.get(
    "/ai/jobs/:queueType/:jobId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const params = request.params as { queueType?: string; jobId?: string };
      const parsedQueue = queueParamSchema.safeParse(params.queueType);
      const parsedJobId = jobIdSchema.safeParse(params.jobId);

      if (!parsedQueue.success || !parsedJobId.success) {
        return reply.code(400).send({
          success: false,
          error: "Invalid job lookup parameters.",
        });
      }

      const jobStatus = await getOwnedAiJobStatus(
        parsedQueue.data,
        parsedJobId.data,
        user.id,
      );

      if (!jobStatus) {
        return reply.code(404).send({
          success: false,
          error: "Job not found or has expired.",
        });
      }

      return reply.send({
        success: true,
        ...jobStatus,
      });
    },
  );
}
