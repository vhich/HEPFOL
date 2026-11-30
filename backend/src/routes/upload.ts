import "@fastify/multipart";
import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireAuth } from "../lib/authorization";
import {
  hasValidMagicSignature,
  IMAGE_EXTENSIONS,
  isAllowedExtensionAndMime,
  jobIdSchema,
  MAX_FILES_PER_REQUEST,
  normalizeExtension,
  safeDisplayName,
} from "../lib/mediaValidation";
import {
  createUploadJob,
  getUploadJob,
  processUploadJob,
} from "../services/upload-background.service";
import {
  createUserTempDir,
  readMagicHeader,
  removeDirectory,
} from "../services/upload/file-utils";

export const FILE_UPLOAD_LIMIT = MAX_FILES_PER_REQUEST;

export async function uploadRoutes(server: FastifyInstance) {
  server.post(
    "/upload",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({
          success: false,
          error: "Unauthorized.",
        });
      }

      const createdTempDirs: string[] = [];

      try {
        const files: Array<{
          tempUploadPath: string;
          tempDir: string;
          originalFilename: string;
          extension: string;
          mimetype: string;
        }> = [];

        for await (const data of request.files()) {
          if (files.length >= FILE_UPLOAD_LIMIT) {
            data.file.resume();
            await Promise.all(createdTempDirs.map(removeDirectory));
            return reply.code(400).send({
              success: false,
              error: `Cannot upload more than ${FILE_UPLOAD_LIMIT} files per request.`,
            });
          }

          const rawFilename = data.filename || "";
          const mimetype = (data.mimetype || "").toLowerCase().trim();
          const ext = normalizeExtension(rawFilename);

          if (!isAllowedExtensionAndMime(rawFilename, mimetype)) {
            data.file.resume();
            await Promise.all(createdTempDirs.map(removeDirectory));
            return reply.code(400).send({
              success: false,
              error: `Unsupported file type: ${safeDisplayName(rawFilename)}`,
            });
          }

          // Isolate each uploaded file in a user-scoped temporary directory.
          const tempDir = await createUserTempDir(user.id, "upload");
          createdTempDirs.push(tempDir);

          const tempId = crypto.randomBytes(16).toString("hex");
          const tempUploadPath = path.join(tempDir, `media-${tempId}${ext}`);

          await pipeline(
            data.file,
            createWriteStream(tempUploadPath, {
              flags: "wx",
              mode: 0o600,
            }),
          );

          if (data.file.truncated) {
            await Promise.all(createdTempDirs.map(removeDirectory));
            return reply.code(413).send({
              success: false,
              error: `File is too large: ${safeDisplayName(rawFilename)}`,
            });
          }

          // Verify magic bytes on disk to prevent spoofed file extensions.
          const headerBytes = await readMagicHeader(tempUploadPath, 16);
          if (!hasValidMagicSignature(headerBytes, rawFilename, mimetype)) {
            await Promise.all(createdTempDirs.map(removeDirectory));
            return reply.code(400).send({
              success: false,
              error: `File content does not match its declared type: ${safeDisplayName(rawFilename)}`,
            });
          }

          files.push({
            tempUploadPath,
            tempDir,
            originalFilename: safeDisplayName(rawFilename),
            extension: ext,
            mimetype,
          });
        }

        if (files.length === 0) {
          return reply.code(400).send({
            success: false,
            error: "No file uploaded.",
          });
        }

        /*
         * MULTI-UPLOAD RULE
         * 1 file  -> any allowed media/document type
         * 2+ files -> every file must be an image (up to FILE_UPLOAD_LIMIT)
         */
        if (files.length > 1) {
          const allImages = files.every((file) =>
            IMAGE_EXTENSIONS.has(file.extension),
          );

          if (!allImages) {
            await Promise.all(createdTempDirs.map(removeDirectory));
            return reply.code(400).send({
              success: false,
              error: "Upload non-image files individually.",
            });
          }
        }

        // Hand off ownership of temp directories to individual background jobs.
        const jobs = [];
        for (const file of files) {
          const jobId = createUploadJob({
            userId: user.id,
            tempUploadPath: file.tempUploadPath,
            originalFilename: file.originalFilename,
            extension: file.extension,
            mimetype: file.mimetype,
          });

          jobs.push({
            jobId,
            filename: file.originalFilename,
          });

          void processUploadJob(jobId).catch(() => {});
        }

        createdTempDirs.length = 0;

        return reply.code(202).send({
          success: true,
          count: jobs.length,
          jobs,
          status: "uploaded",
        });
      } catch (error) {
        console.error("Upload failed:", {
          message: error instanceof Error ? error.message : "Unknown error",
        });

        await Promise.all(createdTempDirs.map(removeDirectory));

        return reply.code(500).send({
          success: false,
          error: "Upload could not be processed.",
        });
      }
    },
  );

  server.get(
    "/upload-status/:jobId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({
          success: false,
          error: "Unauthorized.",
        });
      }

      const { jobId } = request.params as { jobId: string };
      const parsedJobId = jobIdSchema.safeParse(jobId);

      if (!parsedJobId.success) {
        return reply.code(400).send({
          success: false,
          error: "Invalid job ID.",
        });
      }

      const job = getUploadJob(parsedJobId.data);

      // Do not reveal whether another user's job exists.
      if (!job || job.userId !== user.id) {
        return reply.code(404).send({
          success: false,
          error: "Job not found or has expired.",
        });
      }

      const { userId: _userId, ...publicJob } = job;

      return reply.send({
        success: true,
        ...publicJob,
      });
    },
  );
}
