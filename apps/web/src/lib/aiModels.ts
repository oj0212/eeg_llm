/** Plain-language help for the AI models page. Pure, so it is unit-tested. */
import type { ModelKey } from "@platform/shared";
import type { CatalogueEntry, ModelMap } from "./api";

export const VENDOR_PREFIX: Record<ModelKey, string> = { claude: "anthropic/", gpt: "openai/", gemini: "google/" };

/** Turns an OpenRouter failure into what to do about it. */
export function explainModelError(error: string): string {
  const status = Number(/HTTP (\d{3})/.exec(error)?.[1] ?? NaN);
  if (status === 401 || status === 403 || /api key|unauthori[sz]ed|no auth/i.test(error)) return "The OpenRouter key is missing or wrong. Set OPENROUTER_API_KEY and redeploy (or restart the demo with your key).";
  if (status === 402 || /credit|insufficient/i.test(error)) return "The OpenRouter account has run out of credit. Add credit at openrouter.ai.";
  if (status === 404 || /no endpoints|not a valid model|not found/i.test(error)) return "OpenRouter does not offer this model id (it may have been retired). Pick one from the list.";
  if (status === 429 || /rate limit/i.test(error)) return "OpenRouter is rate-limiting this key. Wait a minute and test again.";
  if (/timeout|timed out|abort/i.test(error)) return "The model did not answer in time. Test again; if it keeps happening, pick another model.";
  if (status >= 500) return "The provider had an error. Test again in a minute.";
  return error;
}

/** Catalogue models a choice may use: its own vendor only, so "Claude" is always an Anthropic model. */
export function optionsFor(key: ModelKey, catalogue: readonly CatalogueEntry[]): CatalogueEntry[] {
  return catalogue.filter((c) => c.id.startsWith(VENDOR_PREFIX[key]));
}

export function priceLabel(entry: CatalogueEntry | undefined): string | null {
  if (!entry || entry.inputPerM === null || entry.outputPerM === null) return null;
  const f = (n: number) => `$${n < 1 ? n.toFixed(2) : n.toFixed(n % 1 === 0 ? 0 : 2)}`;
  return `${f(entry.inputPerM)} in, ${f(entry.outputPerM)} out per million tokens`;
}

/** Problems that stop a save: blank ids, wrong vendor. Unknown ids only warn (the catalogue may be stale). */
export function mapProblems(map: ModelMap): Partial<Record<ModelKey, string>> {
  const out: Partial<Record<ModelKey, string>> = {};
  for (const key of Object.keys(VENDOR_PREFIX) as ModelKey[]) {
    const id = map[key].trim();
    if (!id) out[key] = "Enter a model id.";
    else if (!id.startsWith(VENDOR_PREFIX[key])) out[key] = `Must start with ${VENDOR_PREFIX[key]}`;
  }
  return out;
}

export function sameMap(a: ModelMap, b: ModelMap): boolean {
  return a.claude === b.claude && a.gpt === b.gpt && a.gemini === b.gemini;
}
