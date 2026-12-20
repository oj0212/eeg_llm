export interface OpsStatus {
  integrity: { lastRunAt: number; lastOk: boolean; lastIssueCount: number } | null;
  backup: { lastStartedAt: number; outputUriPrefix: string } | null;
  backupsEnabled: boolean;
  /** "managed": Firestore's own daily backups; "export": the nightly export function. */
  backupMode?: "managed" | "export" | "off";
}

const STALE_MS = 26 * 60 * 60 * 1000;

/** Plain-language problems with the nightly jobs; empty when all is well. */
export function opsWarnings(s: OpsStatus, now: number): string[] {
  const out: string[] = [];
  if (!s.integrity) out.push("The nightly integrity check has not run yet.");
  else if (now - s.integrity.lastRunAt > STALE_MS) out.push("The nightly integrity check has not run in over a day.");
  else if (!s.integrity.lastOk) out.push(`Last night's integrity check found ${s.integrity.lastIssueCount} issue${s.integrity.lastIssueCount === 1 ? "" : "s"}. See ops/integrity/runs in Firestore and the runbook.`);
  if (!s.backupsEnabled) out.push("Backups are off: turn on Firestore's daily backups and set BACKUP_BUCKET to \"managed\" (see the runbook).");
  else if (s.backupMode !== "managed" && (!s.backup || now - s.backup.lastStartedAt > STALE_MS)) out.push("No Firestore backup has started in over a day.");
  return out;
}
