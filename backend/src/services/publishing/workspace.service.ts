import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "../../config/env";
import { supabase } from "../../lib/supabase";
import type { WorkspaceRole } from "./db";

type WorkspaceMemberRole = Exclude<WorkspaceRole, "owner">;
type WorkspaceMemberStatus = "invited" | "active";

export class WorkspaceManagementError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "WorkspaceManagementError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createWorkspaceManagementService(
  client: SupabaseClient = supabase,
) {
  async function requireWorkspaceRole(userId: string, workspaceId: string) {
    const { data: authUser, error: authUserError } =
      await client.auth.admin.getUserById(userId);
    if (authUserError) throw authUserError;
    const email = authUser.user.email?.trim().toLowerCase();
    if (email) {
      const now = new Date().toISOString();
      const { error: claimError } = await client
        .from("workspace_members")
        .update({
          user_id: userId,
          status: "active",
          accepted_at: now,
          updated_at: now,
        })
        .eq("workspace_id", workspaceId)
        .eq("email", email)
        .is("user_id", null)
        .eq("status", "invited");
      if (claimError) throw claimError;
    }

    const { data: workspace, error: workspaceError } = await client
      .from("workspaces")
      .select("id,user_id,name,postproxy_profile_group_id")
      .eq("id", workspaceId)
      .maybeSingle();
    if (workspaceError) throw workspaceError;
    if (!workspace) {
      throw new WorkspaceManagementError(
        "Workspace not found.",
        404,
        "workspace_not_found",
      );
    }

    if ((workspace as { user_id: string }).user_id === userId) {
      return { workspace, role: "owner" as const };
    }

    const now = new Date().toISOString();
    const { error: activateError } = await client
      .from("workspace_members")
      .update({ status: "active", accepted_at: now, updated_at: now })
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("status", "invited");
    if (activateError) throw activateError;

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
      throw new WorkspaceManagementError(
        "Workspace not found.",
        404,
        "workspace_not_found",
      );
    }
    return {
      workspace,
      role: (member as { role: WorkspaceMemberRole }).role,
    };
  }

  async function requireManager(userId: string, workspaceId: string) {
    const result = await requireWorkspaceRole(userId, workspaceId);
    if (!["owner", "admin"].includes(result.role)) {
      throw new WorkspaceManagementError(
        "Only workspace owners and admins can manage members or settings.",
        403,
        "insufficient_workspace_role",
      );
    }
    return result;
  }

  async function findUserByEmail(email: string) {
    const perPage = 1000;
    for (let page = 1; ; page += 1) {
      const { data, error } = await client.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error) throw error;
      const user = data.users.find(
        (item) => item.email?.toLowerCase() === email.toLowerCase(),
      );
      if (user) return user;
      if (data.users.length < perPage) return null;
    }
  }

  return {
    async listMembers(userId: string, workspaceId: string) {
      const { workspace } = await requireWorkspaceRole(userId, workspaceId);
      const { data: members, error } = await client
        .from("workspace_members")
        .select("id,workspace_id,user_id,email,role,status,invited_by,accepted_at,created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true });
      if (error) throw error;

      const ownerId = (workspace as { user_id: string }).user_id;
      const { data: ownerResult, error: ownerError } =
        await client.auth.admin.getUserById(ownerId);
      if (ownerError) throw ownerError;
      return {
        members: [
          {
            id: ownerId,
            user_id: ownerId,
            email: ownerResult.user?.email ?? null,
            role: "owner" as const,
            status: "active" as const,
          },
          ...(members ?? []),
        ],
      };
    },

    async inviteMember(
      userId: string,
      workspaceId: string,
      emailInput: string,
      role: WorkspaceMemberRole,
    ) {
      await requireManager(userId, workspaceId);
      const email = emailInput.trim().toLowerCase();
      const { data: duplicate, error: duplicateError } = await client
        .from("workspace_members")
        .select("id")
        .eq("workspace_id", workspaceId)
        .ilike("email", email)
        .maybeSingle();
      if (duplicateError) throw duplicateError;
      if (duplicate) {
        throw new WorkspaceManagementError(
          "This email already has a workspace invitation or membership.",
          409,
          "member_already_exists",
        );
      }

      const existingUser = await findUserByEmail(email);
      let memberUserId = existingUser?.id ?? null;
      const status: WorkspaceMemberStatus = existingUser ? "active" : "invited";
      if (!existingUser) {
        const { data, error } = await client.auth.admin.inviteUserByEmail(
          email,
          {
            redirectTo: `${env.appUrl}/auth/callback`,
          },
        );
        if (error) {
          throw new WorkspaceManagementError(
            "Unable to send the workspace invitation email.",
            502,
            "invitation_delivery_failed",
          );
        }
        memberUserId = data.user?.id ?? null;
      }

      const now = new Date().toISOString();
      const { data: member, error } = await client
        .from("workspace_members")
        .insert({
          workspace_id: workspaceId,
          user_id: memberUserId,
          email,
          role,
          status,
          invited_by: userId,
          accepted_at: status === "active" ? now : null,
          created_at: now,
          updated_at: now,
        })
        .select(
          "id,workspace_id,user_id,email,role,status,invited_by,accepted_at,created_at",
        )
        .single();
      if (error) throw error;
      return {
        member,
        invitationSent: status === "invited",
      };
    },

    async updateMemberRole(
      userId: string,
      workspaceId: string,
      memberId: string,
      role: WorkspaceMemberRole,
    ) {
      await requireManager(userId, workspaceId);
      const { data: member, error } = await client
        .from("workspace_members")
        .update({ role, updated_at: new Date().toISOString() })
        .eq("id", memberId)
        .eq("workspace_id", workspaceId)
        .select(
          "id,workspace_id,user_id,email,role,status,invited_by,accepted_at,created_at",
        )
        .maybeSingle();
      if (error) throw error;
      if (!member) {
        throw new WorkspaceManagementError(
          "Workspace member not found.",
          404,
          "member_not_found",
        );
      }
      return { member };
    },

    async removeMember(userId: string, workspaceId: string, memberId: string) {
      await requireManager(userId, workspaceId);
      const { data, error } = await client
        .from("workspace_members")
        .delete()
        .eq("id", memberId)
        .eq("workspace_id", workspaceId)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new WorkspaceManagementError(
          "Workspace member not found.",
          404,
          "member_not_found",
        );
      }
    },

    async updateWorkspaceName(
      userId: string,
      workspaceId: string,
      name: string,
    ) {
      await requireManager(userId, workspaceId);
      const { data, error } = await client
        .from("workspaces")
        .update({ name, updated_at: new Date().toISOString() })
        .eq("id", workspaceId)
        .select("id,user_id,name,postproxy_profile_group_id,created_at,updated_at")
        .single();
      if (error) throw error;
      return data;
    },
  };
}

export const workspaceManagementService =
  createWorkspaceManagementService();
