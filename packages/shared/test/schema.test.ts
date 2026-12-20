import { describe, expect, it } from "vitest";
import { Answer, Draft, Question } from "../src/schema.js";
import { istDayKey } from "../src/time.js";
import { paths } from "../src/paths.js";

const base = { prompt: "Explain pipelining.", points: 5, order: 0 };

describe("Question", () => {
  it("accepts a paragraph question and fills defaults", () => {
    const q = Question.parse({ ...base, type: "paragraph", maxWords: 300 });
    expect(q.title).toBe("");
    expect(q.permissions).toEqual({});
  });
  it("requires at least two options for an MCQ", () => {
    expect(Question.safeParse({ ...base, type: "mcq", options: ["only one"] }).success).toBe(false);
    expect(Question.safeParse({ ...base, type: "mcq" }).success).toBe(false);
    expect(Question.safeParse({ ...base, type: "mcq", options: ["A", "B"] }).success).toBe(true);
  });
  it("rejects options on non-MCQ questions", () => {
    expect(Question.safeParse({ ...base, type: "code", options: ["A", "B"] }).success).toBe(false);
  });
  it("accepts a code question with language and starter code", () => {
    expect(Question.safeParse({ ...base, type: "code", language: "python", starterCode: "print(1)" }).success).toBe(true);
  });
});

describe("Answer and Draft", () => {
  it("rejects unknown answer fields", () => {
    expect(Answer.safeParse({ text: "x", hack: true }).success).toBe(false);
  });
  it("limits MCQ choices to the option range", () => {
    expect(Answer.safeParse({ choice: 10 }).success).toBe(false);
    expect(Answer.safeParse({ choice: 3 }).success).toBe(true);
  });
  it("parses a draft with defaults", () => {
    expect(Draft.parse({ uid: "u", courseId: "c", asgId: "a", updatedAt: 1 }).answers).toEqual({});
  });
});

describe("istDayKey", () => {
  it("rolls over at midnight IST, not UTC", () => {
    expect(istDayKey(Date.UTC(2027, 0, 10, 18, 29, 59))).toBe("2027-01-10");
    expect(istDayKey(Date.UTC(2027, 0, 10, 18, 30, 0))).toBe("2027-01-11");
  });
});

describe("Phase 2 paths", () => {
  it("ends draft and submission ids with _{uid} for the ownership rule", () => {
    expect(paths.draft("comp-arch", "a1", "u9")).toBe("drafts/comp-arch__a1_u9");
    expect(paths.submission("comp-arch", "a1", "u9")).toBe("submissions/comp-arch__a1_u9");
  });
  it("zero-pads submission versions so they sort", () => {
    expect(paths.submissionVersion("c", "a", "u", 7)).toBe("submissions/c__a_u/versions/0007");
  });
  it("builds the remaining Phase 2 paths", () => {
    expect([
      paths.questions("c", "a"),
      paths.questionSecret("c", "a", "q"),
      paths.accessSecret("c", "a"),
      paths.unlock("c", "a", "u"),
      paths.chatSession("s"),
      paths.chatTurns("s"),
      paths.chatSessionPrivate("s"),
      paths.usageDaily("u", "2027-01-10"),
      paths.usageQuestion("c", "a", "q", "u"),
      paths.grades("c", "a", "u"),
    ]).toEqual([
      "courses/c/assignments/a/questions",
      "courses/c/assignments/a/questionSecrets/q",
      "courses/c/assignments/a/secrets/access",
      "unlocks/c__a__u",
      "chatSessions/s",
      "chatSessions/s/turns",
      "chatSessionsPrivate/s",
      "usage/u__2027-01-10",
      "usage/c__a__q__u",
      "grades/c__a_u",
    ]);
  });
});
