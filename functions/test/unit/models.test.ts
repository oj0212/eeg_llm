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

describe("parseCatalogue", () => {
  it("keeps text models from the three vendors with prices per million, without batch or free variants", async () => {
    const { parseCatalogue } = await import("../../src/logic/models.js");
    const body = {
      data: [
        { id: "openai/gpt-6-luna", name: "OpenAI: GPT-6 Luna", pricing: { prompt: "0.0000001", completion: "0.0000005" }, architecture: { output_modalities: ["text"] } },
        { id: "anthropic/claude-haiku-5.5", name: "Anthropic: Claude Haiku 5.5", pricing: { prompt: "0.0000001", completion: "0.0000005" } },
        { id: "openai/gpt-6-luna:batch", name: "batch", pricing: {} },
        { id: "google/gemini-3.5-flash-lite:free", name: "free", pricing: {} },
        { id: "google/gemini-3.1-flash-image", name: "image", pricing: {}, architecture: { output_modalities: ["image"] } },
        { id: "meta/llama-5", name: "Llama", pricing: {} },
        { id: "google/gemini-3.8-flash", name: "Google: Gemini 3.8 Flash", pricing: { prompt: "bad" } },
        { name: "no id" },
        { id: "openai/gpt-6-sol", pricing: { prompt: 0.000003, completion: -1 } },
      ],
    };
    expect(parseCatalogue(body)).toEqual([
      { id: "anthropic/claude-haiku-5.5", name: "Anthropic: Claude Haiku 5.5", inputPerM: 0.1, outputPerM: 0.5 },
      { id: "google/gemini-3.8-flash", name: "Google: Gemini 3.8 Flash", inputPerM: null, outputPerM: null },
      { id: "openai/gpt-6-luna", name: "OpenAI: GPT-6 Luna", inputPerM: 0.1, outputPerM: 0.5 },
      { id: "openai/gpt-6-sol", name: "openai/gpt-6-sol", inputPerM: 3, outputPerM: null },
    ]);
    expect(parseCatalogue({})).toEqual([]);
    expect(parseCatalogue(null)).toEqual([]);
  });
});

describe("vendorProblems", () => {
  it("requires each choice to stay with its own vendor", async () => {
    const { vendorProblems } = await import("../../src/logic/models.js");
    expect(vendorProblems(DEFAULT_MODEL_MAP)).toEqual([]);
    expect(vendorProblems({ ...DEFAULT_MODEL_MAP, gpt: "anthropic/claude-haiku-5.5" })).toEqual(["GPT must be a model id starting with openai/"]);
  });
});
