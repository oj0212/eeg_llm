import { describe, expect, it } from "vitest";
import { opsWarnings } from "./opsStatus";

const NOW = 100 * 3600_000;
const healthy = { integrity: { lastRunAt: NOW - 3600_000, lastOk: true, lastIssueCount: 0 }, backup: { lastStartedAt: NOW - 3600_000, outputUriPrefix: "gs://b/x" }, backupsEnabled: true };

describe("opsWarnings", () => {
  it("is empty when healthy", () => expect(opsWarnings(healthy, NOW)).toEqual([]));
  it("flags missing, stale and failing runs", () => {
    expect(opsWarnings({ integrity: null, backup: null, backupsEnabled: false }, NOW)).toEqual([
      "The nightly integrity check has not run yet.",
      "Nightly backups are off: set the BACKUP_BUCKET parameter to a bucket name.",
    ]);
    expect(opsWarnings({ ...healthy, integrity: { lastRunAt: 0, lastOk: true, lastIssueCount: 0 }, backup: null }, NOW)).toEqual([
      "The nightly integrity check has not run in over a day.",
      "No Firestore backup has started in over a day.",
    ]);
    expect(opsWarnings({ ...healthy, integrity: { lastRunAt: NOW, lastOk: false, lastIssueCount: 1 } }, NOW)[0]).toMatch(/found 1 issue\./);
  });
});
