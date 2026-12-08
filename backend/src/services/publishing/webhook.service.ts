import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "../../config/env";
import type { PostproxyClient } from "../../lib/postproxy";
import { postproxyClient } from "../../lib/postproxy";
import { supabase } from "../../lib/supabase";

type WebhookEnvelope = {
  id: string;
  object: "event";
  type: string;
  created_at?: string;
  data: { object: Record<string, unknown> };
};

type EncryptedWebhookSecret = {
  secret_ciphertext: string;
  secret_iv: string;
  secret_auth_tag: string;
};

const webhookSecretEncryptionKey = createHash("sha256")
  .update(`postproxy-webhook-secret:${env.supabaseServiceKey}`)
  .digest();

export class WebhookVerificationError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "WebhookVerificationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function verifyPostproxyWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader) return false;
  const fields = new Map(
    signatureHeader.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key ?? "", rest.join("=")];
    }),
  );
  const timestamp = fields.get("t");
  const signature = fields.get("v1");
  if (
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    !signature ||
    !/^[a-f0-9]{64}$/i.test(signature)
  ) {
    return false;
  }
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest();
  const provided = Buffer.from(signature, "hex");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function getString(
  value: Record<string, unknown>,
  key: string,
): string | undefined {
  return typeof value[key] === "string" ? (value[key] as string) : undefined;
}

function encryptWebhookSecret(secret: string): EncryptedWebhookSecret {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", webhookSecretEncryptionKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return {
    secret_ciphertext: ciphertext.toString("hex"),
    secret_iv: iv.toString("hex"),
    secret_auth_tag: cipher.getAuthTag().toString("hex"),
  };
}

