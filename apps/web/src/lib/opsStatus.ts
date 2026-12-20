export interface OpsStatus {
  integrity: { lastRunAt: number; lastOk: boolean; lastIssueCount: number } | null;
  backup: { lastStartedAt: number; outputUriPrefix: string } | null;
  backupsEnabled: boolean;
}

const STALE_MS = 26 * 60 * 60 * 1000;

/** Plain-language problems with the nightly jobs; empty when all is well. */
export function opsWarnings(s: OpsStatus, now: number): string[] {
  const out: string[] = [];
  if (!s.integrity) out.push("The nightly integrity check has not run yet.");
  else if (now - s.integrity.lastRunAt > STALE_MS) out.push("The nightly integrity check has not run in over a day.");
  else if (!s.integrity.lastOk) out.push(`Last night's integrity check found ${s.integrity.lastIssueCount} issue${s.integrity.lastIssueCount === 1 ? "" : "s"}. See ops/integrity/runs in Firestore and the runbook.`);
  if (!s.backupsEnabled) out.push("Nightly backups are off: set the BACKUP_BUCKET parameter to a bucket name.");
  else if (!s.backup || now - s.backup.lastStartedAt > STALE_MS) out.push("No Firestore backup has started in over a day.");
  return out;
}
