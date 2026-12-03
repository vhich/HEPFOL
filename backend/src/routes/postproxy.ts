import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireAuth } from "../lib/authorization";
import { uuidSchema } from "../lib/mediaValidation";
import {
  INSTAGRAM_ONBOARDING_MODES,
  PostproxyApiError,
  postproxyPlatformSchema,
} from "../lib/postproxy";
import { EntitlementError } from "../schemas/entitlement.schema";
import {
  PostproxyServiceError,
  postproxyConnectionService,
} from "../services/postproxy/connection.service";
import { PostproxySecurityError } from "../services/postproxy/security";

const workspaceParamsSchema = z.object({
  workspaceId: uuidSchema,
});

const accountParamsSchema = z.object({
  workspaceId: uuidSchema,
  accountId: uuidSchema,
});

const createWorkspaceBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Workspace name is required.")
    .max(80, "Workspace name must be at most 80 characters."),
});

const startConnectionBodySchema = z.object({
  platform: postproxyPlatformSchema,
  onboarding: z.enum(INSTAGRAM_ONBOARDING_MODES).optional(),
  returnOrigin: z.string().trim().optional(),
  returnPath: z.string().trim().optional(),
});

const callbackQuerySchema = z
  .object({
    state: z.string().optional(),
    id: z.string().optional(),
    platform_id: z.string().optional(),
    failure: z.string().optional(),
    error_code: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

function sendRouteError(reply: FastifyReply, error: unknown) {
  if (
    error instanceof EntitlementError ||
    error instanceof PostproxyServiceError ||
    error instanceof PostproxySecurityError
  ) {
    return reply.code(error.statusCode).send({
      success: false,
      error: error.message,
      code: error.code,
      ...(error instanceof EntitlementError && error.details
        ? { details: error.details }
        : {}),
    });
  }

  if (error instanceof PostproxyApiError) {
    const httpStatus = error.status >= 400 && error.status < 500 ? error.status : 502;
    return reply.code(httpStatus).send({
      success: false,
      error: error.userMessage,
      code: error.code,
    });
  }

  throw error;
}

export async function postproxyRoutes(server: FastifyInstance) {
  /**
   * Lists the authenticated user's workspaces (provisioning a default one if none exist).
   */
  server.get(
    "/api/workspaces",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const workspaces =
        await postproxyConnectionService.listOrCreateDefaultWorkspace(user.id);

      return reply.send({
        success: true,
        workspaces,
      });
    },
  );

  /**
   * Creates a new workspace owned by the authenticated user.
   */
  server.post(
    "/api/workspaces",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const parsed = createWorkspaceBodySchema.parse(request.body);
      const workspace = await postproxyConnectionService.createWorkspace(
        user.id,
        parsed.name,
      );

      return reply.code(201).send({
        success: true,
        workspace,
      });
    },
  );

  /**
   * Starts a Postproxy OAuth connection for an owned workspace and returns the OAuth URL.
   */
  server.post(
    "/api/workspaces/:workspaceId/social-accounts/connect",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      const body = startConnectionBodySchema.parse(request.body);

      try {
        const result = await postproxyConnectionService.startSocialConnection(
          user.id,
          workspaceId,
          body.platform,
          {
            onboarding: body.onboarding,
            returnOrigin: body.returnOrigin,
            returnPath: body.returnPath,
          },
        );

        return reply.send({
          success: true,
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  /**
   * Browser OAuth callback endpoint invoked by Postproxy after authorization.
   * Authenticates via signed + Redis-backed single-use `state` token and redirects
   * back to the whitelisted frontend accounts page.
   */
  server.get(
    "/api/postproxy/callback",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = callbackQuerySchema.parse(request.query ?? {});
      const result = await postproxyConnectionService.handleOAuthCallback(query);
      return reply.redirect(result.redirectUrl, 302);
    },
  );

  /**
   * Lists connected social accounts and their placements for an owned workspace.
   */
  server.get(
    "/api/workspaces/:workspaceId/social-accounts",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const { workspaceId } = workspaceParamsSchema.parse(request.params);

      try {
        const result = await postproxyConnectionService.listConnectedAccounts(
          user.id,
          workspaceId,
        );
        return reply.send({
          success: true,
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  /**
   * On-demand sync of Postproxy profile statuses and placements for a workspace.
   */
  server.post(
    "/api/workspaces/:workspaceId/social-accounts/sync",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const { workspaceId } = workspaceParamsSchema.parse(request.params);

      try {
        const result =
          await postproxyConnectionService.syncWorkspaceConnections(
            user.id,
            workspaceId,
          );
        return reply.send({
          success: true,
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  /**
   * Disconnects a connected social account in Postproxy and removes local records.
   */
  server.delete(
    "/api/workspaces/:workspaceId/social-accounts/:accountId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }

      const { workspaceId, accountId } = accountParamsSchema.parse(
        request.params,
      );

      try {
        const result = await postproxyConnectionService.disconnectAccount(
          user.id,
          workspaceId,
          accountId,
        );
        return reply.send({
          success: true,
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );
}
