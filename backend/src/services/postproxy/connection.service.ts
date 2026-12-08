import { env } from "../../config/env";
import {
  CONNECTED_ACCOUNT_STATUSES,
  PLATFORM_CAPABILITIES,
  type PlacementDestinationType,
  PostproxyApiError,
  isSupportedPostproxyPlatform,
  mapPostproxyErrorMessage,
  postproxyClient,
  type ConnectedAccountStatus,
  type InstagramOnboardingMode,
  type PostproxyClient,
  type PostproxyPlacement,
  type PostproxyPlatform,
  type PostproxyProfile,
} from "../../lib/postproxy";
import { entitlementPolicy } from "../../policies/entitlement.policy";
import { postproxyBillingPolicy } from "../../policies/postproxy-billing.policy";
import {
  createSupabasePostproxyDb,
  type ConnectedAccountRecord,
  type PlacementRecord,
  type PostproxyDb,
  type UpsertPlacementInput,
  type WorkspaceRecord,
} from "./db";
import {
  PostproxySecurityError,
  buildFrontendRedirectUrl,
  buildPostproxyCallbackUrl,
  consumeOAuthStateToken,
  createOAuthStateToken,
  enforceConnectionRateLimit,
  getCachedWorkspaceAccounts,
  getPostproxyRedis,
  invalidateWorkspaceAccountsCache,
  markOAuthStateCompleted,
  resolveAllowedReturnOrigin,
  sanitizeReturnPath,
  setCachedWorkspaceAccounts,
  type KeyValueStore,
} from "./security";

export class PostproxyServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code = "postproxy_error",
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "PostproxyServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export type ConnectedAccountWithPlacements = ConnectedAccountRecord & {
  needsReconnect: boolean;
  placements: PlacementRecord[];
};

export type StartConnectionOptions = {
  onboarding?: InstagramOnboardingMode;
  returnOrigin?: string;
  returnPath?: string;
};

export type CallbackQueryInput = {
  state?: string;
  id?: string;
  platform_id?: string;
  failure?: string;
  error_code?: string;
  error?: string;
};

export type CallbackResult =
  | {
      ok: true;
      redirectUrl: string;
      workspaceId: string;
      platform: PostproxyPlatform;
      account: ConnectedAccountRecord;
      placements: PlacementRecord[];
      placementsSyncing: boolean;
    }
  | {
      ok: false;
      redirectUrl: string;
      workspaceId?: string;
      platform?: string;
      errorCode: string;
      message: string;
    };

function sanitizeString(
  value: string | null | undefined,
  maxLength: number,
  fallback = "",
): string {
  if (!value) return fallback;
  const cleaned = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
  return cleaned || fallback;
}

function describeError(error: unknown, depth = 0): Record<string, unknown> {
  if (depth > 3) return { cause: "[cause depth limit]" };
  if (error === null || typeof error !== "object") {
    return { value: String(error) };
  }

  const value = error as Record<string, unknown>;
  const details: Record<string, unknown> = {};
  for (const key of [
    "name",
    "message",
    "stack",
    "code",
    "details",
    "hint",
    "status",
  ]) {
    if (value[key] !== undefined) details[key] = value[key];
  }
  if (value.cause !== undefined) details.cause = describeError(value.cause, depth + 1);
  if (Array.isArray(value.issues)) details.issues = value.issues;
  if (Array.isArray(value.errors)) details.errors = value.errors;
  return details;
}

export function normalizeAccountStatus(rawStatus?: string | null): ConnectedAccountStatus {
  const normalized = (rawStatus ?? "active").trim().toLowerCase();
  if ((CONNECTED_ACCOUNT_STATUSES as readonly string[]).includes(normalized)) {
    return normalized as ConnectedAccountStatus;
  }
  return "inactive";
}

function extractAccountName(
  profile: PostproxyProfile,
  platform: PostproxyPlatform,
): string {
  const candidate =
    profile.name ||
    profile.username ||
    profile.handle ||
    `${platform} account`;
  return sanitizeString(candidate, 160, `${platform} account`);
}

