import type { SupabaseClient } from "@supabase/supabase-js";
import { PostproxyApiError } from "../../lib/postproxy";
import type { PostproxyClient } from "../../lib/postproxy";
import { postproxyClient } from "../../lib/postproxy";
import { supabase } from "../../lib/supabase";
import {
  createSupabasePublishingDb,
  isPostproxyPlatform,
  type PublishingDb,
  type WorkspaceRole,
} from "./db";
import { PublishingServiceError } from "./post.service";

type CommentAction =
  | "edit"
  | "delete"
  | "hide"
  | "unhide"
  | "like"
  | "unlike"
  | "pin"
  | "unpin";

const postCommentPlatforms = new Set(["facebook", "instagram", "threads", "tiktok"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function responseRows(response: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(response.data)
    ? response.data.filter(isRecord)
    : [];
}

async function cachedComments(
  client: SupabaseClient,
  filters: Array<[string, string]>,
  page: number,
  perPage: number,
) {
  let query = client
    .from("comments")
    .select("payload", { count: "exact" })
    .order("created_at", { ascending: false });
  for (const [column, value] of filters) query = query.eq(column, value);
  const { data, error, count } = await query.range(
    (page - 1) * perPage,
    page * perPage - 1,
  );
  if (error) throw error;
  return {
    data: (data ?? []).map((row) => row.payload as Record<string, unknown>),
    page,
    per_page: perPage,
    total: count ?? 0,
  };
}

export function createCommentsService(deps?: {
  db?: PublishingDb;
  postproxy?: PostproxyClient;
  client?: SupabaseClient;
}) {
  const db = deps?.db ?? createSupabasePublishingDb();
  const postproxy = deps?.postproxy ?? postproxyClient;
  const client = deps?.client ?? supabase;

  async function requireWorkspace(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceRole> {
    const result = await db.getWorkspaceRole(userId, workspaceId);
    if (!result) {
      throw new PublishingServiceError(
        "Workspace not found.",
        404,
        "workspace_not_found",
      );
    }
    return result.role;
  }

  async function requirePostTarget(
    userId: string,
    workspaceId: string,
    postId: string,
    targetId: string,
    write: boolean,
  ) {
    const role = await requireWorkspace(userId, workspaceId);
    if (write && !["owner", "admin", "publisher"].includes(role)) {
      throw new PublishingServiceError(
        "You do not have permission to manage comments.",
        403,
        "insufficient_workspace_role",
      );
    }
    const bundle = await db.getPost(workspaceId, postId);
    if (!bundle) {
      throw new PublishingServiceError("Post not found.", 404, "post_not_found");
    }
    const target = bundle.targets.find((item) => item.id === targetId);
    if (!target || !target.postproxy_post_id) {
      throw new PublishingServiceError(
        "Post target not found.",
        404,
        "post_target_not_found",
      );
    }
    if (
      !isPostproxyPlatform(target.platform) ||
      !postCommentPlatforms.has(target.platform)
    ) {
      throw new PublishingServiceError(
        `Post comments are not supported for ${target.platform}.`,
        405,
        "comments_unsupported",
      );
    }
    return { bundle, target };
  }

  async function saveComments(
    workspaceId: string,
    postId: string | null,
    targetId: string | null,
    accountId: string | null,
    providerPostId: string | null,
    profileId: string,
    placementId: string | null,
    commentType: "post" | "profile",
    comments: Record<string, unknown>[],
  ): Promise<void> {
    const rows = comments.flatMap((comment) => {
      const commentId =
        typeof comment.id === "string" ? comment.id : undefined;
      if (!commentId) return [];
      const status =
        typeof comment.status === "string" ? comment.status : "synced";
      const body =
        typeof comment.body === "string" ? comment.body : null;
      const row = {
        workspace_id: workspaceId,
        post_id: postId,
        post_target_id: targetId,
        connected_account_id: accountId,
        postproxy_comment_id: commentId,
        postproxy_post_id: providerPostId,
        postproxy_profile_id: profileId,
        placement_external_id:
          (typeof comment.placement_id === "string"
            ? comment.placement_id
            : placementId) ?? null,
        comment_type: commentType,
        status,
        body,
        payload: comment,
        updated_at: new Date().toISOString(),
      };
      return [row];
    });
    if (rows.length === 0) return;
    const { error } = await client.from("comments").upsert(rows, {
      onConflict: "workspace_id,postproxy_comment_id",
    });
    if (error) throw error;

    const replies = comments.flatMap((comment) =>
      Array.isArray(comment.replies)
        ? comment.replies.filter(isRecord)
        : [],
    );
    if (replies.length > 0) {
      await saveComments(
        workspaceId,
        postId,
        targetId,
        accountId,
        providerPostId,
        profileId,
        placementId,
        commentType,
        replies,
      );
    }
  }

  return {
    async listPostComments(
      userId: string,
      workspaceId: string,
      postId: string,
      targetId: string,
      query: { page: number; perPage: number; from?: string; to?: string },
    ) {
      const { target } = await requirePostTarget(
        userId,
        workspaceId,
        postId,
        targetId,
        false,
      );
      try {
        const result = await postproxy.listComments(
          target.postproxy_post_id!,
          target.postproxy_profile_id,
          {
            page: query.page,
            per_page: query.perPage,
            from: query.from,
            to: query.to,
          },
        );
        await saveComments(
          workspaceId,
          postId,
          target.id,
          target.connected_account_id,
          target.postproxy_post_id,
          target.postproxy_profile_id,
          target.placement_external_id,
          "post",
          responseRows(result),
        );
        return result;
      } catch (error) {
        if (!(error instanceof PostproxyApiError)) throw error;
        console.error("[postproxy:comments:list_fallback]", {
          userId,
          workspaceId,
          postId,
          targetId,
          status: error.status,
          code: error.code,
          message: error.message,
          error,
        });
        return cachedComments(
          client,
          [
            ["workspace_id", workspaceId],
            ["post_target_id", target.id],
            ["comment_type", "post"],
          ],
          query.page,
          query.perPage,
        );
      }
    },

    async createPostComment(
      userId: string,
      workspaceId: string,
      postId: string,
      targetId: string,
      body: string,
      parentId?: string,
    ) {
      const { target } = await requirePostTarget(
        userId,
        workspaceId,
        postId,
        targetId,
        true,
      );
      const result = await postproxy.createComment(
        target.postproxy_post_id!,
        target.postproxy_profile_id,
        { body, ...(parentId ? { parent_id: parentId } : {}) },
      );
      await saveComments(
        workspaceId,
        postId,
        target.id,
        target.connected_account_id,
        target.postproxy_post_id,
        target.postproxy_profile_id,
        target.placement_external_id,
        "post",
        [result],
      );
      return result;
    },

    async actOnPostComment(
      userId: string,
      workspaceId: string,
      postId: string,
      targetId: string,
      commentId: string,
      action: CommentAction,
      body?: string,
    ) {
      const { target } = await requirePostTarget(
        userId,
        workspaceId,
        postId,
        targetId,
        true,
      );
      const result = await postproxy.commentAction(
        target.postproxy_post_id!,
        commentId,
        target.postproxy_profile_id,
        action,
        action === "edit" ? { body } : undefined,
      );
      await saveComments(
        workspaceId,
        postId,
        target.id,
        target.connected_account_id,
        target.postproxy_post_id,
        target.postproxy_profile_id,
        target.placement_external_id,
        "post",
        [result],
      );
      if (action === "delete") {
        const { error } = await client
          .from("comments")
          .update({ status: "deleted", updated_at: new Date().toISOString() })
          .eq("workspace_id", workspaceId)
          .eq("postproxy_comment_id", commentId);
        if (error) throw error;
      }
      return result;
    },

    async listProfileComments(
      userId: string,
      workspaceId: string,
      accountId: string,
      placementId: string | undefined,
      query: { page: number; perPage: number },
    ) {
      await requireWorkspace(userId, workspaceId);
      const { accounts, placements } = await db.listTargets(workspaceId);
      const account = accounts.find((item) => item.id === accountId);
      if (!account || !["facebook", "google_business"].includes(account.platform)) {
        throw new PublishingServiceError(
          "Profile comments are only available for Facebook Pages and Google Business locations.",
          405,
          "profile_comments_unsupported",
        );
      }
      const placement = placementId
        ? placements.find(
            (item) =>
              item.id === placementId &&
              item.connected_account_id === accountId,
          )
        : undefined;
      if (placementId && !placement) {
        throw new PublishingServiceError(
          "Placement not found.",
          404,
          "placement_not_found",
        );
      }
      try {
        const result = await postproxy.listProfileComments(
          account.postproxy_profile_id,
          {
            placement_id: placement?.external_id,
            page: query.page,
            per_page: query.perPage,
          },
        );
        await saveComments(
          workspaceId,
          null,
          null,
          account.id,
          null,
          account.postproxy_profile_id,
          placement?.external_id ?? null,
          "profile",
          responseRows(result),
        );
        return result;
      } catch (error) {
        if (!(error instanceof PostproxyApiError)) throw error;
        console.error("[postproxy:profile_comments:list_fallback]", {
          userId,
          workspaceId,
          accountId,
          placementId,
          status: error.status,
          code: error.code,
          message: error.message,
          error,
        });
        return cachedComments(
          client,
          [
            ["workspace_id", workspaceId],
            ["connected_account_id", account.id],
            ["comment_type", "profile"],
            ...(placement ? [["placement_external_id", placement.external_id] as [string, string]] : []),
          ],
          query.page,
          query.perPage,
        );
      }
    },

    async replyProfileComment(
      userId: string,
      workspaceId: string,
      accountId: string,
      body: string,
      parentId: string,
    ) {
      const role = await requireWorkspace(userId, workspaceId);
      if (!["owner", "admin", "publisher"].includes(role)) {
        throw new PublishingServiceError(
          "You do not have permission to reply to profile comments.",
          403,
          "insufficient_workspace_role",
        );
      }
      const { accounts } = await db.listTargets(workspaceId);
      const account = accounts.find((item) => item.id === accountId);
      if (!account || !["facebook", "google_business"].includes(account.platform)) {
        throw new PublishingServiceError(
          "Profile comment replies are not supported for this account.",
          405,
          "profile_comments_unsupported",
        );
      }
      const result = await postproxy.createProfileComment(
        account.postproxy_profile_id,
        { body, parent_id: parentId },
      );
      await saveComments(
        workspaceId,
        null,
        null,
        account.id,
        null,
        account.postproxy_profile_id,
        null,
        "profile",
        [result],
      );
      return result;
    },

    async deleteProfileComment(
      userId: string,
      workspaceId: string,
      accountId: string,
      commentId: string,
    ) {
      const role = await requireWorkspace(userId, workspaceId);
      if (!["owner", "admin", "publisher"].includes(role)) {
        throw new PublishingServiceError(
          "You do not have permission to delete profile comment replies.",
          403,
          "insufficient_workspace_role",
        );
      }
      const { accounts } = await db.listTargets(workspaceId);
      const account = accounts.find((item) => item.id === accountId);
      if (!account || !["facebook", "google_business"].includes(account.platform)) {
        throw new PublishingServiceError(
          "Profile comments are not supported for this account.",
          405,
          "profile_comments_unsupported",
        );
      }
      const result = await postproxy.deleteProfileComment(
        account.postproxy_profile_id,
        commentId,
      );
      const { error } = await client
        .from("comments")
        .update({ status: "deleted", updated_at: new Date().toISOString() })
        .eq("workspace_id", workspaceId)
        .eq("postproxy_comment_id", commentId);
      if (error) throw error;
      return result;
    },
  };
}

export const commentsService = createCommentsService();
