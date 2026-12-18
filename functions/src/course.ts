/** Admin-only course create/update. Course settings never come straight from the client. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { paths } from "@platform/shared";
import { audit, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { UpsertCourseRequest } from "./logic/course.js";

export const upsertCourse = onCall(async (request) => {
  const caller = requireCaller(request);
  if (caller.identity.role !== "admin") throw new HttpsError("permission-denied", "not_allowed");
  const { courseId, ...course } = parseInput(UpsertCourseRequest, request.data);
  await db.doc(paths.course(courseId)).set({ ...course, updatedAt: now() }, { merge: true });
  await audit(caller.uid, "upsert_course", paths.course(courseId), { title: course.title });
  return { courseId };
});
