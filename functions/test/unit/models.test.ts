import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL_MAP, MODEL_LABELS, parseModelMap } from "../../src/logic/models.js";

describe("parseModelMap", () => {
  it("falls back to the defaults when unset or blank", () => {
    expect(parseModelMap(undefined)).toEqual(DEFAULT_MODEL_MAP);
    expect(parseModelMap("  ")).toEqual(DEFAULT_MODEL_MAP);
  });
  it("parses a full map", () => {
    const m = { claude: "anthropic/claude-sonnet-4.5", gpt: "openai/gpt-4.1-mini", gemini: "google/gemini-2.5-pro" };
    expect(parseModelMap(JSON.stringify(m))).toEqual(m);
  });
  it("rejects partial maps, unknown keys and bad JSON", () => {
    expect(() => parseModelMap('{"claude":"x/y"}')).toThrow();
    expect(() => parseModelMap(JSON.stringify({ ...DEFAULT_MODEL_MAP, llama: "meta/llama" }))).toThrow();
    expect(() => parseModelMap("{not json")).toThrow();
  });
  it("labels every model", () => expect(Object.keys(MODEL_LABELS).sort()).toEqual(["claude", "gemini", "gpt"]));
});