function extractPlatformAccountId(profile: PostproxyProfile): string | null {
  const raw =
    profile.platform_account_id ??
    profile.external_id ??
    profile.username ??
    profile.handle ??
    null;

  if (raw === null || raw === undefined) return null;
  const cleaned = sanitizeString(String(raw), 180, "");
  return cleaned || null;
}

export function mapPostproxyPlacement(
  platform: PostproxyPlatform,
  raw: PostproxyPlacement,
): UpsertPlacementInput {
  const rawType = (raw.destination_type ?? raw.type ?? "").trim().toLowerCase();

  let destinationType: PlacementDestinationType = "placement";
  if (platform === "facebook") {
    destinationType = "page";
  } else if (platform === "linkedin") {
    if (rawType === "personal" || raw.id === null) {
      destinationType = "personal";
    } else if (rawType === "organization") {
      destinationType = "organization";
    }
  }

  const rawIdString =
    raw.id !== null && raw.id !== undefined
      ? sanitizeString(String(raw.id), 180, "")
      : "";

  const rawExternalId =
    raw.external_id !== null && raw.external_id !== undefined
      ? sanitizeString(String(raw.external_id), 180, "")
      : "";

  // Facebook page payloads may omit Postproxy's placement ID while still
  // providing the page's external ID. Keep those pages distinct and stable.
  const postproxyPlacementId =
    rawIdString ||
    (destinationType === "personal" ? "personal" : "") ||
    rawExternalId ||
    `${destinationType}:${sanitizeString(raw.name, 160, "destination")}`;
  const externalId =
    rawExternalId ||
    rawIdString ||
    (destinationType === "personal" ? "personal" : "");

  const avatarUrl =
    typeof raw.avatar_url === "string" &&
    /^https?:\/\//i.test(raw.avatar_url.trim())
      ? raw.avatar_url.trim().slice(0, 500)
      : null;

  const metadata: Record<string, unknown> = {
    ...(raw.metadata ?? {}),
    raw_postproxy: { ...raw },
    raw_postproxy_id: raw.id ?? null,
  };

  return {
    postproxy_placement_id: postproxyPlacementId,
    destination_type: destinationType,
    platform,
    name: sanitizeString(raw.name, 160, "Unnamed destination"),
    external_id: externalId,
    avatar_url: avatarUrl,
    status: sanitizeString(raw.status ?? "active", 32, "active").toLowerCase(),
    metadata,
  };
}

function groupAccountsWithPlacements(
  accounts: ConnectedAccountRecord[],
  placements: PlacementRecord[],
): ConnectedAccountWithPlacements[] {
  const byAccount = new Map<string, PlacementRecord[]>();

  for (const placement of placements) {
    const list = byAccount.get(placement.connected_account_id) ?? [];
    list.push(placement);
    byAccount.set(placement.connected_account_id, list);
  }

  return accounts.map((account) => ({
    ...account,
    needsReconnect:
      account.status === "expired" ||
      account.status === "inactive" ||
      account.status === "disconnected",
    placements: byAccount.get(account.id) ?? [],
  }));
}

