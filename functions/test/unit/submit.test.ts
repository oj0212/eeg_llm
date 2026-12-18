import { describe, expect, it } from "vitest";
import { resolveAccess, type AccessDecision } from "@platform/shared";
import { cleanAnswers, hasAnyAnswer, planAutoSubmissions, planSubmission } from "../../src/logic/submit.js";

const T = Date.UTC(2027, 0, 10);
const H = 3600_000;
const D = 24 * H;
const window = { availableFrom: T, dueAt: T + D, hardCloseAt: T + 3 * D };
const policy = { penaltyPctPerDay: 10, maxPenaltyPct: 100 };

function decide(now: number): AccessDecision {
  return resolveAccess({
    courseDefaults: {},
    labNetworks: [],
    assignment: { status: "published", window, latePolicy: policy, permissions: {} },
    student: { uid: "u" },
    access: { codeUnlocked: false },
    now,
  });
}

describe("cleanAnswers and hasAnyAnswer", () => {
  it("drops answers to questions that no longer exist", () => {
    expect(cleanAnswers({ q1: { text: "a" }, gone: { text: "b" } }, ["q1", "q2"])).toEqual({ q1: { text: "a" } });
    expect(cleanAnswers(undefined, ["q1"])).toEqual({});
  });
  it.each([
    [{}, false],
    [{ q: { text: "  " } }, false],
    [{ q: { code: "\n" } }, false],
    [{ q: {} }, false],
    [{ q: { text: "x" } }, true],
    [{ q: { code: "print(1)" } }, true],
    [{ q: { choice: 0 } }, true],
  ])("%j -> %s", (answers, expected) => expect(hasAnyAnswer(answers)).toBe(expected));
});

describe("planSubmission", () => {
  const base = { answers: { q1: { text: "ans" }, junk: { text: "x" } }, questionIds: ["q1"], existingVersions: 0, maxSubmissions: null };

  it("creates version 1 on time with no penalty", () => {
    const p = planSubmission({ ...base, decision: decide(T + H), now: T + H });
    expect(p).toEqual({
      ok: true,
      version: { version: 1, answers: { q1: { text: "ans" } }, submittedAt: T + H, late: false, latePenaltyPct: 0, auto: false },
    });
  });
  it("marks late submissions with the penalty", () => {
    const now = T + D + 1;
    const p = planSubmission({ ...base, decision: decide(now), now, existingVersions: 1 });
    expect(p.ok && p.version).toMatchObject({ version: 2, late: true, latePenaltyPct: 10 });
  });
  it("refuses after hard close and at the submission limit", () => {
    expect(planSubmission({ ...base, decision: decide(T + 4 * D), now: T + 4 * D })).toEqual({ ok: false, reasons: ["closed"] });
    expect(planSubmission({ ...base, decision: decide(T + H), now: T + H, existingVersions: 2, maxSubmissions: 2 })).toEqual({
      ok: false,
      reasons: ["submission_limit_reached"],
    });
  });
});

describe("planAutoSubmissions", () => {
  const after = T + 3 * D + 1;
  it("submits non-empty drafts at hard close for students who never submitted", () => {
    const out = planAutoSubmissions({
      window,
      latePolicy: policy,
      questionIds: ["q1"],
      now: after,
      candidates: [
        { uid: "draft", answers: { q1: { text: "work" } }, alreadySubmitted: false },
        { uid: "empty", answers: { q1: { text: " " } }, alreadySubmitted: false },
        { uid: "none", answers: undefined, alreadySubmitted: false },
        { uid: "done", answers: { q1: { text: "x" } }, alreadySubmitted: true },
      ],
    });
    expect(out).toEqual([
      { uid: "draft", version: { version: 1, answers: { q1: { text: "work" } }, submittedAt: T + 3 * D, late: true, latePenaltyPct: 20, auto: true } },
    ]);
  });
  it("waits for a student's extended hard close", () => {
    const out = planAutoSubmissions({
      window,
      latePolicy: undefined,
      questionIds: ["q1"],
      now: after,
      candidates: [{ uid: "ext", extension: { dueAt: T + 5 * D, grantedBy: "a" }, answers: { q1: { text: "w" } }, alreadySubmitted: false }],
    });
    expect(out).toEqual([]);
  });
  it("does nothing before hard close, and marks on-time auto submissions as not late", () => {
    const tight = { availableFrom: T, dueAt: T + D };
    expect(planAutoSubmissions({ window: tight, latePolicy: policy, questionIds: ["q1"], now: T + D, candidates: [{ uid: "u", answers: { q1: { choice: 1 } }, alreadySubmitted: false }] })).toEqual([]);
    const out = planAutoSubmissions({ window: tight, latePolicy: policy, questionIds: ["q1"], now: T + D + 1, candidates: [{ uid: "u", answers: { q1: { choice: 1 } }, alreadySubmitted: false }] });
    expect(out[0]!.version).toMatchObject({ late: false, latePenaltyPct: 0, submittedAt: T + D });
  });
});
