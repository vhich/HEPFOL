import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import type { PostproxyClient, PostproxyProfile } from "../src/lib/postproxy";
import {
  PostproxyServiceError,
  createPostproxyConnectionService,
} from "../src/services/postproxy/connection.service";
import type {
  ConnectedAccountRecord,
  PlacementRecord,
  PostproxyDb,
  WorkspaceRecord,
} from "../src/services/postproxy/db";
import {
  PostproxySecurityError,
  resolveAllowedReturnOrigin,
  sanitizeReturnPath,
  signOAuthState,
  verifyOAuthStateSignature,
  type KeyValueStore,
} from "../src/services/postproxy/security";

function createMemoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    async get(key) {
      return data.get(key) ?? null;
    },
    async set(key, value) {
      data.set(key, value);
      return "OK";
    },
    async del(...keys) {
      let deleted = 0;
      for (const k of keys) {
        if (data.delete(k)) deleted += 1;
      }
      return deleted;
    },
    async incr(key) {
      const next = Number(data.get(key) ?? "0") + 1;
      data.set(key, String(next));
      return next;
    },
    async expire() {
      return 1;
    },
  };
}

function createMemoryDb(initialWorkspaces: WorkspaceRecord[]): PostproxyDb {
  const workspaces = [...initialWorkspaces];
  const accounts: ConnectedAccountRecord[] = [];
  const placements: PlacementRecord[] = [];

  return {
    async listWorkspacesForUser(userId) {
      return workspaces.filter((w) => w.user_id === userId);
    },
    async createWorkspace(userId, name) {
      const now = new Date().toISOString();
      const ws: WorkspaceRecord = {
        id: crypto.randomUUID(),
        user_id: userId,
        name: name ?? "Workspace",
        postproxy_profile_group_id: null,
        created_at: now,
        updated_at: now,
      };
      workspaces.push(ws);
      return ws;
    },
    async getOwnedWorkspace(userId, workspaceId) {
      return (
        workspaces.find((w) => w.id === workspaceId && w.user_id === userId) ??
        null
      );
    },
    async setWorkspaceProfileGroupIdIfNull(userId, workspaceId, profileGroupId) {
      const ws = workspaces.find(
        (w) => w.id === workspaceId && w.user_id === userId,
      );
      if (!ws) return null;
      if (!ws.postproxy_profile_group_id) {
        ws.postproxy_profile_group_id = profileGroupId;
        ws.updated_at = new Date().toISOString();
      }
      return ws;
    },
    async listConnectedAccountsWithPlacements(workspaceId) {
      return {
        accounts: accounts.filter((a) => a.workspace_id === workspaceId),
        placements: placements.filter((p) => p.workspace_id === workspaceId),
      };
    },
    async getConnectedAccount(workspaceId, accountId) {
      return (
        accounts.find(
          (a) => a.id === accountId && a.workspace_id === workspaceId,
        ) ?? null
      );
    },
    async upsertAccountWithPlacements({
      account,
      placements: nextPlacements = [],
      replacePlacements,
    }) {
      const now = new Date().toISOString();
      let existing =
        accounts.find(
          (a) =>
            a.workspace_id === account.workspace_id &&
            a.postproxy_profile_id === account.postproxy_profile_id,
        ) ??
        (account.platform_account_id
          ? accounts.find(
              (a) =>
                a.workspace_id === account.workspace_id &&
                a.platform === account.platform &&
                a.platform_account_id === account.platform_account_id,
            )
          : undefined);

      if (existing) {
        Object.assign(existing, account, { updated_at: now });
      } else {
        existing = {
          id: crypto.randomUUID(),
          ...account,
          created_at: now,
          updated_at: now,
        };
        accounts.push(existing);
      }

      if (replacePlacements) {
        for (let i = placements.length - 1; i >= 0; i--) {
          if (
            placements[i].workspace_id === account.workspace_id &&
            placements[i].connected_account_id === existing.id
          ) {
            placements.splice(i, 1);
          }
        }
        for (const p of nextPlacements) {
          placements.push({
            id: crypto.randomUUID(),
            workspace_id: account.workspace_id,
            connected_account_id: existing.id,
            ...p,
            created_at: now,
            updated_at: now,
          });
        }
      }

      return {
        account: existing,
        placements: placements.filter(
          (p) => p.connected_account_id === existing.id,
        ),
      };
    },
    async markAccountStatus(workspaceId, accountId, status) {
      const found = accounts.find(
        (a) => a.id === accountId && a.workspace_id === workspaceId,
      );
      if (found) found.status = status;
    },
    async deleteConnectedAccount(workspaceId, accountId) {
      for (let i = placements.length - 1; i >= 0; i--) {
        if (
          placements[i].workspace_id === workspaceId &&
          placements[i].connected_account_id === accountId
        ) {
          placements.splice(i, 1);
        }
      }
      const idx = accounts.findIndex(
        (a) => a.id === accountId && a.workspace_id === workspaceId,
      );
      if (idx !== -1) accounts.splice(idx, 1);
    },
  };
}

