import { onSchedule } from "firebase-functions/v2/scheduler";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { z } from "zod";
import { parseInput, requireCaller } from "./lib/callable.js";
import { defineString } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { v1 } from "@google-cloud/firestore";
import { paths } from "@platform/shared";
import { db, now } from "./lib/firebase.js";
import { backupPrefix, checkIntegrity } from "./logic/integrity.js";

/** Bucket for nightly Firestore exports (e.g. my-project-backups). "none" turns backups off. */
const BACKUP_BUCKET = defineString("BACKUP_BUCKET", {
  default: "none",
  description: '"managed" if Firestore\'s built-in daily backups are on (recommended: cheapest), a bucket name for nightly exports, or "none".',
});
/** Managed backups are Firestore's own scheduled backups, billed by storage instead of one read per document per night. */
const backupMode = (): "managed" | "export" | "off" => {
  const v = BACKUP_BUCKET.value().trim().toLowerCase();
  return v === "managed" ? "managed" : v === "" || v === "none" ? "off" : "export";
};
const backupBucket = (): string | null => {
  const v = BACKUP_BUCKET.value().trim();
  return backupMode() === "export" ? v : null;
};

const DAY = 24 * 60 * 60 * 1000;

/** 01:30 IST every night: full Firestore export to Cloud Storage. Keep the bucket's lifecycle rule in step with the retention policy. */
export const nightlyBackup = onSchedule({ schedule: "30 1 * * *", timeZone: "Asia/Kolkata", timeoutSeconds: 540 }, async () => {
  const bucket = backupBucket();
  if (!bucket) {
    if (backupMode() === "off") logger.warn("nightlyBackup skipped: BACKUP_BUCKET is not set");
    return;
  }
  const projectId = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) throw new Error("No project id in the environment");
  const client = new v1.FirestoreAdminClient();
  const outputUriPrefix = backupPrefix(bucket, now());
  const [operation] = await client.exportDocuments({ name: client.databasePath(projectId, "(default)"), outputUriPrefix, collectionIds: [] });
  logger.info("nightlyBackup started", { operation: operation.name, outputUriPrefix });
  await db.doc("ops/backup").set({ lastStartedAt: now(), lastOperation: operation.name ?? null, outputUriPrefix });
});

async function existing(refs: FirebaseFirestore.DocumentReference[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < refs.length; i += 300) {
    const group = refs.slice(i, i + 300);
    if (group.length === 0) continue;
    for (const d of await db.getAll(...group)) if (d.exists) found.add(d.ref.path);
  }
  return found;
}

/** Runs the checks over the last day's data. Exported for the emulator test. */
export async function runIntegrity(t: number) {
  const since = t - DAY - 2 * 60 * 60 * 1000;
  const [sessions, submissions, locks, experiments] = await Promise.all([
    db.collection("chatSessions").where("startedAt", ">=", since).get(),
    db.collection("submissions").where("updatedAt", ">=", since).get(),
    db.collection("chatLocks").get(),
    db.collection("experiments").where("status", "==", "active").get(),
  ]);
  const privRefs = sessions.docs.map((d) => db.doc(paths.chatSessionPrivate(d.id)));
  const subs = submissions.docs.map((d) => {
    const courseId = d.get("courseId") as string;
    const asgId = d.get("asgId") as string;
    const uid = d.get("uid") as string;
    const latestVersion = (d.get("latest.version") as number | undefined) ?? 1;
    return {
      id: d.id,
      latestVersion,
      versionRef: db.doc(paths.submissionVersion(courseId, asgId, uid, latestVersion)),
      gradesRef: db.doc(paths.grades(courseId, asgId, uid)),
    };
  });
  const found = await existing([...privRefs, ...subs.map((s) => s.versionRef), ...subs.map((s) => s.gradesRef)]);
  const report = checkIntegrity({
    now: t,
    sessions: sessions.docs.map((d, i) => ({ id: d.id, hasPrivate: found.has(privRefs[i]!.path) })),
    submissions: subs.map((s) => ({ id: s.id, latestVersion: s.latestVersion, versionExists: found.has(s.versionRef.path), gradesExists: found.has(s.gradesRef.path) })),
    locks: locks.docs.map((d) => ({ uid: d.id, lockedAt: (d.get("lockedAt") as number | undefined) ?? 0 })),
    experiments: experiments.docs.map((d) => ({ id: d.id, status: d.get("status") as string, allocated: Boolean(d.get("allocatedAt")) })),
  });
  const batch = db.batch();
  for (const uid of report.staleLocks) batch.delete(db.doc(`chatLocks/${uid}`));
  batch.set(db.doc(`ops/integrity/runs/${new Date(t).toISOString().slice(0, 10)}`), { ...report, ranAt: t });
  batch.set(db.doc("ops/integrity"), { lastRunAt: t, lastOk: report.ok, lastIssueCount: report.issues.length });
  await batch.commit();
  return report;
}

/** 03:00 IST: data consistency checks. A log line at ERROR severity is what the alert policy watches. */
export const nightlyIntegrity = onSchedule({ schedule: "0 3 * * *", timeZone: "Asia/Kolkata", timeoutSeconds: 540 }, async () => {
  const report = await runIntegrity(now());
  if (report.ok) logger.info("integrity ok", report.checked);
  else logger.error("INTEGRITY_ISSUES", { count: report.issues.length, sample: report.issues.slice(0, 20) });
});

const ClientError = z.object({
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  componentStack: z.string().max(4000).optional(),
  url: z.string().max(300),
});

/** Browser crashes, logged at ERROR so the same alert policy sees them. No Firestore writes. */
export const reportClientError = onCall(async (request) => {
  const caller = requireCaller(request);
  const input = parseInput(ClientError, request.data);
  logger.error("CLIENT_ERROR", { uid: caller.uid, ...input, userAgent: request.rawRequest?.headers["user-agent"] ?? null });
  return { ok: true as const };
});

/** Health of the nightly jobs, for the admin home page (ops/ is not readable by clients). */
export const getOpsStatus = onCall(async (request) => {
  const caller = requireCaller(request);
  if (caller.identity.role !== "admin") throw new HttpsError("permission-denied", "Admins only.");
  const [integrity, backup] = await Promise.all([db.doc("ops/integrity").get(), db.doc("ops/backup").get()]);
  return {
    integrity: integrity.exists ? { lastRunAt: integrity.get("lastRunAt") as number, lastOk: integrity.get("lastOk") as boolean, lastIssueCount: integrity.get("lastIssueCount") as number } : null,
    backup: backup.exists ? { lastStartedAt: backup.get("lastStartedAt") as number, outputUriPrefix: backup.get("outputUriPrefix") as string } : null,
    backupsEnabled: backupMode() !== "off",
    backupMode: backupMode(),
  };
});
