import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { preParsingHookHandler } from "fastify";
import { Transform } from "node:stream";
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
import {
  PlatformValidationError,
  createPostInputSchema,
  updatePostInputSchema,
} from "../services/publishing/platform-options";
import {
  PublishingMediaError,
  publishingMediaService,
} from "../services/publishing/media.service";
import {
  PublishingServiceError,
  publishingService,
} from "../services/publishing/post.service";
import {
  WorkspaceManagementError,
  workspaceManagementService,
} from "../services/publishing/workspace.service";
import { commentsService } from "../services/publishing/comments.service";
import {
  WebhookVerificationError,
  webhookService,
} from "../services/publishing/webhook.service";

type RawBodyRequest = FastifyRequest & { rawBody?: Buffer };

const captureWebhookRawBody: preParsingHookHandler = async (
  request,
  _reply,
  payload,
) => {
  const chunks: Buffer[] = [];
  const transform = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback(null, chunk);
    },
    flush(callback) {
      (request as RawBodyRequest).rawBody = Buffer.concat(chunks);
      callback();
    },
  });
  return payload.pipe(transform);
};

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
  console.error("[postproxy:route:error]", error);
  if (
    error instanceof EntitlementError ||
    error instanceof PostproxyServiceError ||
    error instanceof PostproxySecurityError ||
    error instanceof PublishingServiceError ||
    error instanceof PublishingMediaError ||
    error instanceof WorkspaceManagementError ||
    error instanceof WebhookVerificationError
  ) {
    return reply.code(error.statusCode).send({
      success: false,
      error: error.message,
      code: error.code,
      ...(error instanceof PostproxyServiceError && error.details
        ? { details: error.details }
        : {}),
      ...(error instanceof EntitlementError && error.details
        ? { details: error.details }
        : {}),
    });
  }

  if (error instanceof PlatformValidationError) {
    return reply.code(400).send({
      success: false,
      error: error.message,
      code: "invalid_platform_options",
    });
  }

  if (error instanceof z.ZodError) {
    return reply.code(400).send({
      success: false,
      error: error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; "),
      code: "invalid_input",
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
  server.post(
    "/api/webhooks/postproxy",
    { preParsing: captureWebhookRawBody },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const rawBody = (request as RawBodyRequest).rawBody;
      if (!rawBody) {
        return reply.code(400).send({
          success: false,
          error: "Webhook request body is missing.",
        });
      }
      const header = (name: string) => {
        const value = request.headers[name];
        return Array.isArray(value) ? value[0] : value;
      };
      try {
        const result = await webhookService.receive(
          rawBody,
          header("x-postproxy-signature"),
          header("x-postproxy-delivery"),
          header("x-postproxy-event"),
          request.body,
        );
        return reply.send({ success: true, ...result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/webhook",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      try {
        const webhook = await webhookService.registerEndpoint(
          user.id,
          workspaceId,
        );
        return reply.code(webhook.registered ? 201 : 200).send({
          success: true,
          webhook,
          note: "This Postproxy webhook endpoint is shared across workspaces. Its signing secret is stored encrypted by the backend.",
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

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
      try {
        const workspace = await postproxyConnectionService.createWorkspace(
          user.id,
          parsed.name,
        );
        const { workspace: linkedWorkspace } =
          await postproxyConnectionService.ensureProfileGroup(user.id, workspace.id);
        return reply.code(201).send({ success: true, workspace: linkedWorkspace });
      } catch (error) {
        return sendRouteError(reply, error);
      }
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
   * Updates a workspace's display name.
   */
  server.patch(
    "/api/workspaces/:workspaceId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      try {
        const { workspaceId } = workspaceParamsSchema.parse(request.params);
        const body = createWorkspaceBodySchema.parse(request.body);
        const workspace =
          await workspaceManagementService.updateWorkspaceName(
          user.id,
          workspaceId,
          body.name,
        );
        return reply.send({ success: true, workspace });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    "/api/workspaces/:workspaceId/members",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      try {
        const result = await workspaceManagementService.listMembers(
          user.id,
          workspaceId,
        );
        return reply.send({ success: true, ...result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/members",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      const body = z
        .object({
          email: z.string().trim().email().max(254),
          role: z.enum(["admin", "editor", "publisher"]),
        })
        .strict()
        .parse(request.body);
      try {
        const result = await workspaceManagementService.inviteMember(
          user.id,
          workspaceId,
          body.email,
          body.role,
        );
        return reply.code(201).send({ success: true, ...result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.patch(
    "/api/workspaces/:workspaceId/members/:memberId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, memberId: uuidSchema })
        .parse(request.params);
      const body = z
        .object({ role: z.enum(["admin", "editor", "publisher"]) })
        .strict()
        .parse(request.body);
      try {
        const result = await workspaceManagementService.updateMemberRole(
          user.id,
          params.workspaceId,
          params.memberId,
          body.role,
        );
        return reply.send({ success: true, ...result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.delete(
    "/api/workspaces/:workspaceId/members/:memberId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, memberId: uuidSchema })
        .parse(request.params);
      try {
        await workspaceManagementService.removeMember(
          user.id,
          params.workspaceId,
          params.memberId,
        );
        return reply.send({ success: true });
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
        return reply.send({ success: true, ...result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/media",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      try {
        let uploaded:
          | { filename: string; contentType: string; body: Buffer }
          | undefined;
        for await (const part of request.parts()) {
          if (part.type !== "file") continue;
          if (uploaded) {
            part.file.resume();
            return reply.code(400).send({
              success: false,
              error: "Upload one media file per request.",
              code: "multiple_media_files",
            });
          }
          const body = await part.toBuffer();
          if (part.file.truncated) {
            return reply.code(413).send({
              success: false,
              error: "Media files cannot exceed 100 MB.",
              code: "media_too_large",
            });
          }
          uploaded = {
            filename: part.filename,
            contentType: part.mimetype,
            body,
          };
        }
        if (!uploaded) {
          return reply.code(400).send({
            success: false,
            error: "Select a media file to upload.",
            code: "media_required",
          });
        }
        const media = await publishingMediaService.upload(
          user.id,
          workspaceId,
          uploaded,
        );
        return reply.code(201).send({ success: true, media });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    "/api/workspaces/:workspaceId/posts",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      const query = z
        .object({
          status: z
            .enum([
              "draft",
              "scheduled",
              "processing",
              "processed",
              "published",
              "failed",
              "partial_failed",
              "cancelled",
            ])
            .optional(),
          page: z.coerce.number().int().min(1).default(1),
          perPage: z.coerce.number().int().min(1).max(100).default(25),
        })
        .parse(request.query ?? {});
      try {
        const result = await publishingService.list(user.id, workspaceId, query);
        return reply.send({ success: true, ...result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/posts",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const { workspaceId } = workspaceParamsSchema.parse(request.params);
      const input = createPostInputSchema.parse(request.body);
      try {
        const result = await publishingService.create(user.id, workspaceId, input);
        const failed = result.outcomes.filter((outcome) => !outcome.success);
        const statusCode =
          failed.length === result.outcomes.length
            ? 502
            : failed.length > 0
              ? 207
              : 201;
        return reply.code(statusCode).send({
          success: failed.length === 0,
          ...(failed.length > 0
            ? {
                error: `${failed.length} of ${result.outcomes.length} targets could not be submitted.`,
              }
            : {}),
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    "/api/workspaces/:workspaceId/posts/:postId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, postId: uuidSchema })
        .parse(request.params);
      try {
        const bundle = await publishingService.get(
          user.id,
          params.workspaceId,
          params.postId,
        );
        return reply.send({ success: true, ...bundle });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.patch(
    "/api/workspaces/:workspaceId/posts/:postId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, postId: uuidSchema })
        .parse(request.params);
      const input = updatePostInputSchema.parse(request.body);
      try {
        const result = await publishingService.update(
          user.id,
          params.workspaceId,
          params.postId,
          input,
        );
        const failed = result.outcomes.filter((outcome) => !outcome.success);
        return reply.code(failed.length > 0 ? 207 : 200).send({
          success: failed.length === 0,
          ...(failed.length > 0
            ? {
                error: `${failed.length} of ${result.outcomes.length} targets could not be updated.`,
              }
            : {}),
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/posts/:postId/publish",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, postId: uuidSchema })
        .parse(request.params);
      try {
        const result = await publishingService.publish(
          user.id,
          params.workspaceId,
          params.postId,
        );
        const failed = result.outcomes.filter((outcome) => !outcome.success);
        return reply.code(failed.length > 0 ? 207 : 200).send({
          success: failed.length === 0,
          ...(failed.length > 0
            ? {
                error: `${failed.length} of ${result.outcomes.length} targets could not be published.`,
              }
            : {}),
          ...result,
        });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/posts/:postId/cancel",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, postId: uuidSchema })
        .parse(request.params);
      try {
        const bundle = await publishingService.cancel(
          user.id,
          params.workspaceId,
          params.postId,
        );
        return reply.send({ success: true, ...bundle });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.delete(
    "/api/workspaces/:workspaceId/posts/:postId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, postId: uuidSchema })
        .parse(request.params);
      const query = z
        .object({ deleteOnPlatform: z.coerce.boolean().default(false) })
        .parse(request.query ?? {});
      try {
        await publishingService.remove(
          user.id,
          params.workspaceId,
          params.postId,
          query.deleteOnPlatform,
        );
        return reply.send({ success: true });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    "/api/workspaces/:workspaceId/posts/:postId/targets/:targetId/comments",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({
          workspaceId: uuidSchema,
          postId: uuidSchema,
          targetId: uuidSchema,
        })
        .parse(request.params);
      const query = z
        .object({
          page: z.coerce.number().int().min(1).default(1),
          perPage: z.coerce.number().int().min(1).max(100).default(20),
          from: z.string().datetime({ offset: true }).optional(),
          to: z.string().datetime({ offset: true }).optional(),
        })
        .parse(request.query ?? {});
      try {
        const result = await commentsService.listPostComments(
          user.id,
          params.workspaceId,
          params.postId,
          params.targetId,
          query,
        );
        return reply.send({ success: true, comments: result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/posts/:postId/targets/:targetId/comments",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({
          workspaceId: uuidSchema,
          postId: uuidSchema,
          targetId: uuidSchema,
        })
        .parse(request.params);
      const body = z
        .object({
          body: z.string().trim().min(1).max(10_000),
          parentId: z.string().optional(),
        })
        .strict()
        .parse(request.body);
      try {
        const comment = await commentsService.createPostComment(
          user.id,
          params.workspaceId,
          params.postId,
          params.targetId,
          body.body,
          body.parentId,
        );
        return reply.code(202).send({ success: true, comment });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/posts/:postId/targets/:targetId/comments/:commentId/actions",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({
          workspaceId: uuidSchema,
          postId: uuidSchema,
          targetId: uuidSchema,
          commentId: z.string().trim().min(1).max(256),
        })
        .parse(request.params);
      const body = z
        .object({
          action: z.enum([
            "edit",
            "delete",
            "hide",
            "unhide",
            "like",
            "unlike",
            "pin",
            "unpin",
          ]),
          body: z.string().trim().min(1).max(10_000).optional(),
        })
        .strict()
        .refine(
          (value) => value.action !== "edit" || value.body !== undefined,
          "body is required to edit a comment.",
        )
        .parse(request.body);
      try {
        const result = await commentsService.actOnPostComment(
          user.id,
          params.workspaceId,
          params.postId,
          params.targetId,
          params.commentId,
          body.action,
          body.body,
        );
        return reply.code(202).send({ success: true, result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    "/api/workspaces/:workspaceId/social-accounts/:accountId/comments",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, accountId: uuidSchema })
        .parse(request.params);
      const query = z
        .object({
          placementId: uuidSchema.optional(),
          page: z.coerce.number().int().min(1).default(1),
          perPage: z.coerce.number().int().min(1).max(100).default(20),
        })
        .parse(request.query ?? {});
      try {
        const comments = await commentsService.listProfileComments(
          user.id,
          params.workspaceId,
          params.accountId,
          query.placementId,
          query,
        );
        return reply.send({ success: true, comments });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    "/api/workspaces/:workspaceId/social-accounts/:accountId/comments",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({ workspaceId: uuidSchema, accountId: uuidSchema })
        .parse(request.params);
      const body = z
        .object({
          body: z.string().trim().min(1).max(10_000),
          parentId: z.string().trim().min(1).max(256),
        })
        .strict()
        .parse(request.body);
      try {
        const comment = await commentsService.replyProfileComment(
          user.id,
          params.workspaceId,
          params.accountId,
          body.body,
          body.parentId,
        );
        return reply.code(202).send({ success: true, comment });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.delete(
    "/api/workspaces/:workspaceId/social-accounts/:accountId/comments/:commentId",
    { preHandler: requireAuth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user;
      if (!user?.id) {
        return reply.code(401).send({ success: false, error: "Unauthorized." });
      }
      const params = z
        .object({
          workspaceId: uuidSchema,
          accountId: uuidSchema,
          commentId: z.string().trim().min(1).max(256),
        })
        .parse(request.params);
      try {
        const result = await commentsService.deleteProfileComment(
          user.id,
          params.workspaceId,
          params.accountId,
          params.commentId,
        );
        return reply.code(202).send({ success: true, result });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );
}
