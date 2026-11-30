import Redis, { type RedisOptions } from "ioredis";
import { env } from "../config/env";

export type RedisConnectionRole = "queue" | "worker";

const QUIT_TIMEOUT_MS = 2_000;
const trackedConnections = new Set<Redis>();

/**
 * Builds role-aware ioredis options for both local Memurai (redis://localhost:6379)
 * and remote TLS Redis providers (rediss://...).
 */
function buildRedisOptions(
  redisUrl: string,
  role: RedisConnectionRole,
): RedisOptions {
  const parsed = new URL(redisUrl);
  const isLoopback =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  const isTls = parsed.protocol === "rediss:";

  return {
    // BullMQ requires maxRetriesPerRequest: null on workers (which duplicate into
    // a blocking connection), while queue producers fail fast so HTTP routes do not hang.
    maxRetriesPerRequest: role === "worker" ? null : 3,
    enableReadyCheck: true,
    connectTimeout: 10_000,
    // Windows resolves "localhost" to ::1 before 127.0.0.1, whereas Memurai
    // commonly listens on IPv4 only. Force IPv4 for loopback hosts only.
    ...(isLoopback ? { family: 4 } : {}),
    ...(isTls ? { tls: { servername: parsed.hostname } } : {}),
    retryStrategy(times) {
      return Math.min(times * 200, 5_000);
    },
  };
}

/**
 * Creates a dedicated Redis connection configured for BullMQ queues or workers.
 * BullMQ workers execute blocking commands, so queues and workers should not
 * share a single connection instance.
 */
export function createRedisConnection(
  label: string,
  role: RedisConnectionRole = "worker",
): Redis {
  const client = new Redis(env.redisUrl, buildRedisOptions(env.redisUrl, role));

  client.on("error", (err) => {
    // Log sanitized message only; Redis URLs can embed credentials.
    console.error(`[redis:${label}] connection error:`, err.message);
  });

  client.once("end", () => {
    trackedConnections.delete(client);
  });

  trackedConnections.add(client);
  return client;
}

/** Gracefully closes a single ioredis client without hanging on offline sockets. */
async function closeClientSafely(client: Redis): Promise<void> {
  if (client.status === "end") return;

  // Never send QUIT to a socket that is not connected/ready; disconnect immediately
  // so reconnecting or lazy ("wait") clients do not stall shutdown.
  if (client.status !== "ready" && client.status !== "connect") {
    client.disconnect();
    return;
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    // `client.quit()` resolves on the Redis OK reply before the socket emits "end".
    // Waiting for "end" guarantees the TCP handle is closed before shutdown exits.
    const ended = new Promise<void>((resolve) => {
      if (client.status === "end") {
        resolve();
        return;
      }
      client.once("end", () => resolve());
    });

    await Promise.race([
      Promise.all([client.quit(), ended]),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Redis quit timed out")),
          QUIT_TIMEOUT_MS,
        );
        timer.unref();
      }),
    ]);
  } catch {
    client.disconnect();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Gracefully closes all tracked Redis connections during server shutdown. */
export async function closeRedisConnections(): Promise<void> {
  const clients = Array.from(trackedConnections);
  trackedConnections.clear();

  await Promise.allSettled(clients.map(closeClientSafely));
}
