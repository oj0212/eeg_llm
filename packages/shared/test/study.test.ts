import { describe, expect, it } from "vitest";
import { STUDY_ASG_ID, isStudy, studyAssignment, studyExcerpt, studyPausedBy, type OpenAssessment } from "../src/study.js";

const NOW = Date.UTC(2027, 1, 10, 10);
const H = 3600_000;
const quiz = (over: Partial<OpenAssessment> = {}): OpenAssessment => ({
  id: "quiz1",
  title: "Quiz 1",
  status: "published",
  window: { availableFrom: NOW - H, dueAt: NOW + H },
  permissions: { llmEnabled: "deny" },
  ...over,
});
const me = { uid: "u1", section: "P1" };

describe("study mode ids", () => {
  it("files study chats under a pseudo-assignment", () => {
    expect(isStudy(STUDY_ASG_ID)).toBe(true);
    expect(isStudy("lab1")).toBe(false);
  });
  it("never closes and has no per-material turn limit", () => {
    const a = studyAssignment();
    expect(a).toMatchObject({ status: "published", permissions: { llmMaxTurns: null }, audience: undefined });
    expect(a.window.dueAt).toBeGreaterThan(Date.UTC(2099, 0, 1));
  });
});

describe("studyPausedBy", () => {
  it("pauses study AI while a closed-book assessment is open for the student", () => {
    expect(studyPausedBy([quiz()], {}, me, NOW)).toBe("Quiz 1");
    // Inclusive at both ends, and through the late period.
    expect(studyPausedBy([quiz()], {}, me, NOW - H)).toBe("Quiz 1");
    expect(studyPausedBy([quiz({ window: { availableFrom: NOW - 2 * H, dueAt: NOW - H, hardCloseAt: NOW + H } })], {}, me, NOW)).toBe("Quiz 1");
  });
  it("does not pause for open-book work, unpublished, closed or not-yet-open assessments, or other sections", () => {
    expect(studyPausedBy([quiz({ permissions: {} })], {}, me, NOW)).toBeNull();
    expect(studyPausedBy([quiz({ status: "draft" })], {}, me, NOW)).toBeNull();
    expect(studyPausedBy([quiz()], {}, me, NOW + 2 * H)).toBeNull();
    expect(studyPausedBy([quiz()], {}, me, NOW - 2 * H)).toBeNull();
    expect(studyPausedBy([quiz({ audience: { sections: ["P2"] } })], {}, me, NOW)).toBeNull();
  });
  it("follows the course default and the student's extension", () => {
    expect(studyPausedBy([quiz({ permissions: undefined })], { llmEnabled: "deny" }, me, NOW)).toBe("Quiz 1");
    const ext = { quiz1: { dueAt: NOW + 3 * H, grantedBy: "prof" } };
    expect(studyPausedBy([quiz()], {}, { ...me, extensions: ext }, NOW + 2 * H)).toBe("Quiz 1");
  });
});

describe("studyExcerpt", () => {
  const pages = ["Intro", "Pipelining: IF ID EX MEM WB", "Hazards", "Forwarding", ""];
  it("gives the open page and its neighbours, marked and in order", () => {
    const r = studyExcerpt(pages, 2);
    expect(r.pages).toEqual([1, 2, 3, 4]);
    expect(r.text).toBe("[Page 1]\nIntro\n\n[Page 2, open on screen]\nPipelining: IF ID EX MEM WB\n\n[Page 3]\nHazards\n\n[Page 4]\nForwarding");
  });
  it("clamps the page, skips blank pages and handles no text", () => {
    expect(studyExcerpt(pages, 99).pages).toEqual([4]);
    expect(studyExcerpt(pages, 0).pages).toEqual([1, 2, 3]);
    expect(studyExcerpt([], 1)).toEqual({ text: "", pages: [] });
    expect(studyExcerpt(["", "x"], 1).pages).toEqual([2]);
  });
  it("keeps to the budget, giving the open page most of it", () => {
    const long = ["a".repeat(5000), "b".repeat(5000), "c".repeat(5000)];
    const r = studyExcerpt(long, 2, 6000);
    expect(r.pages).toEqual([2, 3]);
    expect(r.text).toContain("b".repeat(3599) + "…");
    expect(r.text.length).toBeLessThan(6100);
    expect(studyExcerpt(long, 2, 300).pages).toEqual([2]);
  });
});

describe("arm templates and private turn paths", async () => {
  const { ARM_TEMPLATES } = await import("../src/armTemplates.js");
  const { paths } = await import("../src/paths.js");
  it("ship Socratic and hints-only instructions", () => {
    expect(Object.keys(ARM_TEMPLATES)).toEqual(["socratic", "hints"]);
  });
  it("puts staff-only turn fields under the private session", () => {
    expect(paths.chatTurnPrivate("s1", "t1")).toBe("chatSessionsPrivate/s1/turns/t1");
  });
});
