/**
 * Publishing and serving course materials.
 * - A trigger notifies every enrolled student when a material or assignment
 *   becomes published (by hand or by the scheduler).
 * - getMaterialUrl checks access and returns a 10-minute signed URL.
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  Assignment,
  DENY_MESSAGES,
  Question,
  SYSTEM_DEFAULTS,
  canDownloadMaterial,
  canViewMaterial,
  inAudience,
  isStaffRole,
  mergePermissions,
  paths,
  resolveAccess,
} from "@platform/shared";
import type { Extension, Material, PermissionOverrides } from "@platform/shared";
import { clientIp } from "./lib/request.js";
import { z } from "zod";
import { readUrl } from "./lib/urls.js";
import { materialText } from "./materialText.js";
import { db, now, storage } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import {
  assignmentNotifications,
  becamePublished,
  chunk,
  dueForPublishing,
  materialNotifications,
  type Enrollment,
  type NotificationDoc,
} from "./logic/notifications.js";

async function studentEnrollments(courseId: string): Promise<Enrollment[]> {
  const snap = await db.collection(`courses/${courseId}/enrollments`).where("role", "==", "student").get();
  return snap.docs.map((d) => ({ uid: d.id, section: (d.get("section") as string | null) ?? undefined }));
}

async function writeNotifications(items: NotificationDoc[]): Promise<void> {
  for (const group of chunk(items)) {
    const batch = db.batch();
    for (const n of group) batch.set(db.doc(paths.notification(n.uid, n.id)), n.data);
    await batch.commit();
  }
}

export const onMaterialWritten = onDocumentWritten("courses/{courseId}/materials/{materialId}", async (event) => {
  const before = event.data?.before.data() as (Material & { kind: string }) | undefined;
  const after = event.data?.after.data() as (Material & { kind: string }) | undefined;
  if (!after) return;
  const { courseId, materialId } = event.params;
  // Read the file's text ahead of the first study question, so that one is not slow.
  if (after.status === "published" && (after.storagePath !== before?.storagePath || becamePublished(before, after))) {
    await materialText(courseId, materialId, after.storagePath).catch(() => undefined);
  }
  if (!becamePublished(before, after)) return;
  const enrollments = await studentEnrollments(courseId);
  await writeNotifications(materialNotifications(courseId, materialId, after, enrollments, now()));
  await event.data!.after.ref.update({ publishedAt: now() });
});

export const onAssignmentWritten = onDocumentWritten("courses/{courseId}/assignments/{asgId}", async (event) => {
  const before = event.data?.before.data() as { status: never; title: string } | undefined;
  const after = event.data?.after.data() as
    | { status: "published"; title: string; window: { dueAt: number }; audience?: never }
    | undefined;
  if (!after || !becamePublished(before, after)) return;
  const { courseId, asgId } = event.params;
  const enrollments = await studentEnrollments(courseId);
  await writeNotifications(assignmentNotifications(courseId, asgId, after, enrollments, now()));
});

/** Flips scheduled materials and assignments to published when their time comes. */
export const publishScheduled = onSchedule({ schedule: "every 5 minutes", timeZone: "Asia/Kolkata" }, async () => {
  const t = now();
  for (const group of ["materials", "assignments"]) {
    const snap = await db
      .collectionGroup(group)
      .where("status", "==", "scheduled")
      .where("publishAt", "<=", t)
      .get();
    const due = new Set(
      dueForPublishing(
        snap.docs.map((d) => ({ id: d.ref.path, ...(d.data() as { status: "scheduled"; publishAt?: number }) })),
        t,
      ),
    );
    for (const docs of chunk(snap.docs.filter((d) => due.has(d.ref.path)))) {
      const batch = db.batch();
      for (const d of docs) batch.update(d.ref, { status: "published" });
      await batch.commit();
    }
  }
});

const MaterialUrlRequest = z.object({
  courseId: z.string().min(1),
  materialId: z.string().min(1),
  /** When opened from inside an assignment, that question's material permissions apply. */
  context: z.object({ asgId: z.string().min(1), qId: z.string().min(1), clientSessionId: z.string().min(8).max(80) }).optional(),
});

export const getMaterialUrl = onCall(async (request) => {
  const caller = requireCaller(request);
  const { courseId, materialId, context } = parseInput(MaterialUrlRequest, request.data);

  const [materialSnap, enrollmentSnap, courseSnap] = await Promise.all([
    db.doc(paths.material(courseId, materialId)).get(),
    db.doc(paths.enrollment(courseId, caller.uid)).get(),
    db.doc(paths.course(courseId)).get(),
  ]);
  if (!materialSnap.exists || !courseSnap.exists) throw new HttpsError("not-found", "Material not found.");
  const material = materialSnap.data() as Material;

  const staff = isStaffRole(caller.identity.role);
  if (!staff) {
    if (!enrollmentSnap.exists) throw new HttpsError("permission-denied", "You are not enrolled in this course.");
    const section = (enrollmentSnap.get("section") as string | null) ?? undefined;
    if (material.status !== "published" || !inAudience(material.audience, { uid: caller.uid, section })) {
      throw new HttpsError("not-found", "Material not found.");
    }
  }

  if (!staff) {
    // Research record of which materials a student opened (stated in the consent notice).
    await db.collection("materialViews").add({ uid: caller.uid, courseId, materialId, ts: now() });
  }

  const defaults = (courseSnap.get("defaults") as PermissionOverrides | undefined) ?? {};
  let downloadable = staff || mergePermissions(SYSTEM_DEFAULTS, defaults).materialsDownload === "allow";
  if (!staff && context) {
    const [asg, question, unlock] = await Promise.all([
      db.doc(paths.assignment(courseId, context.asgId)).get(),
      db.doc(paths.question(courseId, context.asgId, context.qId)).get(),
      db.doc(paths.unlock(courseId, context.asgId, caller.uid)).get(),
    ]);
    if (!asg.exists || !question.exists) throw new HttpsError("not-found", "Material not found.");
    const decision = resolveAccess({
      courseDefaults: defaults,
      labNetworks: (courseSnap.get("labNetworks") as string[] | undefined) ?? [],
      assignment: Assignment.parse(asg.data()),
      questionOverrides: Question.parse(question.data()).permissions,
      student: {
        uid: caller.uid,
        section: (enrollmentSnap.get("section") as string | null) ?? undefined,
        extension: ((enrollmentSnap.get("extensions") as Record<string, Extension> | undefined) ?? {})[context.asgId],
      },
      access: { ip: clientIp(request), codeUnlocked: unlock.get("sessionId") === context.clientSessionId },
      now: now(),
    });
    const view = canViewMaterial(decision, materialId);
    if (!view.allowed) throw new HttpsError("permission-denied", DENY_MESSAGES[view.reasons[0]!]);
    downloadable = canDownloadMaterial(decision, materialId).allowed;
  }
  const fileName = material.storagePath.split("/").pop() ?? "material.pdf";
  const url = await readUrl(storage.bucket().file(material.storagePath), {
    expiresAt: now() + 10 * 60 * 1000,
    disposition: downloadable ? `attachment; filename="${fileName}"` : "inline",
  });
  return { url, downloadable, title: material.title, fileType: fileName.toLowerCase().split(".").pop() ?? "" };
});
