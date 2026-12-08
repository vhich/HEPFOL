import type { SupabaseClient } from "@supabase/supabase-js";
import type { PostproxyPlatform } from "../../lib/postproxy";
import { supabase } from "../../lib/supabase";

export type WorkspaceRole = "owner" | "admin" | "editor" | "publisher";

export type PublishingWorkspace = {
  id: string;
  user_id: string;
  name: string | null;
  postproxy_profile_group_id: string | null;
};

export type PublishingAccount = {
  id: string;
  workspace_id: string;
  platform: string;
  account_name: string;
  status: string;
  postproxy_profile_id: string;
};

export type PublishingPlacement = {
  id: string;
  workspace_id: string;
  connected_account_id: string;
  postproxy_placement_id: string;
  destination_type: string;
  platform: string;
  name: string;
  external_id: string;
  status: string;
};

export type PostRecord = {
  id: string;
  workspace_id: string;
  created_by: string;
  body: string;
  media: string[];
  scheduled_at: string | null;
  status: string;
  source: string;
  created_at: string;
  updated_at: string;
};

export type PostTargetRecord = {
  id: string;
  post_id: string;
  workspace_id: string;
  connected_account_id: string | null;
  placement_id: string | null;
  platform: string;
  account_name: string;
  postproxy_profile_id: string;
  postproxy_placement_id: string | null;
  placement_external_id: string | null;
  caption_override: string | null;
  media_override: string[] | null;
  scheduled_at: string | null;
  platform_overrides: Record<string, unknown>;
  postproxy_post_id: string | null;
  postproxy_platform_post_id: string | null;
  status: string;
  platform_status: string | null;
  error: string | null;
  permalink: string | null;
  response_payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type PublishingDb = {
  getWorkspaceRole(
    userId: string,
    workspaceId: string,
  ): Promise<{ workspace: PublishingWorkspace; role: WorkspaceRole } | null>;
  listTargets(workspaceId: string): Promise<{
    accounts: PublishingAccount[];
    placements: PublishingPlacement[];
  }>;
  createPost(input: {
    workspaceId: string;
    userId: string;
    body: string;
    media: string[];
    scheduledAt: string | null;
    status: string;
  }): Promise<PostRecord>;
  createTargets(
    targets: Array<
      Omit<PostTargetRecord, "id" | "created_at" | "updated_at">
    >,
  ): Promise<PostTargetRecord[]>;
  getPost(
    workspaceId: string,
    postId: string,
  ): Promise<{ post: PostRecord; targets: PostTargetRecord[] } | null>;
  listPosts(
    workspaceId: string,
    options: { status?: string; page: number; perPage: number },
  ): Promise<{ posts: PostRecord[]; targets: PostTargetRecord[]; total: number }>;
  updatePost(
    workspaceId: string,
    postId: string,
    values: Partial<Pick<PostRecord, "body" | "media" | "scheduled_at" | "status">>,
  ): Promise<void>;
  updateTarget(
    workspaceId: string,
    targetId: string,
    values: Partial<
      Pick<
        PostTargetRecord,
        | "caption_override"
        | "media_override"
        | "scheduled_at"
        | "platform_overrides"
        | "postproxy_post_id"
        | "postproxy_platform_post_id"
        | "status"
        | "platform_status"
        | "error"
        | "permalink"
        | "response_payload"
      >
    >,
  ): Promise<void>;
  deletePost(workspaceId: string, postId: string): Promise<void>;
};

export function createSupabasePublishingDb(
  client: SupabaseClient = supabase,
): PublishingDb {
  return {
    async getWorkspaceRole(userId, workspaceId) {
      const { data: workspace, error: workspaceError } = await client
        .from("workspaces")
        .select("id,user_id,name,postproxy_profile_group_id")
        .eq("id", workspaceId)
        .maybeSingle();

      if (workspaceError) throw workspaceError;
      if (!workspace) return null;

      const typedWorkspace = workspace as PublishingWorkspace;
      if (typedWorkspace.user_id === userId) {
        return { workspace: typedWorkspace, role: "owner" };
      }

      const { data: member, error: memberError } = await client
        .from("workspace_members")
        .select("role")
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId)
        .eq("status", "active")
        .maybeSingle();

      if (memberError) throw memberError;
      if (
        !member ||
        !["admin", "editor", "publisher"].includes(
          (member as { role: string }).role,
        )
      ) {
        return null;
      }
      return {
        workspace: typedWorkspace,
        role: (member as { role: WorkspaceRole }).role,
      };
    },

    async listTargets(workspaceId) {
      const [accountsResult, placementsResult] = await Promise.all([
        client
          .from("connected_accounts")
          .select(
            "id,workspace_id,platform,account_name,status,postproxy_profile_id",
          )
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
        client
          .from("placements")
          .select(
            "id,workspace_id,connected_account_id,postproxy_placement_id,destination_type,platform,name,external_id,status",
          )
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
      ]);

      if (accountsResult.error) throw accountsResult.error;
      if (placementsResult.error) throw placementsResult.error;
      return {
        accounts: (accountsResult.data ?? []) as PublishingAccount[],
        placements: (placementsResult.data ?? []) as PublishingPlacement[],
      };
    },

    async createPost(input) {
      const now = new Date().toISOString();
      const { data, error } = await client
        .from("publishing_posts")
        .insert({
          workspace_id: input.workspaceId,
          created_by: input.userId,
          body: input.body,
          media: input.media,
          scheduled_at: input.scheduledAt,
          status: input.status,
          source: "hepfol",
          created_at: now,
          updated_at: now,
        })
        .select("*")
        .single();

      if (error) throw error;
      return data as PostRecord;
    },

    async createTargets(targets) {
      if (targets.length === 0) return [];
      const now = new Date().toISOString();
      const { data, error } = await client
        .from("publishing_post_targets")
        .insert(
          targets.map((target) => ({
            ...target,
            created_at: now,
            updated_at: now,
          })),
        )
        .select("*");

      if (error) throw error;
      return (data ?? []) as PostTargetRecord[];
    },

    async getPost(workspaceId, postId) {
      const { data: post, error: postError } = await client
        .from("publishing_posts")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("id", postId)
        .maybeSingle();

      if (postError) throw postError;
      if (!post) return null;

      const { data: targets, error: targetsError } = await client
        .from("publishing_post_targets")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

      if (targetsError) throw targetsError;
      return {
        post: post as PostRecord,
        targets: (targets ?? []) as PostTargetRecord[],
      };
    },

    async listPosts(workspaceId, options) {
      let query = client
        .from("publishing_posts")
        .select("*", { count: "exact" })
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });
      if (options.status) query = query.eq("status", options.status);
      const from = (options.page - 1) * options.perPage;
      const { data: posts, error: postsError, count } = await query.range(
        from,
        from + options.perPage - 1,
      );
      if (postsError) throw postsError;

      const postRows = (posts ?? []) as PostRecord[];
      const postIds = postRows.map((post) => post.id);
      if (postIds.length === 0) {
        return { posts: postRows, targets: [], total: count ?? 0 };
      }

      const { data: targets, error: targetsError } = await client
        .from("publishing_post_targets")
        .select("*")
        .eq("workspace_id", workspaceId)
        .in("post_id", postIds)
        .order("created_at", { ascending: true });
      if (targetsError) throw targetsError;
      return {
        posts: postRows,
        targets: (targets ?? []) as PostTargetRecord[],
        total: count ?? 0,
      };
    },

    async updatePost(workspaceId, postId, values) {
      const { error } = await client
        .from("publishing_posts")
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq("workspace_id", workspaceId)
        .eq("id", postId);
      if (error) throw error;
    },

    async updateTarget(workspaceId, targetId, values) {
      const { error } = await client
        .from("publishing_post_targets")
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq("workspace_id", workspaceId)
        .eq("id", targetId);
      if (error) throw error;
    },

    async deletePost(workspaceId, postId) {
      const { error } = await client
        .from("publishing_posts")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("id", postId);
      if (error) throw error;
    },
  };
}

export function isPostproxyPlatform(
  platform: string,
): platform is PostproxyPlatform {
  return [
    "facebook",
    "instagram",
    "threads",
    "twitter",
    "linkedin",
    "tiktok",
  ].includes(platform);
}
