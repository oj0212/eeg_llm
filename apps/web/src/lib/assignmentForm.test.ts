import { describe, expect, it } from "vitest";
import { assignmentFromForm, emptyForm, formFromAssignment, type AssignmentForm } from "./assignmentForm";
import { toLocalInput } from "./materials";

const T = new Date(2027, 0, 10, 9, 0).getTime();
const H = 3600_000;
const base = (over: Partial<AssignmentForm> = {}): AssignmentForm => ({ ...emptyForm(T), title: "Lab 1", ...over });

describe("assignmentFromForm", () => {
  it("builds a valid draft with no late policy and unlimited submissions", () => {
    const r = assignmentFromForm(base());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.assignment).toMatchObject({ title: "Lab 1", status: "draft", maxSubmissions: null, permissions: {} });
      expect(r.assignment.latePolicy).toBeUndefined();
      expect(r.assignment.audience).toBeUndefined();
      expect(r.assignment.window.availableFrom).toBe(T);
    }
  });
  it("includes late policy, hard close, audience and submission limit", () => {
    const r = assignmentFromForm(base({ hardCloseAt: toLocalInput(T + 9 * 24 * H), penaltyPctPerDay: "10", maxPenaltyPct: "30", maxSubmissions: "2", sections: "P1, P2" }));
    expect(r.ok && r.assignment).toMatchObject({ latePolicy: { penaltyPctPerDay: 10, maxPenaltyPct: 30 }, maxSubmissions: 2, audience: { sections: ["P1", "P2"] } });
  });
  it("requires a publish time when scheduled", () => {
    expect(assignmentFromForm(base({ status: "scheduled" }))).toEqual({ ok: false, error: "Set when the assignment should be published." });
    const r = assignmentFromForm(base({ status: "scheduled", publishAt: toLocalInput(T) }));
    expect(r.ok && r.assignment.publishAt).toBe(T);
  });
  it.each([
    [{ title: " " }, "Give the assignment a title."],
    [{ availableFrom: "" }, "Set when the assignment opens."],
    [{ dueAt: "bad" }, "Set the due time."],
    [{ hardCloseAt: "bad" }, "The hard close time is not valid."],
    [{ dueAt: toLocalInput(T - H) }, "The due time must be after the opening time."],
    [{ hardCloseAt: toLocalInput(T + H) }, "The hard close must be on or after the due time."],
    [{ penaltyPctPerDay: "150" }, "Late penalties must be between 0 and 100%."],
    [{ penaltyPctPerDay: "10", maxPenaltyPct: "-5" }, "Late penalties must be between 0 and 100%."],
    [{ maxSubmissions: "0" }, "Maximum submissions must be a whole number of at least 1, or blank."],
    [{ maxSubmissions: "1.5" }, "Maximum submissions must be a whole number of at least 1, or blank."],
  ])("rejects %j", (over, error) => {
    expect(assignmentFromForm(base(over))).toEqual({ ok: false, error });
  });
  it("defaults the maximum penalty to 100 when left blank", () => {
    const r = assignmentFromForm(base({ penaltyPctPerDay: "5", maxPenaltyPct: "" }));
    expect(r.ok && r.assignment.latePolicy?.maxPenaltyPct).toBe(100);
  });
  it("reports other schema errors with their path", () => {
    const r = assignmentFromForm(base({ permissions: { llmMaxTurns: -1 } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("permissions.llmMaxTurns");
  });
});

describe("emptyForm", () => {
  it("opens at the next whole local hour", () => {
    expect(emptyForm(new Date(2027, 0, 10, 9, 0).getTime()).availableFrom).toBe("2027-01-10T09:00");
    expect(emptyForm(new Date(2027, 0, 10, 9, 1).getTime()).availableFrom).toBe("2027-01-10T10:00");
    expect(emptyForm(new Date(2027, 0, 10, 23, 30).getTime()).availableFrom).toBe("2027-01-11T00:00");
  });
});

describe("formFromAssignment round trip", () => {
  it("reproduces the same assignment", () => {
    const first = assignmentFromForm(base({ status: "scheduled", publishAt: toLocalInput(T), hardCloseAt: toLocalInput(T + 8 * 24 * H), penaltyPctPerDay: "10", maxSubmissions: "3", sections: "P1", permissions: { llmEnabled: "deny" } }));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = assignmentFromForm(formFromAssignment(first.assignment));
    expect(again).toEqual(first);
  });
  it("handles an assignment with no optional parts", () => {
    const r = assignmentFromForm(base());
    if (!r.ok) throw new Error("expected ok");
    const f = formFromAssignment(r.assignment);
    expect(f).toMatchObject({ publishAt: "", hardCloseAt: "", penaltyPctPerDay: "", maxPenaltyPct: "100", maxSubmissions: "", sections: "" });
  });
});
