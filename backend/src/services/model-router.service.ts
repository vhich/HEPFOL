import type { PlanTier } from "../config/plans";

export type GenerationModel = "gpt-4o-mini" | "gpt-4o";
export type TranscriptionModel = "whisper-1";

export type AiModelRouteConfig = {
  generationByTier: Record<PlanTier, GenerationModel>;
  transcriptionByTier: Record<PlanTier, TranscriptionModel>;
};

/**
 * Launch model routing defaults all tiers to cost-efficient models (`gpt-4o-mini`
 * + `whisper-1`) to protect unit economics, while isolating per-tier upgrades
 * here so higher tiers can switch models without touching routes or workers.
 */
const DEFAULT_ROUTE_CONFIG: AiModelRouteConfig = {
  generationByTier: {
    free_trial: "gpt-4o-mini",
    starter: "gpt-4o-mini",
    creator: "gpt-4o-mini",
    pro: "gpt-4o-mini",
  },
  transcriptionByTier: {
    free_trial: "whisper-1",
    starter: "whisper-1",
    creator: "whisper-1",
    pro: "whisper-1",
  },
};

export function createModelRouterService(
  config: AiModelRouteConfig = DEFAULT_ROUTE_CONFIG,
) {
  return {
    resolveGenerationModel(tier: PlanTier): GenerationModel {
      return config.generationByTier[tier] ?? "gpt-4o-mini";
    },
    resolveTranscriptionModel(tier: PlanTier): TranscriptionModel {
      return config.transcriptionByTier[tier] ?? "whisper-1";
    },
  };
}

export const modelRouterService = createModelRouterService();
