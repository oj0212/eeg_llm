import { describe, expect, it } from "vitest";
import { explainModelError, mapProblems, optionsFor, priceLabel, sameMap } from "./aiModels";

const map = { claude: "anthropic/claude-haiku-5.5", gpt: "openai/gpt-6-luna", gemini: "google/gemini-3.8-flash" };

describe("explainModelError", () => {
  it("says what to do for the common OpenRouter failures", () => {
    expect(explainModelError("OpenRouter HTTP 401: No auth credentials found")).toMatch(/key is missing or wrong/);
    expect(explainModelError("OpenRouter HTTP 402: Insufficient credits")).toMatch(/run out of credit/);
    expect(explainModelError("OpenRouter HTTP 404: No endpoints found for openai/gpt-4o-mini.")).toMatch(/does not offer this model id/);
    expect(explainModelError("OpenRouter HTTP 429: Rate limit exceeded")).toMatch(/rate-limiting/);
    expect(explainModelError("The operation was aborted due to timeout")).toMatch(/did not answer in time/);
    expect(explainModelError("OpenRouter HTTP 503: upstream")).toMatch(/provider had an error/);
    expect(explainModelError("something odd")).toBe("something odd");
  });
});

describe("model choices", () => {
  const catalogue = [
    { id: "anthropic/claude-haiku-5.5", name: "Haiku", inputPerM: 0.1, outputPerM: 0.5 },
    { id: "openai/gpt-6-luna", name: "Luna", inputPerM: 3, outputPerM: 15 },
    { id: "google/x", name: "X", inputPerM: null, outputPerM: null },
  ];
  it("offers only the choice's own vendor", () => {
    expect(optionsFor("claude", catalogue).map((c) => c.id)).toEqual(["anthropic/claude-haiku-5.5"]);
    expect(optionsFor("gemini", catalogue).map((c) => c.id)).toEqual(["google/x"]);
  });
  it("formats prices per million tokens", () => {
    expect(priceLabel(catalogue[0])).toBe("$0.10 in, $0.50 out per million tokens");
    expect(priceLabel(catalogue[1])).toBe("$3 in, $15 out per million tokens");
    expect(priceLabel(catalogue[2])).toBeNull();
    expect(priceLabel(undefined)).toBeNull();
  });
  it("blocks blank ids and the wrong vendor", () => {
    expect(mapProblems(map)).toEqual({});
    expect(mapProblems({ ...map, gpt: "", gemini: "anthropic/claude-haiku-5.5" })).toEqual({ gpt: "Enter a model id.", gemini: "Must start with google/" });
  });
  it("compares maps", () => {
    expect(sameMap(map, { ...map })).toBe(true);
    expect(sameMap(map, { ...map, gpt: "openai/other" })).toBe(false);
  });
});
