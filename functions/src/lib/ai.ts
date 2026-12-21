/**
 * Model configuration shared by the chat function and the staff AI tools.
 * The models students get come from config/ai in Firestore when an admin has set them on the
 * "AI models" page, otherwise from the MODEL_MAP deploy parameter.
 */
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { db } from "./firebase.js";
import { DEFAULT_MODEL_MAP, ModelMap, parseModelMap } from "../logic/models.js";
import { openRouterProvider, type OpenRouterOptions } from "../logic/openrouter.js";

export const OPENROUTER_API_KEY = defineSecret("OPENROUTER_API_KEY");
// A non-empty default: the CLI treats an empty default as "no default" and stops to ask for a value.
export const MODEL_MAP = defineString("MODEL_MAP", {
  default: JSON.stringify(DEFAULT_MODEL_MAP),
  description: 'JSON {"claude": "...", "gpt": "...", "gemini": "..."} of OpenRouter model ids. Admins can override it on the AI models page.',
});
export const OPENROUTER_BASE_URL = defineString("OPENROUTER_BASE_URL", { default: "https://openrouter.ai/api/v1" });
/** Grades replies in the mask check. A stronger model than the ones being tested. */
export const JUDGE_MODEL = defineString("JUDGE_MODEL", { default: "anthropic/claude-sonnet-5.5" });

export const AI_CONFIG_DOC = "config/ai";
const CACHE_MS = 30_000;
let cached: { at: number; models: ModelMap; custom: boolean } | null = null;

/** The models students get right now, with a short cache so every chat does not read config. */
export async function currentModels(
  nowMs = Date.now(),
  fallbackMap: () => ModelMap = () => parseModelMap(MODEL_MAP.value()),
): Promise<{ models: ModelMap; custom: boolean }> {
  if (cached && nowMs - cached.at < CACHE_MS) return cached;
  const fallback = fallbackMap();
  let result = { models: fallback, custom: false };
  try {
    const snap = await db.doc(AI_CONFIG_DOC).get();
    const parsed = ModelMap.safeParse(snap.get("models"));
    if (parsed.success) result = { models: parsed.data, custom: true };
  } catch (err) {
    logger.error("ai config: could not read config/ai, using MODEL_MAP", { err: String(err) });
  }
  cached = { at: nowMs, ...result };
  return result;
}

export function clearModelCache(): void {
  cached = null;
}

export function provider(opts: Partial<OpenRouterOptions> = {}) {
  return openRouterProvider({ apiKey: OPENROUTER_API_KEY.value(), baseUrl: OPENROUTER_BASE_URL.value(), ...opts });
}
