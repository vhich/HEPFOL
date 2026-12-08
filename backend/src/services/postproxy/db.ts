import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ConnectedAccountStatus,
  PlacementDestinationType,
  PostproxyPlatform,
} from "../../lib/postproxy";
import { supabase } from "../../lib/supabase";

export type WorkspaceRecord = {
  id: string;
  user_id: string;
  name: string | null;
  postproxy_profile_group_id: string | null;
  created_at: string;
  updated_at: string;
  role?: "owner" | "admin" | "editor" | "publisher";
};

export type ConnectedAccountRecord = {
  id: string;
  workspace_id: string;
  platform: PostproxyPlatform | string;
  account_name: string;
  platform_account_id: string | null;
  status: ConnectedAccountStatus | string;
  postproxy_profile_id: string;
  avatar_url?: string | null;
  created_at: string;
  updated_at: string;
};

export type PlacementRecord = {
  id: string;
  workspace_id: string;
  connected_account_id: string;
  postproxy_placement_id: string;
  destination_type: PlacementDestinationType;
  platform: PostproxyPlatform | string;
  name: string;
  external_id: string;
  avatar_url?: string | null;
  status: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type UpsertConnectedAccountInput = {
  workspace_id: string;
  platform: PostproxyPlatform;
  account_name: string;
  platform_account_id: string | null;
  status: ConnectedAccountStatus;
  postproxy_profile_id: string;
  avatar_url?: string | null;
};

export type UpsertPlacementInput = {
  postproxy_placement_id: string;
  destination_type: PlacementDestinationType;
  platform: PostproxyPlatform;
  name: string;
  external_id: string;
  avatar_url: string | null;
  status: string;
  metadata: Record<string, unknown> | null;
};

export type PostproxyDb = {
  listWorkspacesForUser(userId: string): Promise<WorkspaceRecord[]>;
  createWorkspace(userId: string, name?: string | null): Promise<WorkspaceRecord>;
  getWorkspaceRole?(
    userId: string,
    workspaceId: string,
  ): Promise<"owner" | "admin" | "editor" | "publisher" | null>;
  getWorkspaceById?(workspaceId: string): Promise<WorkspaceRecord | null>;
  getOwnedWorkspace(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceRecord | null>;
  setWorkspaceProfileGroupIdIfNull(
    userId: string,
    workspaceId: string,
    profileGroupId: string,
  ): Promise<WorkspaceRecord | null>;
  listConnectedAccountsWithPlacements(workspaceId: string): Promise<{
    accounts: ConnectedAccountRecord[];
    placements: PlacementRecord[];
  }>;
  getConnectedAccount(
    workspaceId: string,
    accountId: string,
  ): Promise<ConnectedAccountRecord | null>;
  upsertAccountWithPlacements(params: {
    account: UpsertConnectedAccountInput;
    placements?: UpsertPlacementInput[];
    replacePlacements: boolean;
  }): Promise<{
    account: ConnectedAccountRecord;
    placements: PlacementRecord[];
  }>;
  markAccountStatus(
    workspaceId: string,
    accountId: string,
    status: ConnectedAccountStatus,
  ): Promise<void>;
  deleteConnectedAccount(
    workspaceId: string,
    accountId: string,
  ): Promise<void>;
};

export function createSupabasePostproxyDb(
  client: SupabaseClient = supabase,
): PostproxyDb {
  return {
    async listWorkspacesForUser(userId) {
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
          .eq("email", email)
          .is("user_id", null)
          .eq("status", "invited");
        if (claimError) throw claimError;
      }

      const { error: activateError } = await client
        .from("workspace_members")
        .update({
          status: "active",
          accepted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId)
        .eq("status", "invited");
      if (activateError) throw activateError;

      const [ownedResult, membershipResult] = await Promise.all([
        client
        .from("workspaces")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
        client
          .from("workspace_members")
          .select("workspace_id,role")
          .eq("user_id", userId)
          .eq("status", "active")
          .order("created_at", { ascending: true }),
      ]);

      if (ownedResult.error) throw ownedResult.error;
      if (membershipResult.error) throw membershipResult.error;
      const owned = (ownedResult.data ?? []).map((workspace) => ({
        ...(workspace as WorkspaceRecord),
        role: "owner" as const,
      }));
      const ownedIds = new Set(owned.map((workspace) => workspace.id));
      const sharedIds = (membershipResult.data ?? [])
        .filter((member) => !ownedIds.has(member.workspace_id))
        .map((member) => member.workspace_id);
      if (sharedIds.length === 0) return owned;

      const { data: shared, error: sharedError } = await client
        .from("workspaces")
        .select("*")
        .in("id", sharedIds)
        .order("created_at", { ascending: true });
      if (sharedError) throw sharedError;
      const roleByWorkspace = new Map(
        (membershipResult.data ?? []).map((member) => [
          member.workspace_id,
          member.role as "admin" | "editor" | "publisher",
        ]),
      );
      return [
        ...owned,
        ...(shared ?? []).map((workspace) => ({
          ...(workspace as WorkspaceRecord),
          role: roleByWorkspace.get(workspace.id),
        })),
      ];
    },

    async createWorkspace(userId, name) {
      const now = new Date().toISOString();
      const { data, error } = await client
        .from("workspaces")
        .insert({
          user_id: userId,
          name: name ?? "My Workspace",
          created_at: now,
          updated_at: now,
        })
        .select("*")
        .single();

      if (error) throw error;
      return data as WorkspaceRecord;
    },

    async getOwnedWorkspace(userId, workspaceId) {
      const { data, error } = await client
        .from("workspaces")
        .select("*")
        .eq("id", workspaceId)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;
      return (data as WorkspaceRecord | null) ?? null;
    },

    async getWorkspaceRole(userId, workspaceId) {
      const { data: workspace, error: workspaceError } = await client
        .from("workspaces")
        .select("id,user_id")
        .eq("id", workspaceId)
        .maybeSingle();
      if (workspaceError) throw workspaceError;
      if (!workspace) return null;
      if ((workspace as { user_id: string }).user_id === userId) return "owner";

      const { error: activateError } = await client
        .from("workspace_members")
        .update({
          status: "active",
          accepted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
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
        return null;
      }
      return (member as { role: "admin" | "editor" | "publisher" }).role;
    },

    async getWorkspaceById(workspaceId) {
      const { data, error } = await client
        .from("workspaces")
        .select("*")
        .eq("id", workspaceId)
        .maybeSingle();
      if (error) throw error;
      return (data as WorkspaceRecord | null) ?? null;
    },

    async setWorkspaceProfileGroupIdIfNull(userId, workspaceId, profileGroupId) {
      const now = new Date().toISOString();
      const { error: updateError } = await client
        .from("workspaces")
        .update({
          postproxy_profile_group_id: profileGroupId,
          updated_at: now,
        })
        .eq("id", workspaceId)
        .is("postproxy_profile_group_id", null);

      if (updateError) throw updateError;

      return this.getWorkspaceById?.(workspaceId) ?? null;
    },

    async listConnectedAccountsWithPlacements(workspaceId) {
      const [accountsRes, placementsRes] = await Promise.all([
        client
          .from("connected_accounts")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
        client
          .from("placements")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
      ]);

      if (accountsRes.error) throw accountsRes.error;
      if (placementsRes.error) throw placementsRes.error;

      return {
        accounts: (accountsRes.data ?? []) as ConnectedAccountRecord[],
        placements: (placementsRes.data ?? []) as PlacementRecord[],
      };
    },

    async getConnectedAccount(workspaceId, accountId) {
      const { data, error } = await client
        .from("connected_accounts")
        .select("*")
        .eq("id", accountId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();

      if (error) throw error;
      return (data as ConnectedAccountRecord | null) ?? null;
    },

    async upsertAccountWithPlacements({
      account,
      placements = [],
      replacePlacements,
    }) {
      const now = new Date().toISOString();

      // Match on postproxy_profile_id first, then fall back to platform + platform_account_id.
      const { data: byProfileId, error: byProfileErr } = await client
        .from("connected_accounts")
        .select("*")
        .eq("workspace_id", account.workspace_id)
        .eq("postproxy_profile_id", account.postproxy_profile_id)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (byProfileErr) throw byProfileErr;

      let existingAccount = (byProfileId as ConnectedAccountRecord | null) ?? null;

      if (!existingAccount && account.platform_account_id) {
        const { data: byPlatformAccount, error: byPlatformErr } = await client
          .from("connected_accounts")
          .select("*")
          .eq("workspace_id", account.workspace_id)
          .eq("platform", account.platform)
          .eq("platform_account_id", account.platform_account_id)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (byPlatformErr) throw byPlatformErr;
        existingAccount =
          (byPlatformAccount as ConnectedAccountRecord | null) ?? null;
      }

      let savedAccount: ConnectedAccountRecord;

      if (existingAccount) {
        const { data: updated, error: updateErr } = await client
          .from("connected_accounts")
          .update({
            platform: account.platform,
            account_name: account.account_name,
            platform_account_id: account.platform_account_id,
            status: account.status,
            postproxy_profile_id: account.postproxy_profile_id,
            avatar_url: account.avatar_url ?? null,
            updated_at: now,
          })
          .eq("id", existingAccount.id)
          .eq("workspace_id", account.workspace_id)
          .select("*")
          .single();

        if (updateErr) throw updateErr;
        savedAccount = updated as ConnectedAccountRecord;
      } else {
        const { data: inserted, error: insertErr } = await client
          .from("connected_accounts")
          .insert({
            workspace_id: account.workspace_id,
            platform: account.platform,
            account_name: account.account_name,
            platform_account_id: account.platform_account_id,
            status: account.status,
            postproxy_profile_id: account.postproxy_profile_id,
            avatar_url: account.avatar_url ?? null,
            created_at: now,
            updated_at: now,
          })
          .select("*")
          .single();

        if (insertErr) throw insertErr;
        savedAccount = inserted as ConnectedAccountRecord;
      }

      if (!replacePlacements) {
        const { data: existingPlacements, error: fetchPlacementsErr } =
          await client
            .from("placements")
            .select("*")
            .eq("workspace_id", account.workspace_id)
            .eq("connected_account_id", savedAccount.id)
            .order("created_at", { ascending: true });

        if (fetchPlacementsErr) throw fetchPlacementsErr;
        return {
          account: savedAccount,
          placements: (existingPlacements ?? []) as PlacementRecord[],
        };
      }

      // Reconcile by stable provider placement ID. This makes repeated
      // callbacks idempotent and avoids a delete-all/insert-all gap.
      const { data: priorPlacements, error: priorErr } = await client
        .from("placements")
        .select("*")
        .eq("workspace_id", account.workspace_id)
        .eq("connected_account_id", savedAccount.id)
        .order("created_at", { ascending: true });

      if (priorErr) throw priorErr;

      const uniquePlacements = [
        ...new Map(
          placements.map((item) => [item.postproxy_placement_id, item]),
        ).values(),
      ];
      const prior = (priorPlacements ?? []) as PlacementRecord[];
      const existingByProviderId = new Map<string, PlacementRecord>();
      const duplicateIds: string[] = [];
      for (const row of prior) {
        if (existingByProviderId.has(row.postproxy_placement_id)) {
          duplicateIds.push(row.id);
        } else {
          existingByProviderId.set(row.postproxy_placement_id, row);
        }
      }

      const retainedIds = new Set<string>();
      const synced: PlacementRecord[] = [];
      for (const item of uniquePlacements) {
        const old = existingByProviderId.get(item.postproxy_placement_id);
        const values = {
          workspace_id: account.workspace_id,
          connected_account_id: savedAccount.id,
          postproxy_placement_id: item.postproxy_placement_id,
          destination_type: item.destination_type,
          platform: item.platform,
          name: item.name,
          external_id: item.external_id,
          avatar_url: item.avatar_url,
          status: item.status,
          metadata: item.metadata,
          updated_at: now,
        };

        if (old) {
          const { data, error } = await client
            .from("placements")
            .update(values)
            .eq("id", old.id)
            .eq("workspace_id", account.workspace_id)
            .select("*")
            .single();
          if (error) throw error;
          retainedIds.add(old.id);
          synced.push(data as PlacementRecord);
        } else {
          const { data, error } = await client
            .from("placements")
            .insert({ ...values, created_at: now })
            .select("*")
            .single();
          if (error) throw error;
          retainedIds.add((data as PlacementRecord).id);
          synced.push(data as PlacementRecord);
        }
      }

      const obsoleteIds = [
        ...duplicateIds,
        ...prior
          .filter(
            (row) =>
              !retainedIds.has(row.id) &&
              !uniquePlacements.some(
                (item) =>
                  item.postproxy_placement_id === row.postproxy_placement_id,
              ),
          )
          .map((row) => row.id),
      ];
      if (obsoleteIds.length > 0) {
        const { error } = await client
          .from("placements")
          .delete()
          .eq("workspace_id", account.workspace_id)
          .eq("connected_account_id", savedAccount.id)
          .in("id", obsoleteIds);
        if (error) throw error;
      }

      return { account: savedAccount, placements: synced };
    },

    async markAccountStatus(workspaceId, accountId, status) {
      const { error } = await client
        .from("connected_accounts")
        .update({
          status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", accountId)
        .eq("workspace_id", workspaceId);

      if (error) throw error;
    },

    async deleteConnectedAccount(workspaceId, accountId) {
      // Explicitly delete child placements first in case DB FK does not cascade.
      const { error: placementsErr } = await client
        .from("placements")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("connected_account_id", accountId);

      if (placementsErr) throw placementsErr;

      const { error: accountErr } = await client
        .from("connected_accounts")
        .delete()
        .eq("id", accountId)
        .eq("workspace_id", workspaceId);

      if (accountErr) throw accountErr;
    },
  };
}
