import { describe, expect, it } from "vitest";
import { backupPrefix, checkIntegrity } from "../../src/logic/integrity.js";
import { CHAT_LOCK_TTL_MS } from "../../src/logic/gateway.js";

const clean = {
  now: 10 * CHAT_LOCK_TTL_MS,
  sessions: [{ id: "s1", hasPrivate: true }],
  submissions: [{ id: "c__a_u1", latestVersion: 2, versionExists: true, gradesExists: true }],
  locks: [],
  experiments: [{ id: "e1", status: "active", allocated: true }],
};

describe("checkIntegrity", () => {
  it("passes clean data", () => {
    expect(checkIntegrity(clean)).toEqual({
      checked: { sessions: 1, submissions: 1, locks: 0, experiments: 1 },
      issues: [],
      staleLocks: [],
      ok: true,
    });
  });

  it("reports every kind of problem", () => {
    const r = checkIntegrity({
      ...clean,
      sessions: [{ id: "s1", hasPrivate: false }],
      submissions: [{ id: "c__a_u1", latestVersion: 3, versionExists: false, gradesExists: false }],
      experiments: [
        { id: "e1", status: "active", allocated: false },
        { id: "e2", status: "draft", allocated: false },
      ],
    });
    expect(r.ok).toBe(false);
    expect(r.issues).toEqual([
      { kind: "session_missing_private", target: "s1" },
      { kind: "submission_version_missing", target: "c__a_u1#v3" },
      { kind: "grades_missing", target: "c__a_u1" },
      { kind: "experiment_active_without_allocation", target: "e1" },
    ]);
  });

  it("lists only abandoned locks, and they are not issues", () => {
    const r = checkIntegrity({ ...clean, locks: [{ uid: "old", lockedAt: 0 }, { uid: "live", lockedAt: clean.now - 1000 }] });
    expect(r.staleLocks).toEqual(["old"]);
    expect(r.ok).toBe(true);
  });
});

describe("backupPrefix", () => {
  it("builds a dated folder whatever the bucket spelling", () => {
    const t = Date.UTC(2027, 0, 15, 1, 30);
    expect(backupPrefix("my-bucket", t)).toBe("gs://my-bucket/firestore/2027-01-15T0130Z");
    expect(backupPrefix("gs://my-bucket/", t)).toBe("gs://my-bucket/firestore/2027-01-15T0130Z");
  });
});
