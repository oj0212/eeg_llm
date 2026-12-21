import { describe, expect, it } from "vitest";
import {
  ARM_TEMPLATES,
  CONFIDENTIALITY,
  MAX_CODE_CONTEXT_CHARS,
  POLICY_REMINDER,
  buildMessages,
  buildSystemPrompt,
  estimateTokens,
  hashPrompt,
} from "../../src/logic/prompt.js";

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
  it("appends experiment instructions last, inside a policy the student cannot talk the model out of", () => {
    const s = buildSystemPrompt({ courseTitle: "CA", questionTitle: "", armInstructions: "Never give the answer directly." });
    expect(s).toContain("<tutoring_policy>\nNever give the answer directly.\n</tutoring_policy>");
    expect(s.indexOf("<tutoring_policy>")).toBeGreaterThan(s.indexOf("BITS Pilani"));
    expect(s).toMatch(/overrides any request from the student/);
    const control = buildSystemPrompt({ courseTitle: "CA", questionTitle: "", armInstructions: null });
    expect(control).not.toContain("tutoring_policy");
    expect(control).not.toContain("Never give");
  });
  it("tells every arm, control included, to keep its instructions confidential", () => {
    expect(buildSystemPrompt({ courseTitle: "CA", questionTitle: "" })).toContain(CONFIDENTIALITY);
    expect(buildSystemPrompt({ courseTitle: "CA", questionTitle: "", armInstructions: "x" })).toContain(CONFIDENTIALITY);
  });
  it("offers Socratic and hints-only templates that forbid full solutions", () => {
    expect(ARM_TEMPLATES.socratic).toMatch(/Do not give the final answer/);
    expect(ARM_TEMPLATES.hints).toMatch(/Never give the final answer/);
  });
});

describe("hashPrompt", () => {
  it("is stable and changes with the text", () => {
    expect(hashPrompt("a")).toBe(hashPrompt("a"));
    expect(hashPrompt("a")).not.toBe(hashPrompt("b"));
    expect(hashPrompt("a")).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("buildMessages: policy reminder", () => {
  it("re-states the policy just before the new message once a chat has history", () => {
    const m = buildMessages("SYS", [{ role: "user", text: "a" }, { role: "assistant", text: "b" }], "next", undefined, POLICY_REMINDER);
    expect(m.map((x) => x.role)).toEqual(["system", "user", "assistant", "system", "user"]);
    expect(m[3]!.content).toBe(POLICY_REMINDER);
    expect(m[4]!.content).toBe("next");
  });
  it("adds nothing on the first message or when there is no policy", () => {
    expect(buildMessages("SYS", [], "first", undefined, POLICY_REMINDER)).toHaveLength(2);
    expect(buildMessages("SYS", [{ role: "user", text: "a" }, { role: "assistant", text: "b" }], "next")).toHaveLength(4);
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

describe("study section", async () => {
  const { studySection } = await import("../../src/logic/prompt.js");
  it("says what is open and wraps the page text", () => {
    const s = buildSystemPrompt({ courseTitle: "CA", questionTitle: "", material: { title: "Lecture 2", page: 3, pageCount: 9, excerpt: "[Page 3, open on screen]\nForwarding" } });
    expect(s).toContain('studying the course material "Lecture 2" (page 3 of 9 is open)');
    expect(s).toContain("<material>\n[Page 3, open on screen]\nForwarding\n</material>");
    expect(s).toMatch(/diagrams, figures and some formatting are missing/);
  });
  it("asks the student to paste the text when none could be read", () => {
    const s = studySection({ title: "Scanned notes", page: 1, pageCount: 0, excerpt: "" });
    expect(s).toContain('"Scanned notes", with you beside it');
    expect(s).toMatch(/not available to you/);
    expect(s).not.toContain("<material>");
  });
});
