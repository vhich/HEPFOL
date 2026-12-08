import { PostproxyApiError, type PostproxyClient, type PostproxyPlatform, postproxyClient } from "../../lib/postproxy";
import { entitlementPolicy } from "../../policies/entitlement.policy";
import {
  assertUniqueTargets,
  buildPostproxyCreatePostPayload,
  parseAndValidatePlatformOptions,
  type CreatePostInput,
  type UpdatePostInput,
} from "./platform-options";
import {
  createSupabasePublishingDb,
  isPostproxyPlatform,
  type PostRecord,
  type PostTargetRecord,
  type PublishingAccount,
  type PublishingDb,
  type PublishingPlacement,
  type WorkspaceRole,
} from "./db";

export class PublishingServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "PublishingServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

type PostBundle = { post: PostRecord; targets: PostTargetRecord[] };
type TargetOutcome = {
  targetId: string;
  success: boolean;
  error?: string;
  providerPostId?: string;
};

function providerStatus(
  response: Record<string, unknown>,
  fallback: string,
): string {
  return typeof response.status === "string" ? response.status : fallback;
}

function getProviderPlatform(
  response: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!Array.isArray(response.platforms)) return undefined;
  return response.platforms.find(
    (item): item is Record<string, unknown> =>
      typeof item === "object" && item !== null,
  );
}

function readableError(error: unknown): string {
  if (error instanceof PostproxyApiError) return error.userMessage;
  if (error instanceof Error) return error.message;
  return "Unknown error publishing this target.";
}

function ensureSupportedAccount(
  account: PublishingAccount,
): asserts account is PublishingAccount & { platform: PostproxyPlatform } {
  if (!isPostproxyPlatform(account.platform)) {
    throw new PublishingServiceError(
      `The connected ${account.platform} account is not supported for publishing.`,
      400,
      "unsupported_platform",
    );
  }
  if (account.status !== "active") {
    throw new PublishingServiceError(
      `The ${account.account_name} account is not active.`,
      409,
      "account_inactive",
    );
  }
}

