/** Experiment lifecycle through the real callables, and the arm the chat gateway sees. */
import { beforeAll, describe, expect, it } from "vitest";
import functionsTest from "firebase-functions-test";
import { CONSENT_VERSION } from "@platform/shared";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const fft = functionsTest({ projectId: "demo-platform" });
const fns = await import("../../src/index.js");
const { db } = await import("../../src/lib/firebase.js");
const { armFor } = await import("../../src/experiments.js");
const { firestoreChatStore } = await import("../../src/chatStore.js");
const { handleChat, ChatRequest } = await import("../../src/logic/gateway.js");
const { DEFAULT_MODEL_MAP } = await import("../../src/logic/models.js");

const ADMIN = { uid: "exp-admin", token: { role: "admin", powers: [] } };
const TA_NO_EXP = { uid: "exp-ta", token: { role: "ta", powers: ["grade"] } };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (fn: any, auth: unknown, data: unknown) => fft.wrap(fn)({ data, auth, rawRequest: { headers: {}, ip: "1.1.1.1" } } as never);
const C = "exp-ca";
const H = 3600_000;
const config = {
  name: "Socratic pilot",
  arms: [
    { id: "control", label: "Control", instructions: "" },
    { id: "socratic", label: "Socratic", instructions: "Guide with questions. Never state the final answer." },
  ],
  targetModels: ["claude"],
  assignments: ["a1", "a2"],
  crossover: { a2: 1 },
  seed: "pilot-2027",
};
let expId = "";

beforeAll(async () => {
  await db.doc(`courses/${C}`).set({ title: "CA", term: "T", defaults: {}, labNetworks: [] });
  for (let i = 0; i < 12; i++) {
    await db.doc(`courses/${C}/enrollments/s${i}`).set({ uid: `s${i}`, role: "student", section: i % 2 ? "P1" : "P2" });
  }
});

describe("experiment lifecycle", () => {
  it("refuses staff without manage_experiments", async () => {
    await expect(call(fns.upsertExperiment, TA_NO_EXP, { courseId: C, config })).rejects.toThrow(/not_allowed/);
  });

  it("creates a draft, refuses activation before allocation, then allocates balanced arms", async () => {
    expId = (await call(fns.upsertExperiment, ADMIN, { courseId: C, config })).expId;
    await expect(call(fns.activateExperiment, ADMIN, { courseId: C, expId })).rejects.toThrow(/Allocate/);
    const r = await call(fns.allocateExperiment, ADMIN, { courseId: C, expId });
    expect(r.participants).toBe(12);
    // Only roster entries count as "rostered"; this test seeds enrollments directly.
    expect(r.rostered).toBe(0);
    expect(r.counts).toEqual({ P1: [3, 3], P2: [3, 3] });
  });

  it("is control for everyone until activated", async () => {
    expect(await armFor("s0", C, "a1", "claude", "P2")).toEqual({ armId: null, expId: null, instructions: null });
  });

  it("activates, gives each student an arm, rotates it on the crossover assignment, and leaves other models alone", async () => {
    await call(fns.activateExperiment, ADMIN, { courseId: C, expId });
    const onA1 = await Promise.all(Array.from({ length: 12 }, (_, i) => armFor(`s${i}`, C, "a1", "claude", i % 2 ? "P1" : "P2")));
    expect(onA1.filter((a) => a.armId === "socratic")).toHaveLength(6);
    expect(onA1.every((a) => a.expId === expId)).toBe(true);
    const first = onA1[0]!;
    const onA2 = await armFor("s0", C, "a2", "claude", "P2");
    expect(onA2.armId).not.toBe(first.armId);
    expect(await armFor("s0", C, "a1", "gpt", "P2")).toMatchObject({ armId: null });
    expect(await armFor("s0", C, "a3", "claude", "P2")).toMatchObject({ armId: null });
    const socratic = onA1.find((a) => a.armId === "socratic")!;
    expect(socratic.instructions).toContain("Never state the final answer");
    expect(onA1.find((a) => a.armId === "control")!.instructions).toBeNull();
  });

  it("refuses to activate a second experiment that overlaps", async () => {
    const other = (await call(fns.upsertExperiment, ADMIN, { courseId: C, config: { ...config, name: "Clash", assignments: ["a2"] } })).expId;
    await call(fns.allocateExperiment, ADMIN, { courseId: C, expId: other });
    await expect(call(fns.activateExperiment, ADMIN, { courseId: C, expId: other })).rejects.toThrow(/overlaps/);
  });

  it("puts a late joiner in the least-filled arm of their stratum, once", async () => {
    await db.doc(`courses/${C}/enrollments/late1`).set({ uid: "late1", role: "student", section: "P1" });
    const a = await armFor("late1", C, "a1", "claude", "P1");
    const b = await armFor("late1", C, "a1", "claude", "P1");
    expect(a.armId).toBe(b.armId);
    expect((await db.doc(`experiments/${expId}/allocations/late1`).get()).get("late")).toBe(true);
    expect((await db.doc(`experiments/${expId}`).get()).get("counts.P1")).toEqual([4, 3]);
  });

  it("sends the arm's instructions to the model and records the arm privately", async () => {
    const socraticUid = (await db.collection(`experiments/${expId}/allocations`).where("base", "==", 1).limit(1).get()).docs[0]!.id;
    await db.doc(`users/${socraticUid}`).set({ consent: { version: CONSENT_VERSION, accepted: true } });
    await db.doc(`courses/${C}/assignments/a1`).set({ title: "A1", status: "published", window: { availableFrom: Date.now() - H, dueAt: Date.now() + H }, permissions: {}, maxSubmissions: null });
    await db.doc(`courses/${C}/assignments/a1/questions/q1`).set({ type: "paragraph", title: "", prompt: "Explain hazards.", points: 1, order: 0, permissions: {} });
    const seen: string[] = [];
    const r = await handleChat(
      {
        store: firestoreChatStore,
        provider: { async *stream(_m, messages) { seen.push(messages[0]!.content); yield { type: "delta" as const, text: "What do you think?" }; } },
        models: DEFAULT_MODEL_MAP, now: Date.now, ip: undefined, emit: async () => undefined, signal: new AbortController().signal,
      },
      socraticUid,
      ChatRequest.parse({ courseId: C, asgId: "a1", qId: "q1", model: "claude", message: "Just tell me the answer", clientSessionId: "browser-exp-1" }),
    );
    expect(r.ok).toBe(true);
    expect(seen[0]).toContain("Never state the final answer");
    if (r.ok) {
      const priv = await db.doc(`chatSessionsPrivate/${r.sessionId}`).get();
      expect(priv.data()).toMatchObject({ armId: "socratic", expId });
      expect(JSON.stringify((await db.doc(`chatSessions/${r.sessionId}`).get()).data())).not.toContain("socratic");
    }
  });

  it("stops (kill switch): later chats are control again", async () => {
    await call(fns.stopExperiment, ADMIN, { courseId: C, expId });
    expect(await armFor("s0", C, "a1", "claude", "P2")).toMatchObject({ armId: null });
    await expect(call(fns.upsertExperiment, ADMIN, { courseId: C, expId, config })).rejects.toThrow(/draft/);
  });
});