describe("Postproxy security & OAuth state", () => {
  it("enforces redirect origin whitelist and rejects open redirect paths", () => {
    assert.equal(
      resolveAllowedReturnOrigin(
        "http://localhost:3000",
        ["http://localhost:3000"],
        "http://localhost:3000",
      ),
      "http://localhost:3000",
    );

    assert.throws(
      () =>
        resolveAllowedReturnOrigin(
          "https://evil.example.com",
          ["http://localhost:3000"],
          "http://localhost:3000",
        ),
      PostproxySecurityError,
    );

    assert.throws(
      () => sanitizeReturnPath("//evil.example.com/steal", "ws-1"),
      PostproxySecurityError,
    );
  });

  it("signs, verifies, and rejects tampered or expired OAuth states", () => {
    const secret = "test-secret-key-12345";
    const { token } = signOAuthState(
      {
        userId: crypto.randomUUID(),
        workspaceId: crypto.randomUUID(),
        platform: "linkedin",
        returnOrigin: "http://localhost:3000",
        returnPath: "/dashboard/workspaces/1/accounts",
      },
      { secret, ttlSeconds: 60, nowMs: 1_000_000 },
    );

    const verified = verifyOAuthStateSignature(token, {
      secret,
      nowMs: 1_010_000,
    });
    assert.equal(verified.platform, "linkedin");

    assert.throws(
      () => verifyOAuthStateSignature(`${token}tampered`, { secret, nowMs: 1_010_000 }),
      PostproxySecurityError,
    );

    assert.throws(
      () => verifyOAuthStateSignature(token, { secret, nowMs: 1_100_000 }),
      PostproxySecurityError,
    );
  });
});

