import { lockIsFree } from "./gateway.js";

/** What the nightly integrity job looked at, already loaded from Firestore. */
export interface IntegrityInput {
  now: number;
  sessions: { id: string; hasPrivate: boolean }[];
  submissions: { id: string; latestVersion: number; versionExists: boolean; gradesExists: boolean }[];
  locks: { uid: string; lockedAt: number }[];
  experiments: { id: string; status: string; allocated: boolean }[];
}

export type IntegrityIssueKind =
  | "session_missing_private"
  | "submission_version_missing"
  | "grades_missing"
  | "experiment_active_without_allocation";

export interface IntegrityIssue {
  kind: IntegrityIssueKind;
  target: string;
}

export interface IntegrityReport {
  checked: { sessions: number; submissions: number; locks: number; experiments: number };
  issues: IntegrityIssue[];
  /** Abandoned chat locks, safe to delete. */
  staleLocks: string[];
  ok: boolean;
}

export function checkIntegrity(input: IntegrityInput): IntegrityReport {
  const issues: IntegrityIssue[] = [];
  for (const s of input.sessions) if (!s.hasPrivate) issues.push({ kind: "session_missing_private", target: s.id });
  for (const s of input.submissions) {
    if (!s.versionExists) issues.push({ kind: "submission_version_missing", target: `${s.id}#v${s.latestVersion}` });
    if (!s.gradesExists) issues.push({ kind: "grades_missing", target: s.id });
  }
  for (const e of input.experiments) {
    if (e.status === "active" && !e.allocated) issues.push({ kind: "experiment_active_without_allocation", target: e.id });
  }
  const staleLocks = input.locks.filter((l) => lockIsFree(l.lockedAt, input.now)).map((l) => l.uid);
  return {
    checked: { sessions: input.sessions.length, submissions: input.submissions.length, locks: input.locks.length, experiments: input.experiments.length },
    issues,
    staleLocks,
    ok: issues.length === 0,
  };
}

/** Name for a dated Firestore export folder, e.g. backups/2027-01-15T0130Z. */
export function backupPrefix(bucket: string, now: number): string {
  const iso = new Date(now).toISOString();
  const stamp = `${iso.slice(0, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`;
  return `gs://${bucket.replace(/^gs:\/\//, "").replace(/\/+$/, "")}/firestore/${stamp}`;
}
