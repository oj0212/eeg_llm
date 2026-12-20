/** Run gating and editor-event logging against the Firestore emulator (CI only). */
import { beforeAll, describe, expect, it } from "vitest";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const { db } = await import("../../src/lib/firebase.js");
const { handleLogEditorEvents, handleStartRun } = await import("../../src/workspace.js");

const NOW = Date.now();
const H = 3600_000;
const ans = "Try this:\n```python\ndef add(a, b):\n    return a + b\nprint(add(2, 3))\n```";

beforeAll(async () => {
  await db.doc("courses/ws-ca").set({ title: "CA", term: "T", defaults: {}, labNetworks: [] });
  await db.doc("courses/ws-ca/enrollments/ws-u1").set({ uid: "ws-u1", role: "student" });
  await db.doc("courses/ws-ca/assignments/a1").set({
    title: "Lab", status: "published", window: { availableFrom: NOW - H, dueAt: NOW + H }, permissions: { editorMaxRuns: 2 }, maxSubmissions: null,
  });
  await db.doc("courses/ws-ca/assignments/a1/questions/q1").set({ type: "code", title: "", prompt: "Write add", points: 1, order: 0, permissions: {}, language: "python" });
  await db.doc("chatSessions/ws-s1").set({ uid: "ws-u1", courseId: "ws-ca", asgId: "a1", qId: "q1", startedAt: NOW - 1000 });
  await db.doc("chatSessions/ws-s1/turns/t1").set({ role: "assistant", text: ans, ts: NOW - 900 });
});

const ctx = { courseId: "ws-ca", asgId: "a1", qId: "q1" };

describe("startRun", () => {
  it("counts runs and stops at the limit", async () => {
    const req = { ...ctx, language: "python" as const, clientSessionId: "browser-1" };
    expect(await handleStartRun({ uid: "ws-u1" }, req, undefined)).toMatchObject({ allowed: true, runsLeft: 1 });
    expect(await handleStartRun({ uid: "ws-u1" }, req, undefined)).toMatchObject({ allowed: true, runsLeft: 0 });
    const third = await handleStartRun({ uid: "ws-u1" }, req, undefined);
    expect(third.allowed).toBe(false);
    expect(third.messages[0]).toMatch(/runs/);
    expect((await db.doc("usage/ws-ca__a1__q1__ws-u1").get()).get("runs")).toBe(2);
  });
  it("refuses a language the question does not allow", async () => {
    const r = await handleStartRun({ uid: "ws-u1" }, { ...ctx, language: "c", clientSessionId: "browser-1" }, undefined);
    expect(r.allowed).toBe(false);
  });
});

describe("logEditorEvents", () => {
  it("stores events in order with server time and flags pastes that match an AI answer", async () => {
    const r = await handleLogEditorEvents(
      { uid: "ws-u1" },
      {
        ...ctx,
        events: [
          { type: "snapshot", clientTs: 1, language: "python", code: "x = 1" },
          { type: "paste", clientTs: 2, text: "def add(a, b):\n    return a + b", source: "internal", blocked: false },
          { type: "paste", clientTs: 3, text: "my own thirty character snippet here", source: "external", blocked: false },
        ],
      },
      "203.0.113.4",
    );
    expect(r.stored).toBe(3);
    const events = (await db.collection("editorEvents/ws-ca__a1__q1__ws-u1/events").orderBy("seq").get()).docs.map((d) => d.data());
    expect(events.map((e) => e.type)).toEqual(["snapshot", "paste", "paste"]);
    expect(events[1]!.aiMatch).toMatchObject({ matched: true, overlap: 1, sessionId: "ws-s1", turnId: "t1" });
    expect(events[2]!.aiMatch).toMatchObject({ matched: false });
    expect(events[0]!.uid).toBe("ws-u1");
    expect(events[0]!.serverTs).toBeGreaterThan(0);
  });
  it("refuses students who are not enrolled", async () => {
    await expect(
      handleLogEditorEvents({ uid: "stranger" }, { ...ctx, events: [{ type: "focus", clientTs: 1, state: "lost" }] }, undefined),
    ).rejects.toThrow(/not found/i);
  });
});
