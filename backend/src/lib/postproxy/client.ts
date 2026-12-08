import { z } from "zod";
import { env } from "../../config/env";
import {
  PostproxyApiError,
  mapPostproxyErrorMessage,
  postproxyInitializeConnectionResponseSchema,
  postproxyPlacementSchema,
  postproxyProfileGroupSchema,
  postproxyProfileSchema,
  type InitializeConnectionInput,
  type PostproxyClientConfig,
  type PostproxyPlacement,
  type PostproxyProfile,
  type PostproxyProfileGroup,
} from "./types";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_BACKOFF_MS = 300;
const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(
  attempt: number,
  baseBackoffMs: number,
  retryAfterHeader?: string | null,
): number {
  if (retryAfterHeader) {
    const seconds = Number.parseFloat(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 10_000);
    }
  }
  const exponential = baseBackoffMs * 2 ** attempt;
  const jitter = Math.floor(Math.random() * Math.max(50, baseBackoffMs));
  return Math.min(exponential + jitter, 8_000);
}

function unwrapArrayPayload(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "object" && raw !== null) {
    const record = raw as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data;
    if (Array.isArray(record.targets)) return record.targets;
    if (Array.isArray(record.profiles)) return record.profiles;
    if (Array.isArray(record.placements)) return record.placements;
    if (Array.isArray(record.profile_groups)) return record.profile_groups;
  }
  return [];
}

function unwrapObjectPayload(raw: unknown): unknown {
  if (typeof raw === "object" && raw !== null && "data" in raw) {
    const inner = (raw as { data: unknown }).data;
    if (typeof inner === "object" && inner !== null && !Array.isArray(inner)) {
      return inner;
    }
  }
  return raw;
}

function extractErrorDetails(
  payload: unknown,
  status: number,
): { code: string; message: string } {
  if (typeof payload === "object" && payload !== null) {
    const record = payload as Record<string, unknown>;
    const rawCode =
      typeof record.error_code === "string"
        ? record.error_code
        : typeof record.code === "string"
          ? record.code
          : undefined;
    const rawMessage =
      typeof record.error === "string"
        ? record.error
        : typeof record.message === "string"
          ? record.message
          : undefined;

    if (rawCode || rawMessage) {
      return {
        code: rawCode ?? (status === 429 ? "rate_limited" : "postproxy_error"),
        message: rawMessage ?? `Postproxy API failed with status ${status}.`,
      };
    }
  }

  return {
    code:
      status === 401
        ? "unauthorized"
        : status === 429
          ? "rate_limited"
          : "postproxy_error",
    message: `Postproxy API failed with status ${status}.`,
  };
}

