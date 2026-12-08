import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PostproxyClient } from "../src/lib/postproxy";
import {
  createCommentsService,
} from "../src/services/publishing/comments.service";
import type {
  PostRecord,
  PostTargetRecord,
  PublishingDb,
  PublishingWorkspace,
} from "../src/services/publishing/db";
import { PublishingServiceError } from "../src/services/publishing/post.service";

const userId = "28a5db20-1910-4ca7-8e62-c95ee8bbb8b4";
const workspaceId = "88631306-9dc8-4ed1-8c78-c7c88f201000";
const postId = "88631306-9dc8-4ed1-8c78-c7c88f201001";
const targetId = "88631306-9dc8-4ed1-8c78-c7c88f201002";

describe("publishing comments", () => {
  it("rejects platforms without Postproxy post-comment support before provider calls", async () => {
    let providerCalls = 0;
    const db = {
      async getWorkspaceRole() {
        return {
          workspace: {} as PublishingWorkspace,
          role: "publisher" as const,
        };
      },
      async getPost() {
        return {
          post: {} as PostRecord,
          targets: [
            {
              id: targetId,
              postproxy_post_id: "provider-post",
              postproxy_profile_id: "provider-profile",
              platform: "twitter",
            } as PostTargetRecord,
          ],
        };
      },
    } as unknown as PublishingDb;
    const service = createCommentsService({
      db,
      postproxy: {
        async listComments() {
          providerCalls += 1;
          return {};
        },
      } as unknown as PostproxyClient,
      client: {} as SupabaseClient,
    });

    await assert.rejects(
      service.listPostComments(userId, workspaceId, postId, targetId, {
        page: 1,
        perPage: 20,
      }),
      (error: unknown) =>
        error instanceof PublishingServiceError &&
        error.statusCode === 405 &&
        error.code === "comments_unsupported",
    );
    assert.equal(providerCalls, 0);
  });
});