export function createPublishingService(deps?: {
  db?: PublishingDb;
  postproxy?: PostproxyClient;
  policy?: Pick<typeof entitlementPolicy, "assertCanScheduleOrPublish">;
}) {
  const db = deps?.db ?? createSupabasePublishingDb();
  const postproxy = deps?.postproxy ?? postproxyClient;
  const policy = deps?.policy ?? entitlementPolicy;

  async function requireWorkspace(
    userId: string,
    workspaceId: string,
  ): Promise<{ workspace: NonNullable<Awaited<ReturnType<PublishingDb["getWorkspaceRole"]>>>["workspace"]; role: WorkspaceRole }> {
    const result = await db.getWorkspaceRole(userId, workspaceId);
    if (!result) {
      throw new PublishingServiceError(
        "Workspace not found.",
        404,
        "workspace_not_found",
      );
    }
    return result;
  }

  function requireRole(role: WorkspaceRole, roles: readonly WorkspaceRole[]) {
    if (!roles.includes(role)) {
      throw new PublishingServiceError(
        "You do not have permission to perform this action.",
        403,
        "insufficient_workspace_role",
      );
    }
  }

  function requireProfileGroupId(
    workspace: { postproxy_profile_group_id: string | null },
  ): string {
    if (!workspace.postproxy_profile_group_id) {
      throw new PublishingServiceError(
        "This workspace has no Postproxy profile group yet. Connect a social account first.",
        409,
        "profile_group_missing",
      );
    }
    return workspace.postproxy_profile_group_id;
  }

  function resolveTarget(
    target: CreatePostInput["targets"][number],
    accounts: PublishingAccount[],
    placements: PublishingPlacement[],
  ): {
    account: PublishingAccount & { platform: PostproxyPlatform };
    placement?: PublishingPlacement;
  } {
    const account = accounts.find(
      (item) => item.id === target.connectedAccountId,
    );
    if (!account) {
      throw new PublishingServiceError(
        "A selected social account does not belong to this workspace.",
        400,
        "invalid_connected_account",
      );
    }
    ensureSupportedAccount(account);

    const accountPlacements = placements.filter(
      (item) => item.connected_account_id === account.id,
    );
    const placement = target.placementId
      ? accountPlacements.find((item) => item.id === target.placementId)
      : undefined;
    if (target.placementId && !placement) {
      throw new PublishingServiceError(
        "A selected placement does not belong to its connected account.",
        400,
        "invalid_placement",
      );
    }
    if (
      account.platform === "facebook" &&
      (!placement || placement.destination_type !== "page")
    ) {
      throw new PublishingServiceError(
        "Select a Facebook Page for each Facebook post.",
        400,
        "facebook_page_required",
      );
    }
    if (placement && placement.platform !== account.platform) {
      throw new PublishingServiceError(
        "The selected placement does not match the connected account platform.",
        400,
        "placement_platform_mismatch",
      );
    }
    return { account, placement };
  }

  function optionsFor(
    platform: PostproxyPlatform,
    options: Record<string, unknown> | undefined,
    placement: PublishingPlacement | undefined,
    media: string[],
    body: string,
  ) {
    return parseAndValidatePlatformOptions(
      platform,
      options,
      {
        platform,
        hasPlacement: Boolean(placement),
        placementDestinationType: placement?.destination_type,
        placementExternalId: placement?.external_id,
      },
      media,
      body,
    );
  }

  function pickProviderPlatformFields(
    response: Record<string, unknown>,
  ): {
    status?: string;
    error?: string;
    permalink?: string;
    platformPostId?: string;
  } {
    const platform = getProviderPlatform(response);
    if (!platform) return {};
    return {
      ...(typeof platform.status === "string"
        ? { status: platform.status }
        : {}),
      ...(typeof platform.error === "string" ? { error: platform.error } : {}),
      ...(typeof platform.permalink === "string"
        ? { permalink: platform.permalink }
        : {}),
      ...(typeof platform.platform_post_id === "string"
        ? { platformPostId: platform.platform_post_id }
        : {}),
    };
  }

  async function create(
    userId: string,
    workspaceId: string,
    input: CreatePostInput,
  ): Promise<{ bundle: PostBundle; outcomes: TargetOutcome[] }> {
    assertUniqueTargets(input.targets);
    const { workspace, role } = await requireWorkspace(userId, workspaceId);
    const targetSchedules = input.targets.map(
      (target) => target.scheduledAt ?? input.scheduledAt ?? null,
    );
    const hasScheduledTarget = targetSchedules.some((scheduledAt) => scheduledAt);
    const hasImmediateTarget = targetSchedules.some((scheduledAt) => !scheduledAt);
    if (input.scheduledAt && new Date(input.scheduledAt).getTime() <= Date.now()) {
      throw new PublishingServiceError(
        "Scheduled publication time must be in the future.",
        400,
        "invalid_schedule_time",
      );
    }
    if (targetSchedules.some(
      (scheduledAt) => scheduledAt && new Date(scheduledAt).getTime() <= Date.now(),
    )) {
      throw new PublishingServiceError(
        "Each target schedule must be in the future.",
        400,
        "invalid_schedule_time",
      );
    }
    if (!input.draft && hasImmediateTarget) {
      requireRole(role, ["owner", "admin", "publisher"]);
    } else {
      requireRole(role, ["owner", "admin", "editor", "publisher"]);
    }
    if (
      input.draft &&
      (input.scheduledAt || input.targets.some((target) => target.scheduledAt))
    ) {
      throw new PublishingServiceError(
        "A draft cannot also have a scheduled publication time.",
        400,
        "draft_cannot_be_scheduled",
      );
    }
    if (!input.draft) {
      await policy.assertCanScheduleOrPublish(userId);
    }
    const profileGroupId = requireProfileGroupId(workspace);
    const { accounts, placements } = await db.listTargets(workspaceId);
    const resolved = input.targets.map((target) => ({
      input: target,
      ...resolveTarget(target, accounts, placements),
    }));

    const prepared = resolved.map(({ input: target, account, placement }) => {
      const body = target.caption ?? input.body;
      const media = target.media ?? input.media;
      const platformOptions = optionsFor(
        account.platform,
        target.platformOptions,
        placement,
        media,
        body,
      );
      return { target, account, placement, body, media, platformOptions };
    });

    const post = await db.createPost({
      workspaceId,
      userId,
      body: input.body,
      media: input.media,
      scheduledAt: input.scheduledAt ?? null,
      status: input.draft
        ? "draft"
        : hasScheduledTarget
          ? "scheduled"
          : "processing",
    });

    let localTargets: PostTargetRecord[];
    try {
      localTargets = await db.createTargets(
        prepared.map(
          ({ target, account, placement, body, media, platformOptions }) => ({
            post_id: post.id,
            workspace_id: workspaceId,
            connected_account_id: account.id,
            placement_id: placement?.id ?? null,
            platform: account.platform,
            account_name: account.account_name,
            postproxy_profile_id: account.postproxy_profile_id,
            postproxy_placement_id:
              placement?.postproxy_placement_id ?? null,
            placement_external_id: placement?.external_id ?? null,
            caption_override: target.caption ?? null,
            media_override: target.media ?? null,
            scheduled_at: target.scheduledAt ?? input.scheduledAt ?? null,
            platform_overrides: platformOptions,
            postproxy_post_id: null,
            postproxy_platform_post_id: null,
            status: input.draft ? "draft" : hasScheduledTarget ? "scheduled" : "pending",
            platform_status: null,
            error: null,
            permalink: null,
            response_payload: {
              body,
              media,
            },
          }),
        ),
      );
    } catch (error) {
      console.error("[postproxy:posts:create:rollback]", {
        userId,
        workspaceId,
        postId: post.id,
        error,
      });
      await db.deletePost(workspaceId, post.id);
      throw error;
    }

    const outcomes: TargetOutcome[] = [];
    for (let index = 0; index < prepared.length; index += 1) {
      const preparedTarget = prepared[index];
      const localTarget = localTargets[index];
      if (!preparedTarget || !localTarget) continue;
      const targetScheduledAt =
        preparedTarget.target.scheduledAt ?? input.scheduledAt ?? null;
      try {
        const remote = await postproxy.createPost(
          buildPostproxyCreatePostPayload({
            body: preparedTarget.body,
            profileId: preparedTarget.account.postproxy_profile_id,
            platform: preparedTarget.account.platform,
            media: preparedTarget.media,
            scheduledAt: targetScheduledAt,
            draft: input.draft,
            platformOptions: preparedTarget.platformOptions,
          }),
          profileGroupId,
        );
        const providerPlatform = pickProviderPlatformFields(remote);
        const remoteStatus = providerStatus(remote, input.draft ? "draft" : "pending");
        const providerPostId =
          typeof remote.id === "string" ? remote.id : null;
        await db.updateTarget(workspaceId, localTarget.id, {
          postproxy_post_id: providerPostId,
          postproxy_platform_post_id: providerPlatform.platformPostId ?? null,
          status: providerPlatform.status ?? remoteStatus,
          platform_status: providerPlatform.status ?? null,
          error: providerPlatform.error ?? null,
          permalink: providerPlatform.permalink ?? null,
          response_payload: remote,
        });
        outcomes.push({
          targetId: localTarget.id,
          success: true,
          ...(providerPostId ? { providerPostId } : {}),
        });
      } catch (error) {
        console.error("[postproxy:posts:create_target_failed]", {
          userId,
          workspaceId,
          targetId: localTarget.id,
          platform: preparedTarget.account.platform,
          error,
        });
        const message = readableError(error);
        await db.updateTarget(workspaceId, localTarget.id, {
          status: "failed",
          error: message,
        });
        outcomes.push({ targetId: localTarget.id, success: false, error: message });
      }
    }

    const failed = outcomes.filter((outcome) => !outcome.success).length;
    await db.updatePost(workspaceId, post.id, {
      status:
        failed === outcomes.length
          ? "failed"
          : failed > 0
            ? "partial_failed"
            : input.draft
              ? "draft"
              : hasScheduledTarget
                ? "scheduled"
                : "processing",
    });
    const bundle = await db.getPost(workspaceId, post.id);
    if (!bundle) {
      throw new PublishingServiceError(
        "The post was created but could not be loaded.",
        500,
        "post_reload_failed",
      );
    }
    return { bundle, outcomes };
  }

  async function list(
    userId: string,
    workspaceId: string,
    options: { status?: string; page: number; perPage: number },
  ) {
    const { workspace } = await requireWorkspace(userId, workspaceId);
    const local = () => db.listPosts(workspaceId, options);
    if (!workspace.postproxy_profile_group_id) return local();

    try {
      const providerPosts = await postproxy.listPosts({
        profile_group_id: workspace.postproxy_profile_group_id,
        page: options.page,
        per_page: options.perPage,
        status: options.status,
      });
      return { ...(await local()), postproxy: providerPosts };
    } catch (error) {
      if (!(error instanceof PostproxyApiError)) throw error;
      console.error("[postproxy:posts:list_fallback]", {
        userId,
        workspaceId,
        status: error.status,
        code: error.code,
        message: error.message,
        error,
      });
      return local();
    }
  }

  async function get(
    userId: string,
    workspaceId: string,
    postId: string,
  ): Promise<PostBundle & { postproxy?: Record<string, unknown>[] }> {
    const { workspace } = await requireWorkspace(userId, workspaceId);
    const bundle = await db.getPost(workspaceId, postId);
    if (!bundle) {
      throw new PublishingServiceError("Post not found.", 404, "post_not_found");
    }
    if (!workspace.postproxy_profile_group_id) return bundle;
    const providerIds = bundle.targets
      .map((target) => target.postproxy_post_id)
      .filter((id): id is string => Boolean(id));
    if (providerIds.length === 0) return bundle;
    try {
      const providerResponse = await Promise.all(
        providerIds.map((id) =>
          postproxy.getPost(id, workspace.postproxy_profile_group_id!),
        ),
      );
      return { ...bundle, postproxy: providerResponse };
    } catch (error) {
      if (!(error instanceof PostproxyApiError)) throw error;
      console.error("[postproxy:posts:get_fallback]", {
        userId,
        workspaceId,
        postId,
        status: error.status,
        code: error.code,
        message: error.message,
        error,
      });
      return bundle;
    }
  }

  async function publish(
    userId: string,
    workspaceId: string,
    postId: string,
  ): Promise<{ bundle: PostBundle; outcomes: TargetOutcome[] }> {
    const { workspace, role } = await requireWorkspace(userId, workspaceId);
    requireRole(role, ["owner", "admin", "publisher"]);
    await policy.assertCanScheduleOrPublish(userId);
    const profileGroupId = requireProfileGroupId(workspace);
    const bundle = await db.getPost(workspaceId, postId);
    if (!bundle) {
      throw new PublishingServiceError("Post not found.", 404, "post_not_found");
    }
    if (bundle.post.status !== "draft") {
      throw new PublishingServiceError(
        "Only draft posts can be published immediately.",
        409,
        "post_not_draft",
      );
    }

    const outcomes: TargetOutcome[] = [];
    for (const target of bundle.targets) {
      if (!target.postproxy_post_id) {
        outcomes.push({
          targetId: target.id,
          success: false,
          error: "This target has no Postproxy draft to publish.",
        });
        continue;
      }
      try {
        const response = await postproxy.publishDraft(
          target.postproxy_post_id,
          profileGroupId,
        );
        const providerPlatform = pickProviderPlatformFields(response);
        await db.updateTarget(workspaceId, target.id, {
          status: providerPlatform.status ?? providerStatus(response, "processing"),
          platform_status: providerPlatform.status ?? null,
          error: providerPlatform.error ?? null,
          permalink: providerPlatform.permalink ?? target.permalink,
          response_payload: response,
        });
        outcomes.push({ targetId: target.id, success: true });
      } catch (error) {
        const message = readableError(error);
        console.error("[postproxy:posts:publish_target_failed]", {
          userId,
          workspaceId,
          targetId: target.id,
          platform: target.platform,
          error,
        });
        await db.updateTarget(workspaceId, target.id, {
          status: "failed",
          error: message,
        });
        outcomes.push({ targetId: target.id, success: false, error: message });
      }
    }
    const failures = outcomes.filter((outcome) => !outcome.success).length;
    await db.updatePost(workspaceId, postId, {
      status:
        failures === outcomes.length
          ? "failed"
          : failures > 0
            ? "partial_failed"
            : "processing",
    });
    const updated = await db.getPost(workspaceId, postId);
    if (!updated) {
      throw new PublishingServiceError(
        "The post was published but could not be loaded.",
        500,
        "post_reload_failed",
      );
    }
    return { bundle: updated, outcomes };
  }

  async function update(
    userId: string,
    workspaceId: string,
    postId: string,
    input: UpdatePostInput,
  ): Promise<{ bundle: PostBundle; outcomes: TargetOutcome[] }> {
    const { workspace, role } = await requireWorkspace(userId, workspaceId);
    const bundle = await db.getPost(workspaceId, postId);
    if (!bundle) {
      throw new PublishingServiceError("Post not found.", 404, "post_not_found");
    }
    if (!["draft", "scheduled"].includes(bundle.post.status)) {
      throw new PublishingServiceError(
        "Only draft or scheduled posts can be edited.",
        409,
        "post_not_editable",
      );
    }
    if (role === "editor" && bundle.post.created_by !== userId) {
      throw new PublishingServiceError(
        "Editors can only edit posts they created.",
        403,
        "post_not_owned",
      );
    }
    requireRole(role, ["owner", "admin", "editor", "publisher"]);
    if (
      input.scheduledAt ||
      input.targets?.some((target) => target.scheduledAt)
    ) {
      await policy.assertCanScheduleOrPublish(userId);
    }
    const profileGroupId = requireProfileGroupId(workspace);
    const targetInputs = new Map((input.targets ?? []).map((target) => [target.id, target]));
    for (const targetInput of targetInputs.values()) {
      if (!bundle.targets.some((target) => target.id === targetInput.id)) {
        throw new PublishingServiceError(
          "A post target does not belong to this post.",
          400,
          "invalid_post_target",
        );
      }
    }

    const { accounts, placements } = await db.listTargets(workspaceId);
    const outcomes: TargetOutcome[] = [];
    for (const target of bundle.targets) {
      const override = targetInputs.get(target.id);
      const account = accounts.find(
        (item) => item.id === target.connected_account_id,
      );
      const placement = placements.find((item) => item.id === target.placement_id);
      if (!account || !isPostproxyPlatform(account.platform)) {
        throw new PublishingServiceError(
          "A connected account for this post is no longer available.",
          409,
          "connected_account_missing",
        );
      }
      const body =
        override?.caption !== undefined
          ? override.caption ?? input.body ?? bundle.post.body
          : input.body ?? target.caption_override ?? bundle.post.body;
      const media =
        override?.media !== undefined
          ? override.media ?? input.media ?? bundle.post.media
          : input.media ?? target.media_override ?? bundle.post.media;
      const scheduledAt =
        override?.scheduledAt !== undefined
          ? override.scheduledAt
          : input.scheduledAt !== undefined
            ? input.scheduledAt
            : target.scheduled_at;
      const platformOptions = optionsFor(
        account.platform,
        override?.platformOptions ??
          (target.platform_overrides as Record<string, unknown>),
        placement,
        media,
        body,
      );
      if (!target.postproxy_post_id) {
        throw new PublishingServiceError(
          "A post target has not been created at Postproxy and cannot be edited.",
          409,
          "provider_post_missing",
        );
      }
      const postPayload: Record<string, unknown> = {
        body,
      };
      if (scheduledAt !== undefined) postPayload.scheduled_at = scheduledAt;
      const remotePayload: Record<string, unknown> = {
        post: postPayload,
        profiles: [target.postproxy_profile_id],
        media,
        platforms: { [account.platform]: platformOptions },
      };
      try {
        const response = await postproxy.updatePost(
          target.postproxy_post_id,
          profileGroupId,
          remotePayload,
        );
        const providerPlatform = pickProviderPlatformFields(response);
        await db.updateTarget(workspaceId, target.id, {
          caption_override:
            override?.caption !== undefined
              ? override.caption
              : target.caption_override,
          media_override:
            override?.media !== undefined
              ? override.media
              : target.media_override,
          scheduled_at: scheduledAt ?? null,
          platform_overrides: platformOptions,
          status: providerPlatform.status ?? providerStatus(response, "scheduled"),
          platform_status: providerPlatform.status ?? null,
          error: providerPlatform.error ?? null,
          permalink: providerPlatform.permalink ?? target.permalink,
          response_payload: response,
        });
        outcomes.push({ targetId: target.id, success: true });
      } catch (error) {
        const message = readableError(error);
        console.error("[postproxy:posts:update_target_failed]", {
          userId,
          workspaceId,
          targetId: target.id,
          platform: account.platform,
          error,
        });
        await db.updateTarget(workspaceId, target.id, {
          error: message,
        });
        outcomes.push({ targetId: target.id, success: false, error: message });
      }
    }

    const allScheduledAt = input.scheduledAt ?? bundle.post.scheduled_at;
    await db.updatePost(workspaceId, postId, {
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.media !== undefined ? { media: input.media } : {}),
      ...(input.scheduledAt !== undefined
        ? {
            scheduled_at: input.scheduledAt,
            status: input.scheduledAt ? "scheduled" : "draft",
          }
        : {}),
      ...(allScheduledAt === null && input.body !== undefined
        ? { status: "draft" }
        : {}),
    });
    const updated = await db.getPost(workspaceId, postId);
    if (!updated) {
      throw new PublishingServiceError(
        "The post was updated but could not be loaded.",
        500,
        "post_reload_failed",
      );
    }
    return { bundle: updated, outcomes };
  }

  async function cancel(
    userId: string,
    workspaceId: string,
    postId: string,
  ): Promise<PostBundle> {
    const { workspace, role } = await requireWorkspace(userId, workspaceId);
    const bundle = await db.getPost(workspaceId, postId);
    if (!bundle) {
      throw new PublishingServiceError("Post not found.", 404, "post_not_found");
    }
    if (role === "editor" && bundle.post.created_by !== userId) {
      throw new PublishingServiceError(
        "Editors can only cancel posts they created.",
        403,
        "post_not_owned",
      );
    }
    requireRole(role, ["owner", "admin", "editor", "publisher"]);
    if (!["draft", "scheduled"].includes(bundle.post.status)) {
      throw new PublishingServiceError(
        "Only draft or scheduled posts can be cancelled.",
        409,
        "post_not_cancellable",
      );
    }
    const profileGroupId = requireProfileGroupId(workspace);
    for (const target of bundle.targets) {
      if (target.postproxy_post_id) {
        await postproxy.deletePost(target.postproxy_post_id, profileGroupId);
      }
      await db.updateTarget(workspaceId, target.id, { status: "cancelled" });
    }
    await db.updatePost(workspaceId, postId, { status: "cancelled" });
    const updated = await db.getPost(workspaceId, postId);
    if (!updated) {
      throw new PublishingServiceError(
        "The post was cancelled but could not be loaded.",
        500,
        "post_reload_failed",
      );
    }
    return updated;
  }

  async function remove(
    userId: string,
    workspaceId: string,
    postId: string,
    deleteOnPlatform: boolean,
  ): Promise<void> {
    const { workspace, role } = await requireWorkspace(userId, workspaceId);
    const bundle = await db.getPost(workspaceId, postId);
    if (!bundle) {
      throw new PublishingServiceError("Post not found.", 404, "post_not_found");
    }
    if (role === "editor" && bundle.post.created_by !== userId) {
      throw new PublishingServiceError(
        "Editors can only delete posts they created.",
        403,
        "post_not_owned",
      );
    }
    requireRole(role, ["owner", "admin", "editor", "publisher"]);
    const profileGroupId = requireProfileGroupId(workspace);
    for (const target of bundle.targets) {
      if (!target.postproxy_post_id) continue;
      if (deleteOnPlatform) {
        await postproxy.deletePostOnPlatform(
          target.postproxy_post_id,
          profileGroupId,
        );
      }
      await postproxy.deletePost(target.postproxy_post_id, profileGroupId);
    }
    await db.deletePost(workspaceId, postId);
  }

  return { create, list, get, update, publish, cancel, remove };
}

export const publishingService = createPublishingService();
