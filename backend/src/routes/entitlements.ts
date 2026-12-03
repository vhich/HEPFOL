import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireAuth } from "../lib/authorization";
import { attachUserEntitlements } from "../policies/entitlement.policy";
import { userEntitlementResponseSchema } from "../schemas/entitlement.schema";

export async function entitlementRoutes(server: FastifyInstance) {
  /**
   * Returns the authenticated user's current plan, credit balance, feature flags,
   * social account quota usage, and available launch plans / credit packs.
   */
  server.get(
    "/api/me/entitlements",
    { preHandler: [requireAuth, attachUserEntitlements] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.entitlements) {
        return reply.code(403).send({
          success: false,
          error: "Entitlements unavailable.",
        });
      }

      const payload = userEntitlementResponseSchema.parse(request.entitlements);
      return reply.send({
        success: true,
        entitlements: payload,
      });
    },
  );
}
