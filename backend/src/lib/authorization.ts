import type { User } from "@supabase/supabase-js";
import type { FastifyReply, FastifyRequest } from "fastify";
import { supabase } from "./supabase";

declare module "fastify" {
  interface FastifyRequest {
    user?: User;
  }
}

/**
 * Verifies the Bearer JWT via Supabase Auth and returns the authenticated user,
 * or sends a 401 response and returns `null`.
 */
export async function verifiedUser(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<User | null> {
  try {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      reply.code(401).send({ success: false, error: "Missing auth token." });
      return null;
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      reply.code(401).send({ success: false, error: "Missing auth token." });
      return null;
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      reply.code(401).send({ success: false, error: "Unauthorized." });
      return null;
    }

    return user;
  } catch {
    // Never forward Supabase internals or token parsing details to the caller.
    reply.code(401).send({ success: false, error: "Unauthorized." });
    return null;
  }
}

/**
 * Fastify preHandler hook that guarantees `request.user` is populated before
 * any protected route handler executes.
 */
export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const user = await verifiedUser(request, reply);
  if (!user) return;
  request.user = user;
}
