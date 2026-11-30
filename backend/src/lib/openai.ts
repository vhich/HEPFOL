import OpenAI from "openai";
import { env } from "../config/env";

/** Shared OpenAI SDK client configured with bounded request timeouts. */
export const openai = new OpenAI({
  apiKey: env.openAiApiKey,
  timeout: 120_000,
  maxRetries: 2,
});
