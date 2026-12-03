import { apiRequest } from "./client";
import type { EntitlementsResponse } from "./types";

export async function getMyEntitlements(): Promise<EntitlementsResponse> {
  return apiRequest<EntitlementsResponse>("/api/me/entitlements");
}
