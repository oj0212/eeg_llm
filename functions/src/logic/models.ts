/**
 * Which OpenRouter model each student-facing choice maps to. Pinned for the
 * whole semester so the study stays comparable; changed only by config.
 */
import { z } from "zod";
import type { ModelKey } from "@platform/shared";

export const ModelMap = z
  .object({
    claude: z.string().min(3).max(120),
    gpt: z.string().min(3).max(120),
    gemini: z.string().min(3).max(120),
  })
  .strict();
export type ModelMap = z.infer<typeof ModelMap>;

export const DEFAULT_MODEL_MAP: ModelMap = {
  claude: "anthropic/claude-haiku-4.5",
  gpt: "openai/gpt-4o-mini",
  gemini: "google/gemini-2.5-flash",
};

export function parseModelMap(json: string | undefined): ModelMap {
  if (json === undefined || json.trim() === "") return DEFAULT_MODEL_MAP;
  return ModelMap.parse(JSON.parse(json));
}

export const MODEL_LABELS: Record<ModelKey, string> = { claude: "Claude", gpt: "GPT", gemini: "Gemini" };