export function createPostproxyClient(config: PostproxyClientConfig) {
  const apiKey = config.apiKey;
  const baseUrl = (config.baseUrl ?? "https://api.postproxy.dev").replace(
    /\/+$/,
    "",
  );
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseBackoffMs = config.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
  const fetchImpl = config.fetchImpl ?? fetch;

  async function request<T>(
    path: string,
    options: {
      method?: "GET" | "POST" | "PATCH" | "DELETE";
      body?: unknown;
      query?: Record<
        string,
        string | number | boolean | readonly string[] | undefined
      >;
      parse: (raw: unknown) => T;
    },
  ): Promise<T> {
    const method = options.method ?? "GET";
    const url = new URL(`${baseUrl}${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) url.searchParams.append(`${key}[]`, item);
      } else {
        url.searchParams.set(key, String(value));
      }
    }
    const hasBody = options.body !== undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
            ...(hasBody ? { "Content-Type": "application/json" } : {}),
          },
          body: hasBody ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });

        clearTimeout(timer);

        const text = await response.text();
        let parsedJson: unknown = null;
        if (text) {
          try {
            parsedJson = JSON.parse(text) as unknown;
          } catch {
            parsedJson = null;
          }
        }

        if (!response.ok) {
          const { code, message } = extractErrorDetails(
            parsedJson,
            response.status,
          );
          const retryable = RETRYABLE_HTTP_STATUSES.has(response.status);

          if (retryable && attempt < maxRetries) {
            await sleep(
              computeBackoffMs(
                attempt,
                baseBackoffMs,
                response.headers.get("retry-after"),
              ),
            );
            continue;
          }

          throw new PostproxyApiError({
            message,
            status: response.status,
            code,
            retryable,
            userMessage: mapPostproxyErrorMessage(code, message),
          });
        }

        return options.parse(parsedJson);
      } catch (error) {
        clearTimeout(timer);

        if (error instanceof PostproxyApiError) {
          throw error;
        }

        const isAbort = error instanceof Error && error.name === "AbortError";
        const isTransient = isAbort || error instanceof TypeError;

        if (isTransient && attempt < maxRetries) {
          await sleep(computeBackoffMs(attempt, baseBackoffMs));
          continue;
        }

        throw new PostproxyApiError({
          message: isAbort
            ? "Postproxy request timed out."
            : error instanceof Error
              ? error.message
              : "Network error contacting Postproxy.",
          status: 502,
          code: isAbort ? "timeout" : "network_error",
          retryable: true,
          userMessage:
            "Unable to reach social connection provider. Please try again.",
        });
      }
    }

    throw new PostproxyApiError({
      message: "Postproxy request exhausted retries.",
      status: 502,
      code: "retry_exhausted",
      retryable: true,
    });
  }

  return {
    createProfileGroup(name: string): Promise<PostproxyProfileGroup> {
      return request("/api/profile_groups", {
        method: "POST",
        body: { profile_group: { name } },
        parse: (raw) =>
          postproxyProfileGroupSchema.parse(unwrapObjectPayload(raw)),
      });
    },

    listProfileGroups(): Promise<PostproxyProfileGroup[]> {
      return request("/api/profile_groups", {
        method: "GET",
        parse: (raw) =>
          z.array(postproxyProfileGroupSchema).parse(unwrapArrayPayload(raw)),
      });
    },

    initializeConnection(
      groupId: string,
      input: InitializeConnectionInput,
    ): Promise<{ url: string }> {
      const body: Record<string, unknown> = {
        platform: input.platform,
        redirect_url: input.redirectUrl,
      };

      if (input.platform === "instagram" && input.onboarding) {
        body.onboarding = input.onboarding;
      }

      return request(
        `/api/profile_groups/${encodeURIComponent(groupId)}/initialize_connection`,
        {
          method: "POST",
          body,
          parse: (raw) =>
            postproxyInitializeConnectionResponseSchema.parse(
              unwrapObjectPayload(raw),
            ),
        },
      );
    },

    listProfiles(profileGroupId?: string): Promise<PostproxyProfile[]> {
      const qs = profileGroupId
        ? `?profile_group_id=${encodeURIComponent(profileGroupId)}`
        : "";
      return request(`/api/profiles${qs}`, {
        method: "GET",
        parse: (raw) =>
          z.array(postproxyProfileSchema).parse(unwrapArrayPayload(raw)),
      });
    },

    getProfile(profileId: string): Promise<PostproxyProfile> {
      return request(`/api/profiles/${encodeURIComponent(profileId)}`, {
        method: "GET",
        parse: (raw) => postproxyProfileSchema.parse(unwrapObjectPayload(raw)),
      });
    },

    getPlacements(profileId: string): Promise<PostproxyPlacement[]> {
      return request(
        `/api/profiles/${encodeURIComponent(profileId)}/placements`,
        {
          method: "GET",
          parse: (raw) =>
            z.array(postproxyPlacementSchema).parse(unwrapArrayPayload(raw)),
        },
      );
    },

    deleteProfile(profileId: string): Promise<void> {
      return request(`/api/profiles/${encodeURIComponent(profileId)}`, {
        method: "DELETE",
        parse: () => undefined,
      });
    },

    listPosts(query: {
      profile_group_id: string;
      page?: number;
      per_page?: number;
      status?: string;
      scheduled_after?: string;
      include_media?: boolean;
    }): Promise<Record<string, unknown>> {
      return request("/api/posts", {
        query,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    getPost(postId: string, profileGroupId: string): Promise<Record<string, unknown>> {
      return request(`/api/posts/${encodeURIComponent(postId)}`, {
        query: { profile_group_id: profileGroupId },
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    createPost(
      body: Record<string, unknown>,
      profileGroupId?: string,
    ): Promise<Record<string, unknown>> {
      return request("/api/posts", {
        method: "POST",
        query: { profile_group_id: profileGroupId },
        body,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    updatePost(
      postId: string,
      profileGroupId: string,
      body: Record<string, unknown>,
    ): Promise<Record<string, unknown>> {
      return request(`/api/posts/${encodeURIComponent(postId)}`, {
        method: "PATCH",
        query: { profile_group_id: profileGroupId },
        body,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    publishDraft(postId: string, profileGroupId: string): Promise<Record<string, unknown>> {
      return request(`/api/posts/${encodeURIComponent(postId)}/publish`, {
        method: "POST",
        query: { profile_group_id: profileGroupId },
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    deletePost(
      postId: string,
      profileGroupId: string,
    ): Promise<Record<string, unknown>> {
      return request(`/api/posts/${encodeURIComponent(postId)}`, {
        method: "DELETE",
        query: {
          profile_group_id: profileGroupId,
        },
        parse: (raw) =>
          raw === null
            ? {}
            : z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    deletePostOnPlatform(
      postId: string,
      profileGroupId: string,
    ): Promise<Record<string, unknown>> {
      return request(
        `/api/posts/${encodeURIComponent(postId)}/delete_on_platform`,
        {
          method: "POST",
          query: { profile_group_id: profileGroupId },
          parse: (raw) =>
            raw === null
              ? {}
              : z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
        },
      );
    },

    listComments(
      postId: string,
      profileId: string,
      query: { page?: number; per_page?: number; from?: string; to?: string } = {},
    ): Promise<Record<string, unknown>> {
      return request(`/api/posts/${encodeURIComponent(postId)}/comments`, {
        query: { profile_id: profileId, ...query },
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    createComment(
      postId: string,
      profileId: string,
      body: Record<string, unknown>,
    ): Promise<Record<string, unknown>> {
      return request(`/api/posts/${encodeURIComponent(postId)}/comments`, {
        method: "POST",
        query: { profile_id: profileId },
        body,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    commentAction(
      postId: string,
      commentId: string,
      profileId: string,
      action: "edit" | "delete" | "hide" | "unhide" | "like" | "unlike" | "pin" | "unpin",
      body?: Record<string, unknown>,
    ): Promise<Record<string, unknown>> {
      const method = action === "edit" ? "PATCH" : action === "delete" ? "DELETE" : "POST";
      const suffix =
        action === "edit" || action === "delete" ? "" : `/${action}`;
      return request(
        `/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}${suffix}`,
        {
          method,
          query: { profile_id: profileId },
          body,
          parse: (raw) =>
            raw === null
              ? {}
              : z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
        },
      );
    },

    listProfileComments(
      profileId: string,
      query: {
        placement_id?: string;
        page?: number;
        per_page?: number;
      } = {},
    ): Promise<Record<string, unknown>> {
      return request(`/api/profiles/${encodeURIComponent(profileId)}/comments`, {
        query,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    createProfileComment(
      profileId: string,
      body: Record<string, unknown>,
    ): Promise<Record<string, unknown>> {
      return request(`/api/profiles/${encodeURIComponent(profileId)}/comments`, {
        method: "POST",
        body,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    deleteProfileComment(
      profileId: string,
      commentId: string,
    ): Promise<Record<string, unknown>> {
      return request(
        `/api/profiles/${encodeURIComponent(profileId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: "DELETE",
          parse: (raw) =>
            raw === null
              ? {}
              : z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
        },
      );
    },

    createWebhook(body: Record<string, unknown>): Promise<Record<string, unknown>> {
      return request("/api/webhooks", {
        method: "POST",
        body,
        parse: (raw) =>
          z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },

    deleteWebhook(webhookId: string): Promise<Record<string, unknown>> {
      return request(`/api/webhooks/${encodeURIComponent(webhookId)}`, {
        method: "DELETE",
        parse: (raw) =>
          raw === null
            ? {}
            : z.record(z.string(), z.unknown()).parse(unwrapObjectPayload(raw)),
      });
    },
  };
}

export type PostproxyClient = ReturnType<typeof createPostproxyClient>;

export const postproxyClient = createPostproxyClient({
  apiKey: env.postproxyApiKey,
  baseUrl: env.postproxyApiBaseUrl,
});
