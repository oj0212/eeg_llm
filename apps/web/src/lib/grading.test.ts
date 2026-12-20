import { describe, expect, it } from "vitest";
import { gradeState, gradebookCsv, nextUngraded, parseScore, studentLabel } from "./grading";
import type { GradingData, GradingRow } from "./api";

const row = (uid: string, grades: GradingRow["grades"] = {}, version = 1): GradingRow => ({
  uid, name: `Name ${uid}`, email: `${uid}@x`, section: "P1", version, submittedAt: Date.UTC(2027, 0, 10), late: false, latePenaltyPct: 0, auto: false,
  answers: {}, grades, released: false, totals: { raw: 0, max: 7, gradedQuestions: 0, totalQuestions: 2, latePenaltyPct: 0, final: 0, complete: false },
});
const g = (score: number, auto = false, version = 1) => ({ score, max: 5, feedback: "", auto, gradedBy: "t", gradedAt: 1, version });

describe("studentLabel", () => {
  it("shows the name unless blind or hidden", () => {
    expect(studentLabel({ uid: "abcdef123", name: "Asha" }, false)).toBe("Asha");
    expect(studentLabel({ uid: "abcdef123", name: "Asha" }, true)).toBe("Student abcdef");
    expect(studentLabel({ uid: "abcdef123", name: null }, false)).toBe("Student abcdef");
  });
});

describe("gradeState", () => {
  it.each([
    [row("u"), "ungraded"],
    [row("u", { q: g(3) }), "graded"],
    [row("u", { q: g(2, true) }), "auto"],
    [row("u", { q: g(3, false, 1) }, 2), "regrade"],
    [row("u", { q: { ...g(3), version: undefined } }, 2), "graded"],
  ] as const)("%# -> %s", (r, s) => expect(gradeState(r, "q")).toBe(s));
});

describe("nextUngraded", () => {
  const rows = [row("a", { q: g(1) }), row("b"), row("c", { q: g(1) }), row("d", { q: g(1, false, 1) }, 2)];
  it("finds the next row needing work, wrapping around", () => {
    expect(nextUngraded(rows, "q", 0)).toBe(1);
    expect(nextUngraded(rows, "q", 1)).toBe(3);
    expect(nextUngraded(rows, "q", 3)).toBe(1);
  });
  it("returns null when everything is graded", () => {
    expect(nextUngraded([row("a", { q: g(1) })], "q", 0)).toBeNull();
  });
});

describe("parseScore", () => {
  it.each([
    ["4", 5, 4],
    ["4.256", 5, 4.26],
    ["0", 5, 0],
    ["", 5, "Enter a score."],
    ["abc", 5, "Enter a number."],
    ["-1", 5, "Score cannot be negative."],
    ["6", 5, "Score cannot exceed 5."],
  ])("%j of %d -> %j", (t, m, out) => expect(parseScore(t, m)).toBe(out));
});

describe("gradebookCsv", () => {
  const data: GradingData = {
    assignment: { title: "Lab", window: { dueAt: 0 }, gradesReleasedAt: null },
    questions: [{ id: "q1", type: "mcq", title: "", prompt: "", points: 2, options: ["a", "b"] }, { id: "q2", type: "paragraph", title: "Explain", prompt: "", points: 5, options: null }],
    answerKey: {}, notSubmitted: 0, showNames: true,
    rows: [{ ...row("u1", { q1: g(2, true), q2: g(4) }), totals: { raw: 6, max: 7, gradedQuestions: 2, totalQuestions: 2, latePenaltyPct: 0, final: 6, complete: true } }],
  };
  it("writes one row per student with per-question scores and totals", () => {
    const csv = gradebookCsv(data, false).trim().split("\n");
    expect(csv[0]).toBe("student,email,section,version,submitted,late,1. mcq (/2),2. Explain (/5),raw,max,latePenaltyPct,final,complete");
    expect(csv[1]).toBe("Name u1,u1@x,P1,1,2027-01-10T00:00:00.000Z,no,2,4,6,7,0,6,yes");
  });
  it("hides names and emails when blind", () => {
    expect(gradebookCsv(data, true)).toContain("Student u1,,P1");
  });
});
