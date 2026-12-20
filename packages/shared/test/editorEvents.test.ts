import { describe, expect, it } from "vitest";
import { EditorEvent, LogEditorEventsRequest, MIN_PASTE_CHARS, matchPasteToAi } from "../src/editorEvents.js";
import { paths } from "../src/paths.js";

const answer = "Here is a fix:\n\n```python\ndef fib(n):\n    if n < 2:\n        return n\n    return fib(n - 1) + fib(n - 2)\n```\nThis runs in exponential time.";

describe("matchPasteToAi", () => {
  it("matches a verbatim paste regardless of whitespace and case", () => {
    expect(matchPasteToAi("def fib(n):\n  if n < 2:\n      return n", [answer])).toEqual({ matched: true, index: 0, overlap: 1 });
    expect(matchPasteToAi("THIS RUNS IN   exponential time.", ["other", answer])).toEqual({ matched: true, index: 1, overlap: 1 });
  });
  it("matches a lightly edited code block by line overlap", () => {
    const edited = "def fib(n):\n    if n < 2:\n        return n\n    return fib(n-1) + fib(n-2)  # mine";
    const m = matchPasteToAi(edited, [answer]);
    expect(m.matched).toBe(true);
    expect(m.overlap).toBeCloseTo(0.75);
  });
  it("does not match the student's own unrelated code", () => {
    const m = matchPasteToAi("for i in range(10):\n    total += values[i] * weights[i]\nprint(total)", [answer]);
    expect(m.matched).toBe(false);
    expect(m.overlap).toBe(0);
  });
  it("reports the best partial overlap below the threshold without matching", () => {
    const pasted = "def fib(n):\n    x = 1\n    y = 2\n    z = 3\n    return x";
    const m = matchPasteToAi(pasted, [answer]);
    expect(m).toMatchObject({ matched: false, index: 0 });
    expect(m.overlap).toBeCloseTo(0.2);
  });
  it("ignores pastes shorter than the minimum", () => {
    expect(matchPasteToAi("fib(n)", [answer])).toEqual({ matched: false, index: null, overlap: 0 });
    expect(MIN_PASTE_CHARS).toBe(20);
  });
  it("handles no AI answers, and long single-line pastes with no usable lines", () => {
    expect(matchPasteToAi("x".repeat(30), [])).toEqual({ matched: false, index: null, overlap: 0 });
    expect(matchPasteToAi("ab\ncd\nef\ngh\nij\nkl\nmn\nop\nqr\nst", [answer]).matched).toBe(false);
  });
  it("prefers a verbatim match over an earlier partial one", () => {
    const partial = "def fib(n):\n    if n < 2:";
    const pasted = "def fib(n):\n    if n < 2:\n        return n\n    return 0";
    const m = matchPasteToAi(pasted, [partial, "prefix " + pasted + " suffix"]);
    expect(m).toEqual({ matched: true, index: 1, overlap: 1 });
  });
});

describe("EditorEvent schema", () => {
  it("accepts each event type", () => {
    for (const e of [
      { type: "snapshot", clientTs: 1, language: "python", code: "x=1" },
      { type: "run", clientTs: 1, language: "python", ok: true, timedOut: false, durationMs: 12, stdoutChars: 3, stderr: "" },
      { type: "paste", clientTs: 1, text: "x", source: "external", blocked: true },
      { type: "focus", clientTs: 1, state: "lost" },
      { type: "language", clientTs: 1, language: "c" },
    ]) expect(EditorEvent.safeParse(e).success).toBe(true);
  });
  it("rejects unknown types and oversized batches", () => {
    expect(EditorEvent.safeParse({ type: "keystroke", clientTs: 1 }).success).toBe(false);
    const ev = { type: "focus", clientTs: 1, state: "lost" };
    expect(LogEditorEventsRequest.safeParse({ courseId: "c", asgId: "a", qId: "q", events: Array(51).fill(ev) }).success).toBe(false);
    expect(LogEditorEventsRequest.safeParse({ courseId: "c", asgId: "a", qId: "q", events: [] }).success).toBe(false);
  });
  it("builds editor event paths", () => {
    expect(paths.editorEvents("c", "a", "q", "u")).toBe("editorEvents/c__a__q__u/events");
    expect(paths.editorEventsParent("c", "a", "q", "u")).toBe("editorEvents/c__a__q__u");
  });
});
