/**
 * End-to-end through the real callable functions (wrapped with
 * firebase-functions-test) against the Firestore emulator:
 * course -> assignment -> questions -> student view -> submit -> grade -> release.
 */
import { beforeAll, describe, expect, it } from "vitest";
import functionsTest from "firebase-functions-test";
import { CONSENT_VERSION } from "@platform/shared";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const fft = functionsTest({ projectId: "demo-platform" });
const fns = await import("../../src/index.js");
const { db } = await import("../../src/lib/firebase.js");

const ADMIN = { uid: "flow-admin", token: { role: "admin", powers: [] } };
const TA_NO_NAMES = {
  uid: "flow-ta",
  token: { role: "ta", powers: ["grade", "release_grades", "edit_assignments", "grant_extensions", "export", "view_chats"] },
};
const STUDENT = { uid: "flow-stu", token: { role: "student", powers: [] } };
const raw = { headers: {}, ip: "203.0.113.7" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (fn: any, auth: { uid: string; token: Record<string, unknown> }, data: unknown) => fft.wrap(fn)({ data, auth, rawRequest: raw } as never);

const H = 3600_000;
let asgId = "";
let mcq = "";
let para = "";

beforeAll(async () => {
  await db.doc("users/flow-stu").set({ role: "student", consent: { version: CONSENT_VERSION, accepted: true } });
  await call(fns.upsertCourse, ADMIN, { courseId: "flow-ca", title: "Computer Architecture", term: "2027" });
  await db.doc("courses/flow-ca/enrollments/flow-stu").set({ uid: "flow-stu", role: "student", name: "Asha Rao", email: "a@x", section: "P1" });
});

describe("assignment lifecycle through the callable functions", () => {
  it("lets an editor build an assignment with a hidden MCQ key", async () => {
    const now = Date.now();
    const created = await call(fns.upsertAssignment, TA_NO_NAMES, {
      courseId: "flow-ca",
      assignment: { title: "Lab 1", status: "published", window: { availableFrom: now - H, dueAt: now + H }, permissions: {}, maxSubmissions: 2 },
    });
    asgId = created.asgId;
    mcq = (await call(fns.upsertQuestion, TA_NO_NAMES, {
      courseId: "flow-ca", asgId, question: { type: "mcq", prompt: "Which stage?", points: 2, order: 0, options: ["IF", "EX", "MEM"] }, correctOption: 2,
    })).qId;
    para = (await call(fns.upsertQuestion, TA_NO_NAMES, {
      courseId: "flow-ca", asgId, question: { type: "paragraph", prompt: "Explain.", points: 5, order: 1 },
    })).qId;
    expect((await db.doc(`courses/flow-ca/assignments/${asgId}/questionSecrets/${mcq}`).get()).get("correctOption")).toBe(2);
    expect((await db.doc(`courses/flow-ca/assignments/${asgId}/secrets/access`).get()).get("labCode")).toMatch(/^[A-Z2-9]{6}$/);
  });

  it("refuses a student who tries to edit", async () => {
    await expect(call(fns.upsertQuestion, STUDENT, { courseId: "flow-ca", asgId, question: { type: "paragraph", prompt: "x", points: 1, order: 9 } })).rejects.toThrow(/not_allowed/);
  });

  it("shows the student the questions without the answer key", async () => {
    const view = await call(fns.getAssignmentView, STUDENT, { courseId: "flow-ca", asgId, clientSessionId: "browser-flow-1" });
    expect(view.assignment.canAttempt).toBe(true);
    expect(view.questions.map((q: { id: string }) => q.id)).toEqual([mcq, para]);
    expect(JSON.stringify(view)).not.toContain("correctOption");
  });

  it("submits, auto-grades the MCQ into the hidden grades doc, not the submission", async () => {
    await db.doc(`drafts/flow-ca__${asgId}_flow-stu`).set({
      uid: "flow-stu", courseId: "flow-ca", asgId, updatedAt: 1,
      answers: { [mcq]: { choice: 2 }, [para]: { text: "Forwarding avoids stalls." }, stale: { text: "gone" } },
    });
    const r = await call(fns.submitAssignment, STUDENT, { courseId: "flow-ca", asgId, clientSessionId: "browser-flow-1" });
    expect(r).toMatchObject({ ok: true, version: 1, late: false });
    const sub = await db.doc(`submissions/flow-ca__${asgId}_flow-stu/versions/0001`).get();
    expect(Object.keys(sub.get("answers")).sort()).toEqual([mcq, para].sort());
    expect(JSON.stringify((await db.doc(`submissions/flow-ca__${asgId}_flow-stu`).get()).data())).not.toContain("score");
    const grades = await db.doc(`grades/flow-ca__${asgId}_flow-stu`).get();
    expect(grades.get("released")).toBe(false);
    expect(grades.get(`questions.${mcq}`)).toMatchObject({ score: 2, max: 2, auto: true, version: 1 });
  });

  it("gives graders the queue without names unless they hold view_identities", async () => {
    const noNames = await call(fns.getGradingData, TA_NO_NAMES, { courseId: "flow-ca", asgId });
    expect(noNames.rows).toHaveLength(1);
    expect(noNames.rows[0]).toMatchObject({ name: null, email: null, version: 1 });
    expect(noNames.answerKey[mcq]).toBe(2);
    const withNames = await call(fns.getGradingData, ADMIN, { courseId: "flow-ca", asgId });
    expect(withNames.rows[0].name).toBe("Asha Rao");
  });

  it("rejects out-of-range scores and records valid ones with totals", async () => {
    await expect(call(fns.gradeAnswer, TA_NO_NAMES, { courseId: "flow-ca", asgId, uid: "flow-stu", qId: para, score: 6 })).rejects.toThrow(/exceed 5/);
    await call(fns.gradeAnswer, TA_NO_NAMES, { courseId: "flow-ca", asgId, uid: "flow-stu", qId: para, score: 4, feedback: "Good, mention the hazard unit." });
    const data = await call(fns.getGradingData, TA_NO_NAMES, { courseId: "flow-ca", asgId });
    expect(data.rows[0].totals).toMatchObject({ raw: 6, max: 7, complete: true, final: 6 });
  });

  it("releases grades and notifies the student", async () => {
    const r = await call(fns.releaseGrades, TA_NO_NAMES, { courseId: "flow-ca", asgId, released: true });
    expect(r.count).toBe(1);
    expect((await db.doc(`grades/flow-ca__${asgId}_flow-stu`).get()).get("released")).toBe(true);
    const n = await db.doc(`notifications/flow-stu/items/grades-flow-ca-${asgId}`).get();
    expect(n.get("title")).toBe("Grades released");
  });

  it("grants and removes an extension, and refuses one earlier than the due time", async () => {
    const due = (await db.doc(`courses/flow-ca/assignments/${asgId}`).get()).get("window.dueAt") as number;
    await expect(call(fns.setExtension, TA_NO_NAMES, { courseId: "flow-ca", asgId, uid: "flow-stu", extension: { dueAt: due - 1 } })).rejects.toThrow(/later/);
    await call(fns.setExtension, TA_NO_NAMES, { courseId: "flow-ca", asgId, uid: "flow-stu", extension: { dueAt: due + 24 * H, reason: "medical" } });
    const e = (await db.doc("courses/flow-ca/enrollments/flow-stu").get()).get(`extensions.${asgId}`);
    expect(e).toMatchObject({ dueAt: due + 24 * H, reason: "medical", grantedBy: "flow-ta" });
    await call(fns.setExtension, TA_NO_NAMES, { courseId: "flow-ca", asgId, uid: "flow-stu", extension: null });
    expect((await db.doc("courses/flow-ca/enrollments/flow-stu").get()).get(`extensions.${asgId}`)).toBeUndefined();
  });

  it("enforces the submission limit", async () => {
    await call(fns.submitAssignment, STUDENT, { courseId: "flow-ca", asgId, clientSessionId: "browser-flow-1" });
    const third = await call(fns.submitAssignment, STUDENT, { courseId: "flow-ca", asgId, clientSessionId: "browser-flow-1" });
    expect(third).toMatchObject({ ok: false });
    expect((await db.doc(`drafts/flow-ca__${asgId}_flow-stu`).get()).get("locked")).toBe(true);
  });

  it("writes an audit trail", async () => {
    const actions = (await db.collection("auditLog").where("target", ">=", "").get()).docs.map((d) => d.get("action"));
    for (const a of ["create_assignment", "upsert_question", "grade", "release_grades", "grant_extension"]) expect(actions).toContain(a);
  });
});
