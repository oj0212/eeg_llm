import { describe, expect, it } from "vitest";
import { opsWarnings } from "./opsStatus";

const NOW = 100 * 3600_000;
const healthy = { integrity: { lastRunAt: NOW - 3600_000, lastOk: true, lastIssueCount: 0 }, backup: { lastStartedAt: NOW - 3600_000, outputUriPrefix: "gs://b/x" }, backupsEnabled: true };

describe("opsWarnings", () => {
  it("is empty when healthy", () => expect(opsWarnings(healthy, NOW)).toEqual([]));
  it("does not expect export runs when Firestore's managed backups are used", () => {
    expect(opsWarnings({ ...healthy, backup: null, backupMode: "managed" }, NOW)).toEqual([]);
  });
  it("flags missing, stale and failing runs", () => {
    expect(opsWarnings({ integrity: null, backup: null, backupsEnabled: false }, NOW)).toEqual([
      "The nightly integrity check has not run yet.",
      "Backups are off: turn on Firestore's daily backups and set BACKUP_BUCKET to \"managed\" (see the runbook).",
    ]);
    expect(opsWarnings({ ...healthy, integrity: { lastRunAt: 0, lastOk: true, lastIssueCount: 0 }, backup: null }, NOW)).toEqual([
      "The nightly integrity check has not run in over a day.",
      "No Firestore backup has started in over a day.",
    ]);
    expect(opsWarnings({ ...healthy, integrity: { lastRunAt: NOW, lastOk: false, lastIssueCount: 1 } }, NOW)[0]).toMatch(/found 1 issue\./);
  });
});
