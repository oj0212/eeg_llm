/**
 * Publishing and serving course materials.
 * - A trigger notifies every enrolled student when a material or assignment
 *   becomes published (by hand or by the scheduler).
 * - getMaterialUrl checks access and returns a 10-minute signed URL.
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { SYSTEM_DEFAULTS, inAudience, isStaffRole, mergePermissions, paths } from "@platform/shared";
import type { Material, PermissionOverrides } from "@platform/shared";
import { z } from "zod";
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
  if (!after || !becamePublished(before, after)) return;
  const { courseId, materialId } = event.params;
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

const MaterialUrlRequest = z.object({ courseId: z.string().min(1), materialId: z.string().min(1) });

export const getMaterialUrl = onCall(async (request) => {
  const caller = requireCaller(request);
  const { courseId, materialId } = parseInput(MaterialUrlRequest, request.data);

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
  const downloadable = staff || mergePermissions(SYSTEM_DEFAULTS, defaults).materialsDownload === "allow";
  const fileName = material.storagePath.split("/").pop() ?? "material.pdf";
  const [url] = await storage
    .bucket()
    .file(material.storagePath)
    .getSignedUrl({
      action: "read",
      expires: now() + 10 * 60 * 1000,
      responseDisposition: downloadable ? `attachment; filename="${fileName}"` : "inline",
    });
  return { url, downloadable, title: material.title };
});
