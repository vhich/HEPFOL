import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPostproxyClient } from "../src/lib/postproxy/client";
import { PostproxyApiError } from "../src/lib/postproxy/types";

describe("createPostproxyClient", () => {
  it("retries transient 503 failures with backoff and succeeds", async () => {
    let calls = 0;

    const client = createPostproxyClient({
      apiKey: "test-key",
      baseUrl: "https://api.postproxy.dev",
      maxRetries: 2,
      baseBackoffMs: 5,
      fetchImpl: async () => {
        calls += 1;
        if (calls < 3) {
          return new Response(JSON.stringify({ error: "Temporarily down" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({ id: "grp_123", name: "Hepfol - Brand" }),
          {
            status: 201,
            headers: { "Content-Type": "application/json" },
          },
        );
      },
    });

    const group = await client.createProfileGroup("Hepfol - Brand");
    assert.equal(calls, 3);
    assert.equal(group.id, "grp_123");
    assert.equal(group.name, "Hepfol - Brand");
  });

  it("does not retry non-retryable 400/401 responses and maps friendly error", async () => {
    let calls = 0;

    const client = createPostproxyClient({
      apiKey: "test-key",
      maxRetries: 3,
      baseBackoffMs: 5,
      fetchImpl: async () => {
        calls += 1;
        return new Response(
          JSON.stringify({ error_code: "already_connected", error: "Exists" }),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      },
    });

    await assert.rejects(
      () =>
        client.initializeConnection("grp_123", {
          platform: "instagram",
          redirectUrl: "http://localhost:4000/api/postproxy/callback?state=abc",
          onboarding: "instagram",
        }),
      (err: unknown) => {
        assert.ok(err instanceof PostproxyApiError);
        assert.equal(err.status, 400);
        assert.equal(err.code, "already_connected");
        assert.match(err.userMessage, /already connected/i);
        return true;
      },
    );
    assert.equal(calls, 1);
  });

  it("sends onboarding only for instagram and parses placements including LinkedIn null id", async () => {
    const seenBodies: Array<Record<string, unknown>> = [];

    const client = createPostproxyClient({
      apiKey: "test-key",
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (init?.body) {
          seenBodies.push(JSON.parse(String(init.body)));
        }
        if (url.includes("/initialize_connection")) {
          return new Response(
            JSON.stringify({ url: "https://oauth.example.com/auth" }),
            { status: 200 },
          );
        }
        if (url.endsWith("/placements")) {
          return new Response(
            JSON.stringify({
              data: [
                { id: null, name: "Personal Profile", type: "personal" },
                { id: "110810308", name: "Hepfol Org", type: "organization" },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(null, { status: 204 });
      },
    });

    const ig = await client.initializeConnection("grp_1", {
      platform: "instagram",
      redirectUrl: "http://localhost:4000/api/postproxy/callback?state=1",
      onboarding: "facebook",
    });
    assert.equal(ig.url, "https://oauth.example.com/auth");
    assert.equal(seenBodies[0].onboarding, "facebook");

    const li = await client.initializeConnection("grp_1", {
      platform: "linkedin",
      redirectUrl: "http://localhost:4000/api/postproxy/callback?state=2",
      onboarding: "instagram",
    });
    assert.equal(li.url, "https://oauth.example.com/auth");
    assert.equal(seenBodies[1].onboarding, undefined);

    const placements = await client.getPlacements("prof_1");
    assert.equal(placements.length, 2);
    assert.equal(placements[0].id, null);
    assert.equal(placements[0].type, "personal");
    assert.equal(placements[1].id, "110810308");
  });

  it("scopes post creation to a profile group and uses Postproxy's platform-delete endpoint", async () => {
    const calls: Array<{
      url: string;
      method: string | undefined;
      body: string | undefined;
    }> = [];
    const client = createPostproxyClient({
      apiKey: "test-key",
      fetchImpl: async (input, init) => {
        calls.push({
          url: String(input),
          method: init?.method,
          body: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(JSON.stringify({ id: "provider-post-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });

    await client.createPost(
      {
        post: { body: "Hello", draft: true },
        profiles: ["prof_1"],
        media: [],
        platforms: { twitter: {} },
      },
      "grp_1",
    );
    await client.deletePostOnPlatform("provider-post-1", "grp_1");

    assert.match(calls[0]?.url ?? "", /profile_group_id=grp_1/);
    assert.equal(calls[0]?.method, "POST");
    assert.deepEqual(JSON.parse(calls[0]?.body ?? "{}"), {
      post: { body: "Hello", draft: true },
      profiles: ["prof_1"],
      media: [],
      platforms: { twitter: {} },
    });
    assert.match(
      calls[1]?.url ?? "",
      /\/api\/posts\/provider-post-1\/delete_on_platform\?profile_group_id=grp_1/,
    );
    assert.equal(calls[1]?.method, "POST");
  });

  it("deletes a Postproxy webhook by its provider ID", async () => {
    let requestUrl = "";
    let requestMethod: string | undefined;
    const client = createPostproxyClient({
      apiKey: "test-key",
      fetchImpl: async (input, init) => {
        requestUrl = String(input);
        requestMethod = init?.method;
        return new Response(JSON.stringify({ deleted: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });

    const result = await client.deleteWebhook("wh_123");

    assert.match(requestUrl, /\/api\/webhooks\/wh_123$/);
    assert.equal(requestMethod, "DELETE");
    assert.deepEqual(result, { deleted: true });
  });
});
