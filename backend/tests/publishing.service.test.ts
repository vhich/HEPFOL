import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PostproxyClient } from "../src/lib/postproxy";
import {
  createPostInputSchema,
} from "../src/services/publishing/platform-options";
import {
  createPublishingService,
  PublishingServiceError,
} from "../src/services/publishing/post.service";
import type {
  PostRecord,
  PostTargetRecord,
  PublishingDb,
} from "../src/services/publishing/db";

const userId = "28a5db20-1910-4ca7-8e62-c95ee8bbb8b4";
const workspaceId = "88631306-9dc8-4ed1-8c78-c7c88f201000";
const accountId = "88631306-9dc8-4ed1-8c78-c7c88f201001";

function createMemoryDb(role: "owner" | "editor" | "publisher") {
  let post: PostRecord | null = null;
  const targets: PostTargetRecord[] = [];
  const account = {
    id: accountId,
    workspace_id: workspaceId,
    platform: "twitter",
    account_name: "Brand on X",
    status: "active",
    postproxy_profile_id: "prof_123",
  };
  const db: PublishingDb = {
    async getWorkspaceRole(requestedUserId, requestedWorkspaceId) {
      if (requestedUserId !== userId || requestedWorkspaceId !== workspaceId) {
        return null;
      }
      return {
        role,
        workspace: {
          id: workspaceId,
          user_id: userId,
          name: "Brand",
          postproxy_profile_group_id: "grp_123",
        },
      };
    },
    async listTargets() {
      return { accounts: [account], placements: [] };
    },
    async createPost(input) {
      const now = new Date().toISOString();
      post = {
        id: "local-post",
        workspace_id: input.workspaceId,
        created_by: input.userId,
        body: input.body,
        media: input.media,
        scheduled_at: input.scheduledAt,
        status: input.status,
        source: "hepfol",
        created_at: now,
        updated_at: now,
      };
      return post;
    },
    async createTargets(input) {
      const now = new Date().toISOString();
      const created = input.map((target, index) => ({
        ...target,
        id: `local-target-${index}`,
        created_at: now,
        updated_at: now,
      }));
      targets.push(...created);
      return created;
    },
    async getPost() {
      return post ? { post, targets: [...targets] } : null;
    },
    async listPosts() {
      return { posts: post ? [post] : [], targets: [...targets], total: post ? 1 : 0 };
    },
    async updatePost(_workspace, _postId, values) {
      if (post) post = { ...post, ...values };
    },
    async updateTarget(_workspace, targetId, values) {
      const targetIndex = targets.findIndex((target) => target.id === targetId);
      if (targetIndex >= 0) {
        const target = targets[targetIndex];
        if (target) targets[targetIndex] = { ...target, ...values };
      }
    },
    async deletePost() {
      post = null;
      targets.length = 0;
    },
  };
  return db;
}

describe("publishing service", () => {
  it("creates one isolated Postproxy post per selected target and persists provider status", async () => {
    const calls: Array<{
      body: Record<string, unknown>;
      profileGroupId?: string;
    }> = [];
    const postproxy = {
      async createPost(body: Record<string, unknown>, profileGroupId?: string) {
        calls.push({ body, profileGroupId });
        return {
          id: "provider-post-1",
          status: "processing",
          platforms: [{ status: "pending" }],
        };
      },
    } as unknown as PostproxyClient;
    const service = createPublishingService({
      db: createMemoryDb("publisher"),
      postproxy,
      policy: { async assertCanScheduleOrPublish() {} },
    });

    const result = await service.create(
      userId,
      workspaceId,
      createPostInputSchema.parse({
        body: "A new update",
        targets: [{ connectedAccountId: accountId }],
      }),
    );

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.profileGroupId, "grp_123");
    assert.deepEqual(calls[0]?.body, {
      post: { body: "A new update", draft: false },
      profiles: ["prof_123"],
      media: [],
      platforms: { twitter: {} },
    });
    assert.equal(result.bundle.targets[0]?.postproxy_post_id, "provider-post-1");
    assert.equal(result.bundle.targets[0]?.platform_status, "pending");
    assert.equal(result.bundle.post.status, "processing");
    assert.deepEqual(result.outcomes, [
      { targetId: "local-target-0", success: true, providerPostId: "provider-post-1" },
    ]);
  });

  it("prevents editors from publishing immediately", async () => {
    let remoteCalls = 0;
    const service = createPublishingService({
      db: createMemoryDb("editor"),
      postproxy: {
        async createPost() {
          remoteCalls += 1;
          return {};
        },
      } as unknown as PostproxyClient,
    });

    await assert.rejects(
      service.create(
        userId,
        workspaceId,
        createPostInputSchema.parse({
          body: "Publish now",
          targets: [{ connectedAccountId: accountId }],
        }),
      ),
      (error: unknown) =>
        error instanceof PublishingServiceError &&
        error.statusCode === 403 &&
        error.code === "insufficient_workspace_role",
    );
    assert.equal(remoteCalls, 0);
  });

  it("checks plan eligibility for scheduling but not for saving drafts", async () => {
    let eligibilityChecks = 0;
    const service = createPublishingService({
      db: createMemoryDb("publisher"),
      postproxy: {
        async createPost() {
          return { id: "provider-draft" };
        },
      } as unknown as PostproxyClient,
      policy: {
        async assertCanScheduleOrPublish() {
          eligibilityChecks += 1;
        },
      },
    });

    await service.create(
      userId,
      workspaceId,
      createPostInputSchema.parse({
        draft: true,
        targets: [{ connectedAccountId: accountId }],
      }),
    );
    assert.equal(eligibilityChecks, 0);

    await service.create(
      userId,
      workspaceId,
      createPostInputSchema.parse({
        scheduledAt: new Date(Date.now() + 60_000).toISOString(),
        targets: [{ connectedAccountId: accountId }],
      }),
    );
    assert.equal(eligibilityChecks, 1);
  });

  it("clears per-target caption and media overrides when explicitly set to null", async () => {
    const service = createPublishingService({
      db: createMemoryDb("publisher"),
      postproxy: {
        async createPost() {
          return { id: "provider-draft" };
        },
        async updatePost() {
          return { status: "draft" };
        },
      } as unknown as PostproxyClient,
      policy: { async assertCanScheduleOrPublish() {} },
    });
    const created = await service.create(
      userId,
      workspaceId,
      createPostInputSchema.parse({
        draft: true,
        body: "Shared copy",
        targets: [
          {
            connectedAccountId: accountId,
            caption: "Target-specific copy",
            media: ["https://cdn.example.com/target.jpg"],
          },
        ],
      }),
    );
    const target = created.bundle.targets[0];
    assert.ok(target);

    const updated = await service.update(userId, workspaceId, created.bundle.post.id, {
      targets: [{ id: target.id, caption: null, media: null }],
    });

    assert.equal(updated.bundle.targets[0]?.caption_override, null);
    assert.equal(updated.bundle.targets[0]?.media_override, null);
  });
});
