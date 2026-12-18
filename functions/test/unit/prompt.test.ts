import { describe, expect, it } from "vitest";
import { MAX_CODE_CONTEXT_CHARS, buildMessages, buildSystemPrompt, estimateTokens, hashPrompt } from "../../src/logic/prompt.js";

describe("buildSystemPrompt", () => {
  it("names the course and omits question and code when not allowed", () => {
    const s = buildSystemPrompt({ courseTitle: "Computer Architecture", questionTitle: "Q1" });
    expect(s).toContain('"Computer Architecture"');
    expect(s).not.toContain("<question>");
    expect(s).not.toContain("<code>");
  });
  it("includes the question with and without a title", () => {
    expect(buildSystemPrompt({ courseTitle: "CA", questionTitle: "Hazards", questionPrompt: "Explain RAW." })).toContain(
      '("Hazards"):\n<question>\nExplain RAW.',
    );
    expect(buildSystemPrompt({ courseTitle: "CA", questionTitle: "", questionPrompt: "P" })).toContain("this question:\n<question>");
  });
  it("includes code, truncating very long code", () => {
    const short = buildSystemPrompt({ courseTitle: "CA", questionTitle: "", code: { language: "python", text: "x = 1" } });
    expect(short).toContain("current python code:\n<code>\nx = 1");
    const long = buildSystemPrompt({ courseTitle: "CA", questionTitle: "", code: { language: "python", text: "a".repeat(MAX_CODE_CONTEXT_CHARS + 50) } });
    expect(long).toContain("(truncated)");
    expect(long).not.toContain("a".repeat(MAX_CODE_CONTEXT_CHARS + 1));
  });
  it("skips blank code", () => {
    expect(buildSystemPrompt({ courseTitle: "CA", questionTitle: "", code: { language: "python", text: "   " } })).not.toContain("<code>");
  });
  it("appends experiment instructions last, and only when present", () => {
    const s = buildSystemPrompt({ courseTitle: "CA", questionTitle: "", armInstructions: "Never give the answer directly." });
    expect(s.endsWith("Never give the answer directly.")).toBe(true);
    expect(buildSystemPrompt({ courseTitle: "CA", questionTitle: "", armInstructions: null })).not.toContain("Never");
  });
});

describe("hashPrompt", () => {
  it("is stable and changes with the text", () => {
    expect(hashPrompt("a")).toBe(hashPrompt("a"));
    expect(hashPrompt("a")).not.toBe(hashPrompt("b"));
    expect(hashPrompt("a")).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("buildMessages", () => {
  const h = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", text: `t${i}` }));

  it("puts system first and the new message last", () => {
    const m = buildMessages("SYS", h(2), "new");
    expect(m).toEqual([
      { role: "system", content: "SYS" },
      { role: "user", content: "t0" },
      { role: "assistant", content: "t1" },
      { role: "user", content: "new" },
    ]);
  });
  it("keeps only the most recent turns and never starts with an assistant turn", () => {
    const m = buildMessages("S", h(10), "new", { maxTurns: 3, maxChars: 1e6 });
    expect(m.map((x) => x.content)).toEqual(["S", "t8", "t9", "new"]);
  });
  it("drops the oldest turns that exceed the character budget", () => {
    const history = [
      { role: "user" as const, text: "a".repeat(50) },
      { role: "assistant" as const, text: "b".repeat(50) },
      { role: "user" as const, text: "c".repeat(30) },
      { role: "assistant" as const, text: "d".repeat(30) },
    ];
    const m = buildMessages("S", history, "new", { maxTurns: 10, maxChars: 70 });
    expect(m.map((x) => x.content[0])).toEqual(["S", "c", "d", "n"]);
  });
  it("works with no history", () => {
    expect(buildMessages("S", [], "hi")).toHaveLength(2);
  });
});

describe("estimateTokens", () => {
  it("rounds up roughly four characters per token", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcde")).toBe(2);
  });
});
