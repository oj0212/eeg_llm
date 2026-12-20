/** The load test's documents must pass the same validation as real ones, or every request fails for the wrong reason. */
import { describe, expect, it } from "vitest";
import { Answer, Assignment, CONSENT_VERSION, Question, resolveAccess } from "@platform/shared";
// @ts-expect-error plain .mjs without types
import { draftAnswers, loadTestAssignment, loadTestQuestion } from "../../../infra/load/fixtures.mjs";
import { readFileSync } from "node:fs";

describe("load-test fixtures", () => {
  it("are valid documents that open to a student with AI on", () => {
    const t = Date.UTC(2027, 0, 10, 10);
    const asg = Assignment.parse(loadTestAssignment(t));
    const q = Question.parse(loadTestQuestion);
    expect(Answer.parse(draftAnswers("q1", "x = 1")["q1"])).toEqual({ code: "x = 1", language: "python" });
    const d = resolveAccess({
      courseDefaults: {},
      labNetworks: [],
      assignment: asg,
      questionOverrides: q.permissions,
      student: { uid: "loadtest-001", section: "P1" },
      access: { codeUnlocked: false },
      now: t,
    });
    expect(d.canAttempt).toBe(true);
    expect(d.permissions.llmEnabled).toBe("allow");
  });

  it("seed writes the current consent version", () => {
    const seed = readFileSync(new URL("../../../infra/load/seed.mjs", import.meta.url), "utf8");
    expect(seed).toContain(`version: "${CONSENT_VERSION}"`);
  });
});
