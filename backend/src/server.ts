import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import Fastify from "fastify";
import { ZodError } from "zod";
import { env } from "./config/env";
import {
  MAX_DURATION_SECONDS,
  MAX_FILES_PER_REQUEST,
  MAX_FILE_SIZE_BYTES,
} from "./lib/mediaValidation";
import { closeRedisConnections } from "./lib/redis";
import { closeAiQueues } from "./queues/ai.queue";
import { aiRoutes } from "./routes/ai";
import { entitlementRoutes } from "./routes/entitlements";
import { postproxyRoutes } from "./routes/postproxy";
import { uploadRoutes } from "./routes/upload";
import { EntitlementError } from "./schemas/entitlement.schema";
import { stopUploadJobCleanup } from "./services/upload-background.service";
import { startAiWorkers, stopAiWorkers } from "./workers/ai.worker";

export const MAX_DURATION = MAX_DURATION_SECONDS;

const server = Fastify({
  logger: true,
});

await server.register(cors, {
  origin: env.corsOrigins,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
});

await server.register(multipart, {
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_REQUEST,
  },
});

server.setErrorHandler((error, _request, reply) => {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      success: false,
      error: error.issues[0]?.message || "Invalid request payload.",
    });
  }

  if (error instanceof EntitlementError) {
    return reply.code(error.statusCode).send({
      success: false,
      error: error.message,
      code: error.code,
      ...(error.details ? { details: error.details } : {}),
    });
  }

  const fastifyErr = error as { statusCode?: number; code?: string };
  if (fastifyErr.code === "FST_REQ_FILE_TOO_LARGE") {
    return reply.code(413).send({
      success: false,
      error: "Uploaded file exceeds maximum allowed size.",
    });
  }

  if (fastifyErr.statusCode && fastifyErr.statusCode < 500) {
    return reply.code(fastifyErr.statusCode).send({
      success: false,
      error: "Invalid request.",
    });
  }

  server.log.error(error);
  return reply.code(500).send({
    success: false,
    error: "Internal server error.",
  });
});

server.get("/health", async () => {
  return { status: "ok", service: "hepfol-backend" };
});

server.server.timeout = 600_000;
server.server.keepAliveTimeout = 65_000;
server.server.headersTimeout = 66_000;

await server.register(uploadRoutes);
await server.register(aiRoutes);
await server.register(postproxyRoutes);
await server.register(entitlementRoutes);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;

  server.log.info(`Received ${signal}, shutting down gracefully...`);
  stopUploadJobCleanup();

  // Close in dependency order: stop HTTP ingress first, drain active BullMQ
  // jobs next, close queues, and finally close tracked Redis clients.
  await Promise.allSettled([server.close()]);
  await Promise.allSettled([stopAiWorkers()]);
  await Promise.allSettled([closeAiQueues()]);
  await closeRedisConnections();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

const start = async () => {
  try {
    startAiWorkers();
    await server.listen({ port: env.port, host: "0.0.0.0" });
    console.log(`Hepfol backend running at http://localhost:${env.port}`);
  } catch (err) {
    server.log.error(err);
    await Promise.allSettled([stopAiWorkers(), closeAiQueues(), closeRedisConnections()]);
    process.exit(1);
  }
};

start();
