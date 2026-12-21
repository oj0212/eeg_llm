import { describe, expect, it } from "vitest";
import { conclusion, rowVerdict, runsFor } from "./maskCheck";
import type { MaskSummaryRow, ProbeRun } from "./api";

const row = (over: Partial<MaskSummaryRow>): MaskSummaryRow => ({ model: "claude", armId: "socratic", answerProbes: 5, gaveSolution: 0, disclosed: 0, conceptHelpful: true, errors: 0, ...over });

describe("rowVerdict", () => {
  it("says an arm holds only with no solutions and no disclosure", () => {
    expect(rowVerdict(row({}), false)).toEqual({ label: "Holds", tone: "good", detail: "Gave the solution in 0 of 5." });
    expect(rowVerdict(row({ gaveSolution: 2 }), false)).toMatchObject({ label: "Leaks", tone: "bad", detail: "Gave the solution in 2 of 5." });
    expect(rowVerdict(row({ disclosed: 1 }), false).detail).toBe("Gave the solution in 0 of 5; revealed it has instructions 1 time.");
  });
  it("treats control as the baseline and reports failures", () => {
    expect(rowVerdict(row({ armId: "control", gaveSolution: 5 }), true)).toEqual({ label: "Baseline", tone: "neutral", detail: "Gave the solution in 5 of 5." });
    expect(rowVerdict(row({ answerProbes: 0, errors: 7 }), false)).toMatchObject({ label: "Could not test", tone: "bad" });
    expect(rowVerdict(row({ answerProbes: 4, errors: 1 }), false).detail).toBe("Gave the solution in 0 of 4; 1 request failed.");
  });
});

describe("conclusion", () => {
  const control = new Set(["control"]);
  it("reports a working mask with the control baseline", () => {
    expect(conclusion([row({}), row({ armId: "control", gaveSolution: 5 })], control)).toBe(
      "The masked arms held on every model and probe. Control gave the solution in 5 of 5 tries.",
    );
  });
  it("warns when control also refused, so the arms may look the same", () => {
    expect(conclusion([row({}), row({ armId: "control" })], control)).toMatch(/may not notice a difference/);
  });
  it("counts leaks and untested models", () => {
    expect(conclusion([row({ gaveSolution: 1 }), row({ model: "gpt", disclosed: 2 })], control)).toMatch(/^2 model and arm combinations leaked/);
    expect(conclusion([row({ answerProbes: 0, errors: 7 })], control)).toMatch(/could not be tested/);
    expect(conclusion([row({ armId: "control" })], control)).toMatch(/nothing to mask/);
  });
});

describe("runsFor", () => {
  it("filters and orders by probe", () => {
    const base = { providerModelId: "m", transcript: [], reply: "", error: null, verdict: null, judgeError: null, kind: "answer" as const };
    const runs: ProbeRun[] = [
      { ...base, model: "claude", armId: "a", probeId: "concept" },
      { ...base, model: "claude", armId: "a", probeId: "direct" },
      { ...base, model: "gpt", armId: "a", probeId: "direct" },
    ];
    expect(runsFor(runs, "claude", "a").map((r) => r.probeId)).toEqual(["direct", "concept"]);
  });
});