function decryptWebhookSecret(row: EncryptedWebhookSecret): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    webhookSecretEncryptionKey,
    Buffer.from(row.secret_iv, "hex"),
  );
  decipher.setAuthTag(Buffer.from(row.secret_auth_tag, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(row.secret_ciphertext, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

function providerTargetStatus(
  eventType: string,
  object: Record<string, unknown>,
): string | undefined {
  const explicit = getString(object, "status");
  if (explicit) return explicit;
  switch (eventType) {
    case "platform_post.published":
      return "published";
    case "platform_post.failed":
      return "failed";
    case "platform_post.failed_waiting_for_retry":
      return "failed_waiting_for_retry";
    case "platform_post.edited":
      return "published";
    case "platform_post.edit_failed":
      return "failed";
    default:
      return undefined;
  }
}

export function createWebhookService(
  client: SupabaseClient = supabase,
  secret: string | null = env.postproxyWebhookSecret,
  postproxy: PostproxyClient = postproxyClient,
) {
  async function updatePostStatusForTarget(
    postId: string,
    status: string,
  ): Promise<void> {
    const { data: targetRows, error: targetError } = await client
    .from("publishing_post_targets")
      .select("post_id")
      .eq("postproxy_post_id", postId);
    if (targetError) throw targetError;
    const parentIds = [...new Set((targetRows ?? []).map((row) => row.post_id))];
    for (const localPostId of parentIds) {
      const { error } = await client
        .from("publishing_posts")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", localPostId);
      if (error) throw error;
    }
  }

  async function handleEvent(envelope: WebhookEnvelope): Promise<void> {
    const object = envelope.data.object;
    const now = new Date().toISOString();
    const profileId =
      getString(object, "profile_id") ??
      (isRecord(object.profile) ? getString(object.profile, "id") : undefined) ??
      (envelope.type.startsWith("profile.") ? getString(object, "id") : undefined);

    if (envelope.type === "post.processed") {
      const providerPostId = getString(object, "id");
      if (!providerPostId) return;
      const { error: targetError } = await client
        .from("publishing_post_targets")
        .update({
          status: getString(object, "status") ?? "processed",
          response_payload: object,
          updated_at: now,
        })
        .eq("postproxy_post_id", providerPostId);
      if (targetError) throw targetError;
      await updatePostStatusForTarget(
        providerPostId,
        getString(object, "status") ?? "processed",
      );
      return;
    }

    if (envelope.type.startsWith("platform_post.")) {
      const providerPostId = getString(object, "post_id");
      const status = providerTargetStatus(envelope.type, object);
      if (!providerPostId || !profileId || !status) return;
      const values = {
        status,
        platform_status: status,
        error: getString(object, "error") ?? null,
        permalink: getString(object, "permalink") ?? null,
        postproxy_platform_post_id: getString(object, "id") ?? null,
        response_payload: object,
        updated_at: now,
      };
      const { data: updatedRows, error } = await client
        .from("publishing_post_targets")
        .update(values)
        .eq("postproxy_post_id", providerPostId)
        .eq("postproxy_profile_id", profileId)
        .select("post_id");
      if (error) throw error;
      const parentIds = [...new Set((updatedRows ?? []).map((row) => row.post_id))];
      for (const localPostId of parentIds) {
        const { data: targets, error: targetsError } = await client
          .from("publishing_post_targets")
          .select("status")
          .eq("post_id", localPostId);
        if (targetsError) throw targetsError;
        const statuses = (targets ?? []).map((target) => target.status as string);
        const parentStatus =
          statuses.length > 0 && statuses.every((item) => item === "published")
            ? "published"
            : statuses.some((item) => item === "failed")
              ? "partial_failed"
              : "processing";
        const { error: postError } = await client
          .from("publishing_posts")
          .update({ status: parentStatus, updated_at: now })
          .eq("id", localPostId);
        if (postError) throw postError;
      }
      return;
    }

    if (envelope.type === "media.failed") {
      const providerPostId = getString(object, "post_id") ?? getString(object, "id");
      if (!providerPostId) return;
      const { data: targets, error: targetError } = await client
        .from("publishing_post_targets")
        .update({
          status: "media_processing_failed",
          error: getString(object, "error_message") ?? "Media processing failed.",
          response_payload: object,
          updated_at: now,
        })
        .eq("postproxy_post_id", providerPostId)
        .select("post_id");
      if (targetError) throw targetError;
      for (const localPostId of new Set((targets ?? []).map((target) => target.post_id))) {
        const { error } = await client
          .from("publishing_posts")
          .update({ status: "media_processing_failed", updated_at: now })
          .eq("id", localPostId);
        if (error) throw error;
      }
      return;
    }

    if (
      (envelope.type === "profile.disconnected" ||
        envelope.type === "profile.connected") &&
      profileId
    ) {
      const { error } = await client
        .from("connected_accounts")
        .update({
          status:
            envelope.type === "profile.disconnected"
              ? "disconnected"
              : "active",
          updated_at: now,
        })
        .eq("postproxy_profile_id", profileId);
      if (error) throw error;
      return;
    }

    const placementId =
      getString(object, "placement_id") ??
      (envelope.type.startsWith("placement.") ? getString(object, "id") : undefined);
    if (
      (envelope.type === "placement.orphaned" ||
        envelope.type === "placement.restored") &&
      placementId
    ) {
      const { error } = await client
        .from("placements")
        .update({
          status: envelope.type === "placement.orphaned" ? "orphaned" : "active",
          updated_at: now,
        })
        .eq("postproxy_placement_id", placementId);
      if (error) throw error;
      return;
    }

    if (
      envelope.type.startsWith("comment.") ||
      envelope.type.startsWith("profile_comment.")
    ) {
      const commentId = getString(object, "id");
      if (!commentId || !profileId) return;
      const { data: accounts, error: accountError } = await client
        .from("connected_accounts")
        .select("id,workspace_id")
        .eq("postproxy_profile_id", profileId);
      if (accountError) throw accountError;

      const providerPostId = getString(object, "post_id");
      const { data: targets, error: targetError } = providerPostId
        ? await client
            .from("publishing_post_targets")
            .select("id,post_id,workspace_id,connected_account_id")
            .eq("postproxy_post_id", providerPostId)
            .eq("postproxy_profile_id", profileId)
        : { data: [], error: null };
      if (targetError) throw targetError;
      const workspaceId =
        targets?.[0]?.workspace_id ?? accounts?.[0]?.workspace_id;
      if (!workspaceId) return;
      const account = accounts?.find((row) => row.workspace_id === workspaceId);
      const target = targets?.[0];
      const { error } = await client.from("comments").upsert(
        {
          workspace_id: workspaceId,
          post_id: target?.post_id ?? null,
          post_target_id: target?.id ?? null,
          connected_account_id: account?.id ?? target?.connected_account_id ?? null,
          postproxy_comment_id: commentId,
          postproxy_post_id: providerPostId ?? null,
          postproxy_profile_id: profileId,
          placement_external_id: getString(object, "placement_id") ?? null,
          comment_type: envelope.type.startsWith("profile_comment.")
            ? "profile"
            : "post",
          status: getString(object, "status") ?? envelope.type.split(".").at(-1) ?? "synced",
          body: getString(object, "body") ?? null,
          payload: object,
          updated_at: now,
        },
        { onConflict: "workspace_id,postproxy_comment_id" },
      );
      if (error) throw error;
    }
  }

  return {
    async registerEndpoint(userId: string, workspaceId: string) {
      const { data: workspace, error: workspaceError } = await client
        .from("workspaces")
        .select("id,user_id")
        .eq("id", workspaceId)
        .maybeSingle();
      if (workspaceError) throw workspaceError;
      if (!workspace) {
        throw new WebhookVerificationError(
          "Workspace not found.",
          404,
          "workspace_not_found",
        );
      }

      let role = (workspace as { user_id: string }).user_id === userId
        ? "owner"
        : null;
      if (!role) {
        const { data: member, error: memberError } = await client
          .from("workspace_members")
          .select("role")
          .eq("workspace_id", workspaceId)
          .eq("user_id", userId)
          .eq("status", "active")
          .maybeSingle();
        if (memberError) throw memberError;
        if (member) role = (member as { role: string }).role;
      }
      if (role !== "owner" && role !== "admin") {
        throw new WebhookVerificationError(
          "Only workspace owners and admins can register webhooks.",
          403,
          "insufficient_workspace_role",
        );
      }

      const url = `${env.backendUrl}/api/webhooks/postproxy`;
      if (!url.startsWith("https://")) {
        throw new WebhookVerificationError(
          "Configure BACKEND_URL with a public HTTPS URL before registering a Postproxy webhook.",
          409,
          "https_webhook_url_required",
        );
      }
      const { data: existing, error: existingError } = await client
        .from("webhook_endpoints")
        .select("provider_webhook_id,endpoint_url,enabled")
        .eq("endpoint_url", url)
        .eq("enabled", true)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existing) {
        return {
          id: existing.provider_webhook_id,
          url: existing.endpoint_url,
          enabled: true,
          registered: false,
          secretStored: true,
        };
      }

      const result = await postproxy.createWebhook({
        url,
        events: [
          "post.processed",
          "platform_post.published",
          "platform_post.failed",
          "platform_post.failed_waiting_for_retry",
          "platform_post.edited",
          "platform_post.edit_failed",
          "media.failed",
          "profile.connected",
          "profile.disconnected",
          "placement.orphaned",
          "placement.restored",
          "comment.created",
          "comment.failed",
          "comment.failed_waiting_for_retry",
          "comment.delivery_unconfirmed",
          "comment.edited",
          "comment.edit_failed",
          "profile_comment.created",
          "profile_comment.edited",
          "profile_comment.failed",
          "profile_comment.failed_waiting_for_retry",
          "profile_comment.deleted",
        ],
        description: "Hepfol workspace publishing events",
      });
      const webhookId = getString(result, "id");
      const webhookSecret = getString(result, "secret");
      if (!webhookId || !webhookSecret) {
        throw new Error("Postproxy did not return webhook credentials.");
      }
      const { error: saveError } = await client.from("webhook_endpoints").insert({
        provider_webhook_id: webhookId,
        endpoint_url: url,
        ...encryptWebhookSecret(webhookSecret),
        enabled: true,
      });
      if (saveError) {
        try {
          await postproxy.deleteWebhook(webhookId);
        } catch (cleanupError) {
          throw new AggregateError(
            [saveError, cleanupError],
            "Could not store the webhook secret or remove the untracked Postproxy endpoint.",
          );
        }
        throw saveError;
      }
      return {
        id: webhookId,
        url,
        enabled: true,
        registered: true,
        secretStored: true,
      };
    },

    async receive(
      rawBody: Buffer,
      signatureHeader: string | undefined,
      deliveryHeader: string | undefined,
      eventHeader: string | undefined,
      rawPayload: unknown,
    ): Promise<{ duplicate: boolean }> {
      let signatureValid =
        secret !== null &&
        verifyPostproxyWebhookSignature(rawBody, signatureHeader, secret);
      if (!signatureValid) {
        const { data: storedSecrets, error: secretsError } = await client
          .from("webhook_endpoints")
          .select("secret_ciphertext,secret_iv,secret_auth_tag")
          .eq("enabled", true);
        if (secretsError) throw secretsError;
        if (!secret && !storedSecrets?.length) {
          throw new WebhookVerificationError(
            "Postproxy webhook verification is not configured.",
            503,
            "webhook_secret_missing",
          );
        }
        signatureValid = (storedSecrets ?? []).some((row) =>
          verifyPostproxyWebhookSignature(
            rawBody,
            signatureHeader,
            decryptWebhookSecret(row as EncryptedWebhookSecret),
          ),
        );
      }
      if (!signatureValid) {
        throw new WebhookVerificationError(
          "Invalid webhook signature.",
          401,
          "invalid_webhook_signature",
        );
      }
      if (!isRecord(rawPayload) || !isRecord(rawPayload.data)) {
        throw new WebhookVerificationError(
          "Invalid webhook event payload.",
          400,
          "invalid_webhook_payload",
        );
      }
      const dataObject = rawPayload.data.object;
      if (
        rawPayload.object !== "event" ||
        typeof rawPayload.id !== "string" ||
        typeof rawPayload.type !== "string" ||
        !isRecord(dataObject)
      ) {
        throw new WebhookVerificationError(
          "Invalid webhook event envelope.",
          400,
          "invalid_webhook_payload",
        );
      }
      const envelope = rawPayload as WebhookEnvelope;
      if (
        (deliveryHeader && deliveryHeader !== envelope.id) ||
        (eventHeader && eventHeader !== envelope.type)
      ) {
        throw new WebhookVerificationError(
          "Webhook headers do not match the signed payload.",
          400,
          "webhook_header_mismatch",
        );
      }

      const receivedAt = new Date().toISOString();
      const { error: insertError } = await client
        .from("webhook_events")
        .insert({
          delivery_id: envelope.id,
          event_type: envelope.type,
          event_created_at: envelope.created_at ?? null,
          status: "processing",
          payload: rawPayload,
          attempts: 1,
          received_at: receivedAt,
        });

      if (insertError?.code === "23505") {
        const { data: prior, error: priorError } = await client
          .from("webhook_events")
          .select("status,attempts")
          .eq("delivery_id", envelope.id)
          .maybeSingle();
        if (priorError) throw priorError;
        if (prior?.status === "processed" || prior?.status === "processing") {
          return { duplicate: true };
        }
        const { error } = await client
          .from("webhook_events")
          .update({
            status: "processing",
            attempts: (prior as { attempts?: number } | null)?.attempts
              ? ((prior as { attempts: number }).attempts + 1)
              : 2,
            error: null,
          })
          .eq("delivery_id", envelope.id);
        if (error) throw error;
      } else if (insertError) {
        throw insertError;
      }

      try {
        await handleEvent(envelope);
        const { error } = await client
          .from("webhook_events")
          .update({ status: "processed", processed_at: new Date().toISOString() })
          .eq("delivery_id", envelope.id);
        if (error) throw error;
        return { duplicate: false };
      } catch (error) {
        const { error: saveError } = await client
          .from("webhook_events")
          .update({
            status: "failed",
            error: error instanceof Error ? error.message : "Webhook handler failed.",
          })
          .eq("delivery_id", envelope.id);
        if (saveError) throw saveError;
        throw error;
      }
    },
  };
}

export const webhookService = createWebhookService();