export function createPostproxyConnectionService(deps?: {
  db?: PostproxyDb;
  postproxy?: PostproxyClient;
  store?: KeyValueStore;
  policy?: Pick<typeof entitlementPolicy, "assertCanConnectSocialAccount"> &
    Partial<Pick<typeof entitlementPolicy, "assertCanCreateWorkspace">>;
  billingPolicy?: Pick<
    typeof postproxyBillingPolicy,
    "tripSuspensionOnBillingError"
  >;
  backendBaseUrl?: string;
  defaultAppUrl?: string;
  allowedOrigins?: readonly string[];
}) {
  const db = deps?.db ?? createSupabasePostproxyDb();
  const postproxy = deps?.postproxy ?? postproxyClient;
  const store = deps?.store ?? getPostproxyRedis();
  const policy = deps?.policy;
  const billingPolicy = deps?.billingPolicy ?? postproxyBillingPolicy;
  const backendBaseUrl = deps?.backendBaseUrl ?? env.backendUrl;
  const defaultAppUrl = deps?.defaultAppUrl ?? env.appUrl;
  const allowedOrigins = deps?.allowedOrigins ?? env.corsOrigins;

  async function requireOwnedWorkspace(
    userId: string,
    workspaceId: string,
    allowedRoles: readonly ("owner" | "admin" | "editor" | "publisher")[] = [
      "owner",
      "admin",
    ],
  ): Promise<WorkspaceRecord> {
    if (db.getWorkspaceRole) {
      const role = await db.getWorkspaceRole(userId, workspaceId);
      if (!role) {
        throw new PostproxyServiceError(
          "Workspace not found.",
          404,
          "workspace_not_found",
        );
      }
      if (!allowedRoles.includes(role)) {
        throw new PostproxyServiceError(
          "You do not have permission to manage this workspace.",
          403,
          "insufficient_workspace_role",
        );
      }
      const workspace = await db.getWorkspaceById?.(workspaceId);
      if (!workspace) {
        throw new PostproxyServiceError(
          "Workspace not found.",
          404,
          "workspace_not_found",
        );
      }
      return workspace;
    }
    const workspace = await db.getOwnedWorkspace(userId, workspaceId);
    if (!workspace) {
      throw new PostproxyServiceError(
        "Workspace not found.",
        404,
        "workspace_not_found",
      );
    }
    return workspace;
  }

  async function fetchPlacementsIfSupported(
    platform: PostproxyPlatform,
    profile: PostproxyProfile,
  ): Promise<{
    replacePlacements: boolean;
    placements: UpsertPlacementInput[];
    placementsSyncing: boolean;
  }> {
    const capabilities = PLATFORM_CAPABILITIES[platform];
    if (!capabilities.hasPlacements) {
      return {
        replacePlacements: false,
        placements: [],
        placementsSyncing: false,
      };
    }

    const syncStatus = (profile.placements_sync_status ?? "").toLowerCase();
    if (syncStatus === "syncing") {
      try {
        const rawPlacements = await postproxy.getPlacements(profile.id);
        if (rawPlacements.length > 0) {
          return {
            replacePlacements: true,
            placements: rawPlacements.map((p) =>
              mapPostproxyPlacement(platform, p),
            ),
            placementsSyncing: false,
          };
        }
      } catch (error) {
        // Placement pull still syncing; avoid failing OAuth connection.
        console.warn("[postproxy:placement_sync_pending]", {
          platform,
          profileId: profile.id,
          error: describeError(error),
        });
      }

      return {
        replacePlacements: false,
        placements: [],
        placementsSyncing: true,
      };
    }

    const rawPlacements = await postproxy.getPlacements(profile.id);
    return {
      replacePlacements: true,
      placements: rawPlacements.map((p) => mapPostproxyPlacement(platform, p)),
      placementsSyncing: false,
    };
  }

  /**
   * 1. Ensures a Postproxy profile group exists for an owned workspace.
   */
  async function ensureProfileGroup(
    userId: string,
    workspaceId: string,
  ): Promise<{ workspace: WorkspaceRecord; profileGroupId: string }> {
    const workspace = await requireOwnedWorkspace(userId, workspaceId, [
      "owner",
      "admin",
      "editor",
      "publisher",
    ]);

    if (workspace.postproxy_profile_group_id) {
      return {
        workspace,
        profileGroupId: workspace.postproxy_profile_group_id,
      };
    }

    const groupName = workspace.name?.trim()
      ? `Hepfol - ${sanitizeString(workspace.name, 80, "Workspace")}`
      : `Hepfol - ${workspace.id.slice(0, 8)}`;

    const createdGroup = await postproxy.createProfileGroup(groupName);
    const updated = await db.setWorkspaceProfileGroupIdIfNull(
      userId,
      workspaceId,
      createdGroup.id,
    );

    if (!updated?.postproxy_profile_group_id) {
      throw new PostproxyServiceError(
        "Unable to persist workspace profile group.",
        500,
        "workspace_update_failed",
      );
    }

    return {
      workspace: updated,
      profileGroupId: updated.postproxy_profile_group_id,
    };
  }

  /**
   * 2. Starts the Postproxy OAuth connection flow for an owned workspace.
   */
  async function startSocialConnection(
    userId: string,
    workspaceId: string,
    platform: PostproxyPlatform,
    options: StartConnectionOptions = {},
  ): Promise<{ url: string; platform: PostproxyPlatform; workspaceId: string }> {
    if (!isSupportedPostproxyPlatform(platform)) {
      throw new PostproxyServiceError(
        `Unsupported social platform: ${platform}`,
        400,
        "unsupported_platform",
      );
    }

    await enforceConnectionRateLimit(userId, workspaceId, store);

    const returnOrigin = resolveAllowedReturnOrigin(
      options.returnOrigin,
      allowedOrigins,
      defaultAppUrl,
    );
    const returnPath = sanitizeReturnPath(options.returnPath, workspaceId);

    // Verify workspace ownership before checking user-wide social account quotas.
    await requireOwnedWorkspace(userId, workspaceId);

    if (policy) {
      await policy.assertCanConnectSocialAccount(userId, workspaceId, platform);
    }

    const { accounts } = await db.listConnectedAccountsWithPlacements(workspaceId);
    const platformAccount = accounts.find(
      (account) =>
        account.platform.toLowerCase() === platform &&
        account.status !== "disconnected",
    );
    if (platformAccount) {
      throw new PostproxyServiceError(
        `This workspace already has a ${platform} account (${platformAccount.account_name}). Choose a workspace without a ${platform} account or cancel this connection.`,
        409,
        "platform_already_connected",
        {
          workspaceId,
          platform,
          connectedAccountId: platformAccount.id,
          connectedAccountName: platformAccount.account_name,
        },
      );
    }

    const { profileGroupId } = await ensureProfileGroup(userId, workspaceId);

    const stateToken = await createOAuthStateToken(
      {
        userId,
        workspaceId,
        platform,
        returnOrigin,
        returnPath,
      },
      store,
    );

    const callbackUrl = buildPostproxyCallbackUrl(stateToken, backendBaseUrl);

    try {
      const connection = await postproxy.initializeConnection(profileGroupId, {
        platform,
        redirectUrl: callbackUrl,
        onboarding: platform === "instagram" ? options.onboarding : undefined,
      });

      console.info("[postproxy:connect:started]", {
        userId,
        workspaceId,
        platform,
      });

      return {
        url: connection.url,
        platform,
        workspaceId,
      };
    } catch (err) {
      if (err instanceof PostproxyApiError) {
        await billingPolicy.tripSuspensionOnBillingError({
          status: err.status,
          code: err.code,
          message: err.message,
        });
      }
      throw err;
    }
  }

  /**
   * 3. Handles the OAuth callback from Postproxy idempotently and securely.
   */
  async function handleOAuthCallback(
    query: CallbackQueryInput,
  ): Promise<CallbackResult> {
    if (!query.state) {
      const message = "Missing OAuth state parameter.";
      return {
        ok: false,
        redirectUrl: buildFrontendRedirectUrl({
          returnOrigin: defaultAppUrl,
          returnPath: "/dashboard/home",
          status: "error",
          message,
        }),
        errorCode: "missing_state",
        message,
      };
    }

    let consumed;
    try {
      consumed = await consumeOAuthStateToken(query.state, store);
    } catch (err) {
      const code =
        err instanceof PostproxySecurityError ? err.code : "invalid_state";
      const message =
        err instanceof PostproxySecurityError
          ? err.message
          : "Invalid or expired OAuth connection state.";
      console.warn("[postproxy:callback:invalid_state]", { code });
      return {
        ok: false,
        redirectUrl: buildFrontendRedirectUrl({
          returnOrigin: defaultAppUrl,
          returnPath: "/dashboard/home",
          status: "error",
          message,
        }),
        errorCode: code,
        message,
      };
    }

    const { state } = consumed;

    if (consumed.kind === "replayed") {
      return {
        ok: false,
        redirectUrl: consumed.redirectUrl,
        workspaceId: state.workspaceId,
        platform: state.platform,
        errorCode: "replayed",
        message: "Connection already processed.",
      };
    }

    if (query.failure === "true" || query.error_code || query.error) {
      const errorCode = sanitizeString(
        query.error_code ?? query.error ?? "oauth_failed",
        64,
        "oauth_failed",
      );
      const message = mapPostproxyErrorMessage(errorCode);

      console.warn("[postproxy:callback:failure]", {
        userId: state.userId,
        workspaceId: state.workspaceId,
        platform: state.platform,
        errorCode,
      });

      const redirectUrl = buildFrontendRedirectUrl({
        returnOrigin: state.returnOrigin,
        returnPath: state.returnPath,
        status: "error",
        platform: state.platform,
        workspaceId: state.workspaceId,
        message,
        errorCode: "missing_profile_id",
      });
      await markOAuthStateCompleted(state.nonce, redirectUrl, store);

      return {
        ok: false,
        redirectUrl,
        workspaceId: state.workspaceId,
        platform: state.platform,
        errorCode,
        message,
      };
    }

    const profileId = sanitizeString(query.id, 128, "");
    if (!profileId) {
      const message = "Postproxy callback did not return a profile ID.";
      const redirectUrl = buildFrontendRedirectUrl({
        returnOrigin: state.returnOrigin,
        returnPath: state.returnPath,
        status: "error",
        platform: state.platform,
        workspaceId: state.workspaceId,
        message,
        errorCode: "missing_profile_id",
      });
      await markOAuthStateCompleted(state.nonce, redirectUrl, store);
      return {
        ok: false,
        redirectUrl,
        workspaceId: state.workspaceId,
        platform: state.platform,
        errorCode: "missing_profile_id",
        message,
      };
    }

    try {
      const workspace = await requireOwnedWorkspace(
        state.userId,
        state.workspaceId,
      );

      const profile = await postproxy.getProfile(profileId);

      // Tenant isolation check: ensure returned profile belongs to this workspace's group.
      if (
        profile.profile_group_id !== null &&
        profile.profile_group_id !== undefined &&
        workspace.postproxy_profile_group_id &&
        String(profile.profile_group_id) !== workspace.postproxy_profile_group_id
      ) {
        throw new PostproxyServiceError(
          "Connected profile does not belong to this workspace.",
          403,
          "profile_group_mismatch",
        );
      }

      const resolvedPlatform = isSupportedPostproxyPlatform(profile.platform)
        ? profile.platform
        : state.platform;

      const platformAccountId = extractPlatformAccountId(profile);
      for (const candidate of await db.listWorkspacesForUser(state.userId)) {
        if (candidate.id === workspace.id) continue;
        const { accounts: existingAccounts } =
          await db.listConnectedAccountsWithPlacements(candidate.id);
        const duplicate = existingAccounts.find(
          (account) =>
            account.platform === resolvedPlatform &&
            (account.postproxy_profile_id === profile.id ||
              (platformAccountId &&
                account.platform_account_id === platformAccountId)) &&
            account.status !== "disconnected",
        );
        if (duplicate) {
          const workspaceName = candidate.name?.trim() || "another workspace";
          throw new PostproxyServiceError(
            `This ${resolvedPlatform} profile is already connected in ${workspaceName}. Return to that workspace or cancel this connection.`,
            409,
            "profile_already_connected",
            {
              existingWorkspaceId: candidate.id,
              existingWorkspaceName: workspaceName,
              connectedAccountId: duplicate.id,
            },
          );
        }
      }

      const status = normalizeAccountStatus(profile.status);
      const placementSync = await fetchPlacementsIfSupported(
        resolvedPlatform,
        profile,
      );

      const saved = await db.upsertAccountWithPlacements({
        account: {
          workspace_id: workspace.id,
          platform: resolvedPlatform,
          account_name: extractAccountName(profile, resolvedPlatform),
          platform_account_id: platformAccountId,
          status,
          postproxy_profile_id: profile.id,
          avatar_url: profile.avatar_url && /^https:\/\//i.test(profile.avatar_url)
            ? profile.avatar_url.slice(0, 500)
            : null,
        },
        placements: placementSync.placements,
        replacePlacements: placementSync.replacePlacements,
      });

      await invalidateWorkspaceAccountsCache(workspace.id, store);

      const successMessage =
        status === "inactive" || status === "expired"
          ? `${resolvedPlatform} connected with status "${status}". Reconnect may be required.`
          : `${resolvedPlatform} account connected successfully.`;

      const redirectUrl = buildFrontendRedirectUrl({
        returnOrigin: state.returnOrigin,
        returnPath: state.returnPath,
        status: "connected",
        platform: resolvedPlatform,
        workspaceId: workspace.id,
        message: successMessage,
      });

      await markOAuthStateCompleted(state.nonce, redirectUrl, store);

      console.info("[postproxy:callback:success]", {
        userId: state.userId,
        workspaceId: workspace.id,
        platform: resolvedPlatform,
        profileId: profile.id,
        status,
        placementsCount: saved.placements.length,
      });

      return {
        ok: true,
        redirectUrl,
        workspaceId: workspace.id,
        platform: resolvedPlatform,
        account: saved.account,
        placements: saved.placements,
        placementsSyncing: placementSync.placementsSyncing,
      };
    } catch (err) {
      const errorCode =
        err instanceof PostproxyApiError || err instanceof PostproxyServiceError
          ? err.code
          : "callback_sync_failed";
      const message =
        err instanceof PostproxyApiError
          ? err.userMessage
          : err instanceof PostproxyServiceError
            ? err.message
            : "Unable to finalize social account connection.";

      console.error("[postproxy:callback:error]", {
        userId: state.userId,
        workspaceId: state.workspaceId,
        platform: state.platform,
        errorCode,
        error: describeError(err),
      });

      const redirectUrl = buildFrontendRedirectUrl({
        returnOrigin: state.returnOrigin,
        returnPath: state.returnPath,
        status: "error",
        platform: state.platform,
        workspaceId: state.workspaceId,
        message,
        errorCode,
      });
      await markOAuthStateCompleted(state.nonce, redirectUrl, store);

      return {
        ok: false,
        redirectUrl,
        workspaceId: state.workspaceId,
        platform: state.platform,
        errorCode,
        message,
      };
    }
  }

  /**
   * 4. Lists connected accounts and their placements for an owned workspace.
   */
  async function listConnectedAccounts(
    userId: string,
    workspaceId: string,
  ): Promise<{
    workspaceId: string;
    profileGroupId: string | null;
    accounts: ConnectedAccountWithPlacements[];
  }> {
    const workspace = await requireOwnedWorkspace(userId, workspaceId, [
      "owner",
      "admin",
    ]);
    try {
      return await syncWorkspaceConnections(userId, workspace.id);
    } catch (error) {
      if (!(error instanceof PostproxyApiError)) throw error;
      console.error("[postproxy:accounts:provider_fallback]", {
        userId,
        workspaceId: workspace.id,
        status: error.status,
        code: error.code,
        message: error.message,
        error,
      });
      const { accounts, placements } =
        await db.listConnectedAccountsWithPlacements(workspace.id);
      return {
        workspaceId: workspace.id,
        profileGroupId: workspace.postproxy_profile_group_id,
        accounts: groupAccountsWithPlacements(accounts, placements),
      };
    }
  }

  /**
   * 5. Disconnects a social account from Postproxy and removes local records.
   */
  async function disconnectAccount(
    userId: string,
    workspaceId: string,
    accountId: string,
  ): Promise<{ accountId: string; platform: string }> {
    const workspace = await requireOwnedWorkspace(userId, workspaceId);
    const account = await db.getConnectedAccount(workspace.id, accountId);

    if (!account) {
      throw new PostproxyServiceError(
        "Connected account not found.",
        404,
        "account_not_found",
      );
    }

    try {
      await postproxy.deleteProfile(account.postproxy_profile_id);
    } catch (err) {
      // If Postproxy already deleted the profile (404), proceed with local cleanup.
      if (!(err instanceof PostproxyApiError && err.status === 404)) {
        throw err;
      }
    }

    await db.deleteConnectedAccount(workspace.id, account.id);
    await invalidateWorkspaceAccountsCache(workspace.id, store);

    console.info("[postproxy:disconnect]", {
      userId,
      workspaceId: workspace.id,
      accountId: account.id,
      platform: account.platform,
    });

    return {
      accountId: account.id,
      platform: account.platform,
    };
  }

  /**
   * 6. Refreshes profile statuses and placements from Postproxy for a workspace.
   */
  async function syncWorkspaceConnections(
    userId: string,
    workspaceId: string,
  ): Promise<{
    workspaceId: string;
    profileGroupId: string | null;
    accounts: ConnectedAccountWithPlacements[];
    syncedAt: string;
  }> {
    const workspace = await requireOwnedWorkspace(userId, workspaceId);

    if (!workspace.postproxy_profile_group_id) {
      return {
        workspaceId: workspace.id,
        profileGroupId: null,
        accounts: [],
        syncedAt: new Date().toISOString(),
      };
    }

    const remoteProfiles = await postproxy.listProfiles(
      workspace.postproxy_profile_group_id,
    );

    const matchingProfiles = remoteProfiles.filter(
      (profile) =>
        profile.profile_group_id === null ||
        profile.profile_group_id === undefined ||
        String(profile.profile_group_id) ===
          workspace.postproxy_profile_group_id,
    );

    const seenRemoteIds = new Set<string>();

    for (const profile of matchingProfiles) {
      if (!isSupportedPostproxyPlatform(profile.platform)) {
        continue;
      }

      seenRemoteIds.add(profile.id);
      const status = normalizeAccountStatus(profile.status);
      const placementSync = await fetchPlacementsIfSupported(
        profile.platform,
        profile,
      );

      await db.upsertAccountWithPlacements({
        account: {
          workspace_id: workspace.id,
          platform: profile.platform,
          account_name: extractAccountName(profile, profile.platform),
          platform_account_id: extractPlatformAccountId(profile),
          status,
          postproxy_profile_id: profile.id,
          avatar_url: profile.avatar_url && /^https:\/\//i.test(profile.avatar_url)
            ? profile.avatar_url.slice(0, 500)
            : null,
        },
        placements: placementSync.placements,
        replacePlacements: placementSync.replacePlacements,
      });
    }

    const existing = await db.listConnectedAccountsWithPlacements(workspace.id);
    for (const localAccount of existing.accounts) {
      if (
        !seenRemoteIds.has(localAccount.postproxy_profile_id) &&
        localAccount.status !== "disconnected"
      ) {
        await db.markAccountStatus(
          workspace.id,
          localAccount.id,
          "disconnected",
        );
      }
    }

    await invalidateWorkspaceAccountsCache(workspace.id, store);

    const refreshed = await db.listConnectedAccountsWithPlacements(workspace.id);
    const result = {
      workspaceId: workspace.id,
      profileGroupId: workspace.postproxy_profile_group_id,
      accounts: groupAccountsWithPlacements(
        refreshed.accounts,
        refreshed.placements,
      ),
      syncedAt: new Date().toISOString(),
    };

    await setCachedWorkspaceAccounts(
      workspace.id,
      {
        workspaceId: result.workspaceId,
        profileGroupId: result.profileGroupId,
        accounts: result.accounts,
      },
      store,
    );

    console.info("[postproxy:sync]", {
      userId,
      workspaceId: workspace.id,
      syncedCount: result.accounts.length,
    });

    return result;
  }

  async function listOrCreateDefaultWorkspace(
    userId: string,
  ): Promise<WorkspaceRecord[]> {
    const existing = await db.listWorkspacesForUser(userId);
    if (existing.length > 0) return existing;
    const created = await db.createWorkspace(userId, "Default Workspace");
    return [created];
  }

  async function createWorkspace(
    userId: string,
    name: string,
  ): Promise<WorkspaceRecord> {
    await (deps?.policy?.assertCanCreateWorkspace ??
      entitlementPolicy.assertCanCreateWorkspace)(userId);
    return db.createWorkspace(userId, sanitizeString(name, 80, "My Workspace"));
  }

  return {
    ensureProfileGroup,
    startSocialConnection,
    handleOAuthCallback,
    listConnectedAccounts,
    disconnectAccount,
    syncWorkspaceConnections,
    listOrCreateDefaultWorkspace,
    createWorkspace,
  };
}

export const postproxyConnectionService = createPostproxyConnectionService({
  policy: entitlementPolicy,
  billingPolicy: postproxyBillingPolicy,
});
