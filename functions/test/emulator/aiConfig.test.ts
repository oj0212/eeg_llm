/** Which models students get: config/ai set by an admin, else the deploy parameter. */
import { beforeEach, describe, expect, it } from "vitest";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const { db } = await import("../../src/lib/firebase.js");
const { AI_CONFIG_DOC, clearModelCache, currentModels } = await import("../../src/lib/ai.js");
const { DEFAULT_MODEL_MAP } = await import("../../src/logic/models.js");

const fallback = () => DEFAULT_MODEL_MAP;
const custom = { claude: "anthropic/claude-sonnet-5.5", gpt: "openai/gpt-6-sol", gemini: "google/gemini-3.5-flash-lite" };

describe("currentModels", () => {
  beforeEach(async () => {
    clearModelCache();
    await db.doc(AI_CONFIG_DOC).delete();
  });

  it("uses the deploy parameter until an admin saves models", async () => {
    expect(await currentModels(1, fallback)).toEqual({ models: DEFAULT_MODEL_MAP, custom: false });
  });

  it("uses saved models, caches them briefly, and ignores an invalid document", async () => {
    await db.doc(AI_CONFIG_DOC).set({ models: custom });
    expect(await currentModels(1_000, fallback)).toEqual({ models: custom, custom: true });
    await db.doc(AI_CONFIG_DOC).set({ models: { claude: "only-one" } });
    // Still cached within 30 seconds...
    expect((await currentModels(20_000, fallback)).models).toEqual(custom);
    // ...then the invalid document is ignored in favour of the parameter.
    expect(await currentModels(40_000, fallback)).toEqual({ models: DEFAULT_MODEL_MAP, custom: false });
  });
});