describe("Postproxy connection service flows", () => {
  const ownerId = crypto.randomUUID();
  const otherUserId = crypto.randomUUID();
  const workspaceId = crypto.randomUUID();

  function setup(profilesMap: Record<string, PostproxyProfile> = {}) {
    const db = createMemoryDb([
      {
        id: workspaceId,
        user_id: ownerId,
        name: "Acme Brand",
        postproxy_profile_group_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);
    const store = createMemoryStore();
    const deletedProfileIds: string[] = [];

    const postproxy: PostproxyClient = {
      async createProfileGroup(name) {
        return { id: "grp_acme", name };
      },
      async listProfileGroups() {
        return [{ id: "grp_acme", name: "Hepfol - Acme Brand" }];
      },
      async initializeConnection(_groupId, input) {
        return {
          url: `https://oauth.postproxy.dev/start?redirect_url=${encodeURIComponent(input.redirectUrl)}`,
        };
      },
      async listProfiles() {
        return Object.values(profilesMap);
      },
      async getProfile(profileId) {
        const profile = profilesMap[profileId];
        if (!profile) throw new Error("Not found");
        return profile;
      },
      async getPlacements(profileId) {
        if (profileId === "prof_fb") {
          return [
            { id: "page_111", name: "Acme FB Page", type: "page" },
          ];
        }
        if (profileId === "prof_li") {
          return [
            { id: null, name: "Personal Profile", type: "personal" },
            { id: "org_222", name: "Acme Inc.", type: "organization" },
          ];
        }
        return [];
      },
      async deleteProfile(profileId) {
        deletedProfileIds.push(profileId);
        delete profilesMap[profileId];
      },
    };

    const service = createPostproxyConnectionService({
      db,
      postproxy,
      store,
      backendBaseUrl: "http://localhost:4000",
      defaultAppUrl: "http://localhost:3000",
      allowedOrigins: ["http://localhost:3000"],
    });

    return { db, store, service, deletedProfileIds };
  }

  it("rejects non-owners and handles full connect -> callback -> list -> sync -> disconnect", async () => {
    const profiles: Record<string, PostproxyProfile> = {
      prof_li: {
        id: "prof_li",
        name: "Jane Doe",
        platform: "linkedin",
        profile_group_id: "grp_acme",
        status: "active",
        platform_account_id: "li_user_99",
        avatar_url: "https://cdn.postproxy.dev/profiles/jane.jpg",
      },
    };
    const { service, deletedProfileIds } = setup(profiles);

    await assert.rejects(
      () => service.startSocialConnection(otherUserId, workspaceId, "linkedin"),
      (err: unknown) =>
        err instanceof PostproxyServiceError && err.statusCode === 404,
    );

    const started = await service.startSocialConnection(
      ownerId,
      workspaceId,
      "linkedin",
    );
    const outerUrl = new URL(started.url);
    const callbackUrl = new URL(outerUrl.searchParams.get("redirect_url")!);
    const stateToken = callbackUrl.searchParams.get("state")!;

    const cb = await service.handleOAuthCallback({
      state: stateToken,
      id: "prof_li",
    });
    assert.equal(cb.ok, true);
    if (cb.ok) {
      assert.equal(cb.account.avatar_url, "https://cdn.postproxy.dev/profiles/jane.jpg");
      assert.equal(cb.placements.length, 2);
      assert.equal(cb.placements[0].destination_type, "personal");
      assert.equal(cb.placements[0].postproxy_placement_id, "personal");
      assert.equal(cb.placements[1].destination_type, "organization");
      assert.equal(cb.placements[1].external_id, "org_222");
    }

    // Idempotent replay of the exact same callback URL should not fail or duplicate.
    const replay = await service.handleOAuthCallback({
      state: stateToken,
      id: "prof_li",
    });
    assert.equal(replay.ok, false);
    assert.match(replay.redirectUrl, /postproxy_status=connected/);

    const listed = await service.listConnectedAccounts(ownerId, workspaceId);
    assert.equal(listed.accounts.length, 1);
    assert.equal(listed.accounts[0].placements.length, 2);
    assert.equal(listed.accounts[0].needsReconnect, false);
    await assert.rejects(
      () => service.startSocialConnection(ownerId, workspaceId, "linkedin"),
      (error: unknown) =>
        error instanceof PostproxyServiceError &&
        error.code === "platform_already_connected",
    );

    // Simulate token expiration on Postproxy and run sync.
    profiles.prof_li.status = "expired";
    const synced = await service.syncWorkspaceConnections(ownerId, workspaceId);
    assert.equal(synced.accounts[0].status, "expired");
    assert.equal(synced.accounts[0].needsReconnect, true);

    // Disconnect account and verify Postproxy delete + local cascade cleanup.
    await service.disconnectAccount(
      ownerId,
      workspaceId,
      listed.accounts[0].id,
    );
    assert.deepEqual(deletedProfileIds, ["prof_li"]);

    const afterDisconnect = await service.listConnectedAccounts(
      ownerId,
      workspaceId,
    );
    assert.equal(afterDisconnect.accounts.length, 0);
  });

  it("handles OAuth failure callbacks and rejects cross-tenant profile_group_id", async () => {
    const profiles: Record<string, PostproxyProfile> = {
      prof_other: {
        id: "prof_other",
        name: "Wrong Group",
        platform: "facebook",
        profile_group_id: "grp_someone_else",
        status: "active",
      },
    };
    const { service } = setup(profiles);

    const startFail = await service.startSocialConnection(
      ownerId,
      workspaceId,
      "facebook",
    );
    const failState = new URL(
      new URL(startFail.url).searchParams.get("redirect_url")!,
    ).searchParams.get("state")!;

    const denied = await service.handleOAuthCallback({
      state: failState,
      failure: "true",
      error_code: "access_denied",
    });
    assert.equal(denied.ok, false);
    assert.match(denied.redirectUrl, /postproxy_status=error/);

    const startMismatch = await service.startSocialConnection(
      ownerId,
      workspaceId,
      "facebook",
    );
    const mismatchState = new URL(
      new URL(startMismatch.url).searchParams.get("redirect_url")!,
    ).searchParams.get("state")!;

    const mismatch = await service.handleOAuthCallback({
      state: mismatchState,
      id: "prof_other",
    });
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) {
      assert.equal(mismatch.errorCode, "profile_group_mismatch");
    }
  });
});
