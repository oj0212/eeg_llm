import { describe, expect, it } from "vitest";
import { GradeRequest, autoGradeMcq, computeTotals, validateScore, type QuestionGrade } from "../../src/logic/grading.js";

const qs = [
  { id: "m1", type: "mcq" as const, points: 2 },
  { id: "m2", type: "mcq" as const, points: 3 },
  { id: "p1", type: "paragraph" as const, points: 5 },
  { id: "m3", type: "mcq" as const, points: 1 },
];

describe("autoGradeMcq", () => {
  it("gives full marks for the key, zero for wrong or blank, skips non-MCQs and missing keys", () => {
    const g = autoGradeMcq({ m1: { choice: 1 }, m2: { choice: 0 }, p1: { text: "x" } }, qs, { m1: 1, m2: 2 }, 5);
    expect(g).toEqual({
      m1: { score: 2, max: 2, feedback: "", auto: true, gradedBy: null, gradedAt: 5 },
      m2: { score: 0, max: 3, feedback: "", auto: true, gradedBy: null, gradedAt: 5 },
    });
  });
  it("scores an unanswered MCQ as zero", () => {
    expect(autoGradeMcq({}, qs, { m3: 0 }, 1).m3!.score).toBe(0);
  });
});

describe("validateScore", () => {
  it.each([
    [3, 5, null],
    [0, 5, null],
    [5, 5, null],
    [-1, 5, "Score cannot be negative."],
    [5.5, 5, "Score cannot exceed 5."],
    [Number.NaN, 5, "Score cannot be negative."],
  ])("%d of %d -> %s", (s, m, e) => expect(validateScore(s, m)).toBe(e));
});

describe("GradeRequest", () => {
  it("defaults feedback and rejects negatives and long feedback", () => {
    expect(GradeRequest.parse({ courseId: "c", asgId: "a", uid: "u", qId: "q", score: 1 }).feedback).toBe("");
    expect(GradeRequest.safeParse({ courseId: "c", asgId: "a", uid: "u", qId: "q", score: -1 }).success).toBe(false);
    expect(GradeRequest.safeParse({ courseId: "c", asgId: "a", uid: "u", qId: "q", score: 1, feedback: "x".repeat(5001) }).success).toBe(false);
  });
});

describe("computeTotals", () => {
  const g = (score: number, max: number): QuestionGrade => ({ score, max, feedback: "", auto: false, gradedBy: "t", gradedAt: 1 });
  it("adds graded scores and reports completeness", () => {
    expect(computeTotals({ m1: g(2, 2), p1: g(4, 5) }, qs, 0)).toEqual({ raw: 6, max: 11, gradedQuestions: 2, totalQuestions: 4, latePenaltyPct: 0, final: 6, complete: false });
  });
  it("applies the late penalty and rounds to 2 decimals", () => {
    const t = computeTotals({ m1: g(2, 2), m2: g(3, 3), p1: g(4.5, 5), m3: g(1, 1) }, qs, 15);
    expect(t).toMatchObject({ raw: 10.5, final: 8.93, complete: true });
  });
  it("handles no questions", () => {
    expect(computeTotals({}, [], 0)).toMatchObject({ raw: 0, max: 0, complete: true, final: 0 });
  });
});
