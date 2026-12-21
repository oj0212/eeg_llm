/** Chat lock and nightly integrity job against the Firestore emulator (CI only). */
import { describe, expect, it } from "vitest";

process.env.GCLOUD_PROJECT ??= "demo-platform";
const { db } = await import("../../src/lib/firebase.js");
const { firestoreChatStore } = await import("../../src/chatStore.js");
const { runIntegrity } = await import("../../src/ops.js");
const { CHAT_LOCK_TTL_MS } = await import("../../src/logic/gateway.js");

const NOW = Date.now();

describe("chat lock", () => {
  it("lets exactly one of many parallel requests through", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => firestoreChatStore.acquireLock("ops-u1", NOW)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await firestoreChatStore.acquireLock("ops-u1", NOW + 1000)).toBe(false);
    await firestoreChatStore.releaseLock("ops-u1");
    expect(await firestoreChatStore.acquireLock("ops-u1", NOW + 2000)).toBe(true);
    await firestoreChatStore.releaseLock("ops-u1");
  });

  it("takes over a lock left behind by a crashed instance", async () => {
    await db.doc("chatLocks/ops-u2").set({ uid: "ops-u2", lockedAt: NOW - CHAT_LOCK_TTL_MS - 1 });
    expect(await firestoreChatStore.acquireLock("ops-u2", NOW)).toBe(true);
    await firestoreChatStore.releaseLock("ops-u2");
  });
});

describe("runIntegrity", () => {
  it("finds missing records, clears stale locks and stores the run", async () => {
    await db.doc("chatSessions/ops-s-ok").set({ uid: "x", startedAt: NOW - 1000 });
    await db.doc("chatSessionsPrivate/ops-s-ok").set({ uid: "x", armId: null });
    await db.doc("chatSessions/ops-s-bad").set({ uid: "x", startedAt: NOW - 1000 });
    await db.doc("submissions/ops-c__a1_u9").set({ uid: "u9", courseId: "ops-c", asgId: "a1", count: 2, latest: { version: 2 }, updatedAt: NOW - 1000 });
    await db.doc("submissions/ops-c__a1_u9/versions/0001").set({ version: 1 });
    await db.doc("chatLocks/ops-stale").set({ uid: "ops-stale", lockedAt: NOW - CHAT_LOCK_TTL_MS * 2 });

    const r = await runIntegrity(NOW);
    const mine = r.issues.filter((i) => i.target.startsWith("ops-"));
    expect(mine).toEqual([
      { kind: "session_missing_private", target: "ops-s-bad" },
      { kind: "submission_version_missing", target: "ops-c__a1_u9#v2" },
      { kind: "grades_missing", target: "ops-c__a1_u9" },
    ]);
    expect(r.staleLocks).toContain("ops-stale");
    expect((await db.doc("chatLocks/ops-stale").get()).exists).toBe(false);
    expect((await db.doc("ops/integrity").get()).get("lastRunAt")).toBe(NOW);
    const day = new Date(NOW).toISOString().slice(0, 10);
    expect((await db.doc(`ops/integrity/runs/${day}`).get()).get("ok")).toBe(r.ok);
  });
});

describe("getOpsStatus", () => {
  it("is for admins only and reports the last integrity run", async () => {
    const fft = (await import("firebase-functions-test")).default({ projectId: "demo-platform" });
    const { getOpsStatus } = await import("../../src/ops.js");
    const wrapped = fft.wrap(getOpsStatus);
    await expect(wrapped({ data: {}, auth: { uid: "stu", token: { role: "student" } } } as never)).rejects.toThrow(/Admins only/);
    await db.doc("ops/integrity").set({ lastRunAt: NOW, lastOk: false, lastIssueCount: 3 });
    const r = await wrapped({ data: {}, auth: { uid: "adm", token: { role: "admin" } } } as never);
    expect(r).toMatchObject({ integrity: { lastOk: false, lastIssueCount: 3 }, backupsEnabled: false });
    fft.cleanup();
  });
});
