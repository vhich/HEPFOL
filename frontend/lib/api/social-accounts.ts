import { apiRequest, toJsonBody } from "./client";
import type { ConnectedSocialAccount, SocialChannel, WorkspaceContext } from "./types";

export async function getDefaultWorkspaceId(): Promise<string | null> {
  const { workspaces } = await apiRequest<{
    success: true;
    workspaces: WorkspaceContext[];
  }>("/api/workspaces");
  return workspaces[0]?.id ?? null;
}

export async function getConnectedSocialAccounts(
  workspaceId: string,
): Promise<{ success: true; workspaceId: string; profileGroupId: string | null; accounts: ConnectedSocialAccount[] }> {
  return apiRequest<{ success: true; workspaceId: string; profileGroupId: string | null; accounts: ConnectedSocialAccount[] }>(
    "/api/workspaces/" + encodeURIComponent(workspaceId) + "/social-accounts",
  );
}

export async function syncConnectedSocialAccounts(
  workspaceId: string,
): Promise<{ success: true; workspaceId: string; accounts: ConnectedSocialAccount[]; syncedAt: string }> {
  return apiRequest<{ success: true; workspaceId: string; accounts: ConnectedSocialAccount[]; syncedAt: string }>(
    "/api/workspaces/" + encodeURIComponent(workspaceId) + "/social-accounts/sync",
    { method: "POST" },
  );
}

export async function startSocialAccountConnection(
  workspaceId: string,
  platform: SocialChannel,
  returnOrigin: string,
): Promise<{ success: true; url: string; platform: SocialChannel; workspaceId: string }> {
  return apiRequest<{ success: true; url: string; platform: SocialChannel; workspaceId: string }>(
    "/api/workspaces/" + encodeURIComponent(workspaceId) + "/social-accounts/connect",
    {
      method: "POST",
      body: toJsonBody({ platform, returnOrigin, returnPath: "/dashboard/home" }),
    },
  );
}

export async function disconnectSocialAccount(
  workspaceId: string,
  accountId: string,
): Promise<{ success: true; accountId: string; platform: string }> {
  return apiRequest<{ success: true; accountId: string; platform: string }>(
    "/api/workspaces/" + encodeURIComponent(workspaceId) + "/social-accounts/" + encodeURIComponent(accountId),
    { method: "DELETE" },
  );
}
