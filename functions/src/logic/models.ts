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

/**
 * Each vendor's low-cost tier as of December 2026. GPT-4o mini (the earlier default) is shut down
 * by OpenAI on 14 Jan 2027. Gemini 3.8 Flash is half price only until 31 Dec 2026 ($1.50 / $7.50
 * after), so Gemini defaults to 3.5 Flash-Lite. Check these with "AI models" in the staff area
 * before term and again if a vendor announces a retirement; admins can change them there.
 */
export const DEFAULT_MODEL_MAP: ModelMap = {
  claude: "anthropic/claude-haiku-5.5",
  gpt: "openai/gpt-6-luna",
  gemini: "google/gemini-3.5-flash-lite",
};

export function parseModelMap(json: string | undefined): ModelMap {
  if (json === undefined || json.trim() === "") return DEFAULT_MODEL_MAP;
  return ModelMap.parse(JSON.parse(json));
}

export const MODEL_LABELS: Record<ModelKey, string> = { claude: "Claude", gpt: "GPT", gemini: "Gemini" };

/** One entry of OpenRouter's model catalogue, reduced to what the AI models page shows. */
export interface CatalogueEntry {
  id: string;
  name: string;
  /** USD per million tokens, or null when OpenRouter gives no price. */
  inputPerM: number | null;
  outputPerM: number | null;
}

/** The vendor each student-facing choice must come from, so "Claude" is always an Anthropic model. */
export const VENDOR_PREFIX: Record<ModelKey, string> = { claude: "anthropic/", gpt: "openai/", gemini: "google/" };

const perMillion = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1_000_000 * 1000) / 1000 : null;
};

/**
 * Reads OpenRouter's GET /models response: text models from the three vendors, without
 * batch or free variants (batch is not interactive; free variants are rate-limited), sorted by id.
 */
export function parseCatalogue(body: unknown): CatalogueEntry[] {
  const data = (body as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: CatalogueEntry[] = [];
  for (const raw of data) {
    const m = raw as { id?: unknown; name?: unknown; pricing?: { prompt?: unknown; completion?: unknown }; architecture?: { output_modalities?: unknown } };
    if (typeof m.id !== "string" || !Object.values(VENDOR_PREFIX).some((p) => (m.id as string).startsWith(p))) continue;
    if (/:(batch|free)$/.test(m.id)) continue;
    const outputs = m.architecture?.output_modalities;
    if (Array.isArray(outputs) && !outputs.includes("text")) continue;
    out.push({ id: m.id, name: typeof m.name === "string" ? m.name : m.id, inputPerM: perMillion(m.pricing?.prompt), outputPerM: perMillion(m.pricing?.completion) });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** Checks a proposed map: each slot must name a model from its own vendor. */
export function vendorProblems(map: ModelMap): string[] {
  return (Object.keys(VENDOR_PREFIX) as ModelKey[])
    .filter((k) => !map[k].startsWith(VENDOR_PREFIX[k]))
    .map((k) => `${MODEL_LABELS[k]} must be a model id starting with ${VENDOR_PREFIX[k]}`);
}

/** The tiny request used to check that a model answers. */
export const PING_MESSAGE = "Reply with the single word OK.";
