import { describe, expect, it } from "vitest";
import { buildReplay, summarize, type StoredEvent } from "./replay";

const e = (o: Partial<StoredEvent> & Pick<StoredEvent, "type">): StoredEvent => ({ serverTs: 1, seq: 0, clientTs: 1, ...o });

describe("buildReplay", () => {
  it("orders by server time then sequence, and attaches events to the next snapshot", () => {
    const frames = buildReplay([
      e({ type: "snapshot", serverTs: 2, seq: 0, clientTs: 20, code: "b", language: "python" }),
      e({ type: "paste", serverTs: 1, seq: 1, clientTs: 11, text: "x" }),
      e({ type: "snapshot", serverTs: 1, seq: 0, clientTs: 10, code: "a", language: "python" }),
      e({ type: "run", serverTs: 2, seq: 1, clientTs: 21, ok: true }),
    ]);
    expect(frames.map((f) => f.code)).toEqual(["a", "b", "b"]);
    expect(frames[1]!.events.map((x) => x.type)).toEqual(["paste"]);
    expect(frames[2]!.events.map((x) => x.type)).toEqual(["run"]);
  });
  it("breaks remaining ties by client time and keeps the last language", () => {
    const frames = buildReplay([
      e({ type: "snapshot", serverTs: 1, seq: 0, clientTs: 2, code: "y" }),
      e({ type: "snapshot", serverTs: 1, seq: 0, clientTs: 1, code: "x", language: "c" }),
    ]);
    expect(frames.map((f) => [f.code, f.language])).toEqual([["x", "c"], ["y", "c"]]);
  });
  it("handles no events, and events with no snapshot", () => {
    expect(buildReplay([])).toEqual([]);
    expect(buildReplay([e({ type: "focus", state: "lost", clientTs: 5 })])).toEqual([{ ts: 5, code: "", language: "python", events: [e({ type: "focus", state: "lost", clientTs: 5 })] }]);
  });
});

describe("summarize", () => {
  it("counts runs, failures, pastes by kind and focus losses", () => {
    expect(
      summarize([
        e({ type: "snapshot" }),
        e({ type: "run", ok: true }),
        e({ type: "run", ok: false }),
        e({ type: "paste", source: "internal", aiMatch: { matched: true, overlap: 1, sessionId: "s", turnId: "t" } }),
        e({ type: "paste", source: "external", blocked: true }),
        e({ type: "focus", state: "lost" }),
        e({ type: "focus", state: "regained" }),
      ]),
    ).toEqual({ snapshots: 1, runs: 2, failedRuns: 1, pastes: 2, aiPastes: 1, externalPastes: 1, blockedPastes: 1, focusLosses: 1 });
  });
});
