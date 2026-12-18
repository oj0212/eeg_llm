import { describe, expect, it, vi } from "vitest";
import { createSaver, isAnswered, withAnswer, wordCount } from "./drafts";

describe("withAnswer", () => {
  it("merges into one question without touching others or the input", () => {
    const before = { q1: { text: "a" }, q2: { choice: 1 } };
    const after = withAnswer(before, "q1", { text: "b" });
    expect(after).toEqual({ q1: { text: "b" }, q2: { choice: 1 } });
    expect(before.q1.text).toBe("a");
    expect(withAnswer({}, "q3", { code: "x", language: "python" })).toEqual({ q3: { code: "x", language: "python" } });
  });
});

describe("isAnswered and wordCount", () => {
  it.each([
    [undefined, false],
    [{}, false],
    [{ text: " " }, false],
    [{ text: "x" }, true],
    [{ code: "y" }, true],
    [{ choice: 0 }, true],
  ])("%j -> %s", (a, e) => expect(isAnswered(a)).toBe(e));
  it("counts words", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("  a b\\n c ")).toBe(3);
  });
});

describe("createSaver", () => {
  it("coalesces rapid edits into one save of the latest value", async () => {
    vi.useFakeTimers();
    const saved: string[] = [];
    const states: string[] = [];
    const s = createSaver(async (v: string) => void saved.push(v), (st) => states.push(st), 100);
    s.schedule("a");
    s.schedule("ab");
    s.schedule("abc");
    await vi.advanceTimersByTimeAsync(150);
    expect(saved).toEqual(["abc"]);
    expect(states).toEqual(["saving", "saved"]);
    vi.useRealTimers();
  });

  it("flushes immediately and retries a failed value on the next flush", async () => {
    let fail = true;
    const saved: string[] = [];
    const states: string[] = [];
    const s = createSaver(
      async (v: string) => {
        if (fail) throw new Error("offline");
        saved.push(v);
      },
      (st) => states.push(st),
      10_000,
    );
    s.schedule("draft");
    await s.flush();
    expect(states).toEqual(["saving", "error"]);
    fail = false;
    await s.flush();
    expect(saved).toEqual(["draft"]);
    expect(states.at(-1)).toBe("saved");
  });

  it("does nothing when there is nothing to save", async () => {
    const save = vi.fn(async () => undefined);
    await createSaver(save, () => undefined).flush();
    expect(save).not.toHaveBeenCalled();
  });
});
