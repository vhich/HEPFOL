import { apiRequest, toJsonBody } from "./client";
import type { ApiEnvelope, PostBundle, SocialChannel } from "./types";
import type {
  PublishingListResponse,
  PublishingPostInput,
  PublishingPostUpdateInput,
} from "./types";

export type {
  PublishingListResponse,
  PublishingPostInput,
  PublishingPostUpdateInput,
  PublishingTargetInput,
} from "./types";

function workspacePath(workspaceId: string) {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listPosts(
  workspaceId: string,
  status?: string,
): Promise<PublishingListResponse> {
  const query = new URLSearchParams({ perPage: "100" });
  if (status) query.set("status", status);
  return apiRequest(`${workspacePath(workspaceId)}/posts?${query}`);
}

export function createPost(workspaceId: string, input: PublishingPostInput) {
  return apiRequest<ApiEnvelope<{
    bundle: PostBundle;
    outcomes: Array<{ targetId: string; success: boolean; error?: string }>;
  }>>(`${workspacePath(workspaceId)}/posts`, {
    method: "POST",
    body: toJsonBody(input),
  });
}

export function updatePost(
  workspaceId: string,
  postId: string,
  input: PublishingPostUpdateInput,
) {
  return apiRequest<ApiEnvelope<{
    bundle: PostBundle;
    outcomes: Array<{ targetId: string; success: boolean; error?: string }>;
  }>>(`${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}`, {
    method: "PATCH",
    body: toJsonBody(input),
  });
}

export function publishPost(workspaceId: string, postId: string) {
  return apiRequest<ApiEnvelope<{
    bundle: PostBundle;
    outcomes: Array<{ targetId: string; success: boolean; error?: string }>;
  }>>(
    `${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}/publish`,
    { method: "POST" },
  );
}

export function cancelPost(workspaceId: string, postId: string) {
  return apiRequest<ApiEnvelope<PostBundle>>(
    `${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}/cancel`,
    { method: "POST" },
  );
}

export function deletePost(
  workspaceId: string,
  postId: string,
  deleteOnPlatform = false,
) {
  const query = deleteOnPlatform ? "?deleteOnPlatform=true" : "";
  return apiRequest<ApiEnvelope<Record<string, never>>>(
    `${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}${query}`,
    { method: "DELETE" },
  );
}

export function uploadPublishingMedia(workspaceId: string, file: File) {
  const body = new FormData();
  body.append("file", file, file.name);
  return apiRequest<ApiEnvelope<{
    media: {
      url: string;
      filename: string;
      contentType: string;
      mediaType: "image" | "video";
    };
  }>>(`${workspacePath(workspaceId)}/media`, { method: "POST", body });
}

export function listPostComments(
  workspaceId: string,
  postId: string,
  targetId: string,
) {
  return apiRequest<ApiEnvelope<{ comments: { data?: unknown[] } }>>(
    `${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}/targets/${encodeURIComponent(targetId)}/comments`,
  );
}

export function replyToPostComment(
  workspaceId: string,
  postId: string,
  targetId: string,
  body: string,
  parentId?: string,
) {
  return apiRequest<ApiEnvelope<{ comment: Record<string, unknown> }>>(
    `${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}/targets/${encodeURIComponent(targetId)}/comments`,
    {
      method: "POST",
      body: toJsonBody({ body, ...(parentId ? { parentId } : {}) }),
    },
  );
}

export function actOnPostComment(
  workspaceId: string,
  postId: string,
  targetId: string,
  commentId: string,
  action: "edit" | "delete" | "hide" | "unhide" | "like" | "unlike" | "pin" | "unpin",
  body?: string,
) {
  return apiRequest<ApiEnvelope<{ result: Record<string, unknown> }>>(
    `${workspacePath(workspaceId)}/posts/${encodeURIComponent(postId)}/targets/${encodeURIComponent(targetId)}/comments/${encodeURIComponent(commentId)}/actions`,
    {
      method: "POST",
      body: toJsonBody({ action, ...(body ? { body } : {}) }),
    },
  );
}

export function listProfileComments(
  workspaceId: string,
  accountId: string,
  placementId?: string,
) {
  const query = placementId
    ? `?placementId=${encodeURIComponent(placementId)}`
    : "";
  return apiRequest<ApiEnvelope<{ comments: { data?: unknown[] } }>>(
    `${workspacePath(workspaceId)}/social-accounts/${encodeURIComponent(accountId)}/comments${query}`,
  );
}

export function replyToProfileComment(
  workspaceId: string,
  accountId: string,
  body: string,
  parentId: string,
) {
  return apiRequest<ApiEnvelope<{ comment: Record<string, unknown> }>>(
    `${workspacePath(workspaceId)}/social-accounts/${encodeURIComponent(accountId)}/comments`,
    { method: "POST", body: toJsonBody({ body, parentId }) },
  );
}

export function deleteProfileComment(
  workspaceId: string,
  accountId: string,
  commentId: string,
) {
  return apiRequest<ApiEnvelope<{ result: Record<string, unknown> }>>(
    `${workspacePath(workspaceId)}/social-accounts/${encodeURIComponent(accountId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE" },
  );
}

export function commentSupport(platform: SocialChannel) {
  return ["facebook", "instagram", "threads", "tiktok"].includes(platform);
}
