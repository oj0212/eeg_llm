import { describe, expect, it } from "vitest";
import { Question, resolveAccess } from "@platform/shared";
import {
  DeleteQuestionRequest,
  UpsertAssignmentRequest,
  UpsertQuestionRequest,
  countWords,
  studentQuestionView,
} from "../../src/logic/assignment.js";

const T = Date.UTC(2027, 0, 10);
const H = 3600_000;
const assignment = { title: "Lab 1", status: "draft", window: { availableFrom: T, dueAt: T + H } };

describe("UpsertAssignmentRequest", () => {
  it("accepts a draft and fills defaults", () => {
    const r = UpsertAssignmentRequest.parse({ courseId: "comp-arch", assignment });
    expect(r.assignment.permissions).toEqual({});
    expect(r.assignment.maxSubmissions).toBeNull();
  });
  it("requires a publish time for scheduled assignments", () => {
    expect(UpsertAssignmentRequest.safeParse({ courseId: "c1", assignment: { ...assignment, status: "scheduled" } }).success).toBe(false);
    expect(UpsertAssignmentRequest.safeParse({ courseId: "c1", assignment: { ...assignment, status: "scheduled", publishAt: T } }).success).toBe(true);
  });
  it("rejects bad ids and bad windows", () => {
    expect(UpsertAssignmentRequest.safeParse({ courseId: "c/1", assignment }).success).toBe(false);
    expect(UpsertAssignmentRequest.safeParse({ courseId: "c1", assignment: { ...assignment, window: { availableFrom: T, dueAt: T - 1 } } }).success).toBe(false);
  });
});

describe("UpsertQuestionRequest", () => {
  const mcq = { type: "mcq", prompt: "Which?", points: 1, order: 0, options: ["A", "B", "C"] };
  it("requires a valid correct option for MCQs", () => {
    expect(UpsertQuestionRequest.safeParse({ courseId: "c", asgId: "a", question: mcq }).success).toBe(false);
    expect(UpsertQuestionRequest.safeParse({ courseId: "c", asgId: "a", question: mcq, correctOption: 3 }).success).toBe(false);
    expect(UpsertQuestionRequest.safeParse({ courseId: "c", asgId: "a", question: mcq, correctOption: 2 }).success).toBe(true);
  });
  it("rejects an MCQ with no options even when a correct option is given", () => {
    const noOptions = { type: "mcq", prompt: "Which?", points: 1, order: 0 };
    expect(UpsertQuestionRequest.safeParse({ courseId: "c", asgId: "a", question: noOptions, correctOption: 0 }).success).toBe(false);
  });
  it("rejects a correct option on non-MCQs", () => {
    const para = { type: "paragraph", prompt: "Explain.", points: 5, order: 1 };
    expect(UpsertQuestionRequest.safeParse({ courseId: "c", asgId: "a", question: para, correctOption: 0 }).success).toBe(false);
    expect(UpsertQuestionRequest.safeParse({ courseId: "c", asgId: "a", question: para }).success).toBe(true);
  });
  it("validates delete requests", () => {
    expect(DeleteQuestionRequest.safeParse({ courseId: "c", asgId: "a", qId: "q" }).success).toBe(true);
    expect(DeleteQuestionRequest.safeParse({ courseId: "c", asgId: "a" }).success).toBe(false);
  });
});

describe("studentQuestionView", () => {
  const decide = (status: "published" | "draft", permissions = {}) =>
    resolveAccess({
      courseDefaults: {},
      labNetworks: [],
      assignment: { status, window: { availableFrom: T, dueAt: T + H }, permissions },
      student: { uid: "u" },
      access: { codeUnlocked: false },
      now: T + 1,
    });
  const q = Question.parse({ type: "mcq", title: "Q1", prompt: "Pick", points: 2, order: 0, options: ["A", "B"] });

  it("shows content and offered tools when the student may view", () => {
    const v = studentQuestionView("q1", q, decide("published"));
    expect(v).toMatchObject({ id: "q1", visible: true, prompt: "Pick", options: ["A", "B"], canChat: true, canRun: true, denyReasons: [] });
    expect(v.allowedModels).toEqual(["claude", "gpt", "gemini"]);
  });
  it("hides content but keeps the outline when the student may not view", () => {
    const v = studentQuestionView("q1", q, decide("draft"));
    expect(v).toMatchObject({ visible: false, prompt: null, options: null, canChat: false, starterCode: null });
    expect(v.denyReasons).toContain("assignment_not_published");
  });
  it("reflects disabled AI and running", () => {
    const v = studentQuestionView("q1", q, decide("published", { llmEnabled: "deny", editorRun: "deny" }));
    expect(v.canChat).toBe(false);
    expect(v.canRun).toBe(false);
  });
  it("passes through code question fields", () => {
    const code = Question.parse({ type: "code", prompt: "Write", points: 3, order: 1, language: "python", starterCode: "def f():", maxWords: undefined });
    const v = studentQuestionView("q2", code, decide("published"));
    expect(v).toMatchObject({ language: "python", starterCode: "def f():", options: null, maxWords: null });
  });
  it("uses the first allowed language when the question names none", () => {
    const para = Question.parse({ type: "paragraph", prompt: "Explain", points: 1, order: 2, maxWords: 200 });
    const v = studentQuestionView("q3", para, decide("published"));
    expect(v).toMatchObject({ language: null, canRun: true, maxWords: 200 });
  });
});

describe("countWords", () => {
  it.each([
    ["", 0],
    ["   ", 0],
    ["one", 1],
    [" two  words\nhere ", 3],
  ])("%j -> %i", (text, n) => expect(countWords(text)).toBe(n));
});
