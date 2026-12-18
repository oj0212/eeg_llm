/** Assignment builder (staff), student assignment view, and lab access codes. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { z } from "zod";
import {
  Assignment,
  Question,
  hasPower,
  isStaffRole,
  mergePermissions,
  paths,
  resolveAccess,
  SYSTEM_DEFAULTS,
  type Extension,
  type PermissionOverrides,
} from "@platform/shared";
import { audit, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller, type Caller } from "./lib/callable.js";
import { clientIp } from "./lib/request.js";
import { DeleteQuestionRequest, UpsertAssignmentRequest, UpsertQuestionRequest, studentQuestionView } from "./logic/assignment.js";
import {
  codeModeFor,
  newLabCode,
  newRotatingSecret,
  nextFailures,
  rotatingCodeAt,
  secondsUntilRotation,
  unlockAttemptAllowed,
  verifyAccessCode,
  type CodeSecrets,
} from "./logic/accessCode.js";

function requireEditor(caller: Caller) {
  if (!hasPower(caller.identity, "edit_assignments")) throw new HttpsError("permission-denied", "not_allowed");
}

async function requireAssignment(courseId: string, asgId: string) {
  const snap = await db.doc(paths.assignment(courseId, asgId)).get();
  if (!snap.exists) throw new HttpsError("not-found", "Assignment not found.");
  return snap;
}

export const upsertAssignment = onCall(async (request) => {
  const caller = requireCaller(request);
  requireEditor(caller);
  const input = parseInput(UpsertAssignmentRequest, request.data);
  if (!(await db.doc(paths.course(input.courseId)).get()).exists) throw new HttpsError("not-found", "Course not found.");

  const t = now();
  const creating = input.asgId === undefined;
  const ref = creating ? db.collection(`courses/${input.courseId}/assignments`).doc() : db.doc(paths.assignment(input.courseId, input.asgId!));
  if (!creating) await requireAssignment(input.courseId, ref.id);

  const batch = db.batch();
  batch.set(ref, { ...input.assignment, updatedAt: t, updatedBy: caller.uid, ...(creating ? { createdAt: t } : {}) }, creating ? {} : { merge: false });
  if (creating) {
    batch.set(db.doc(paths.accessSecret(input.courseId, ref.id)), { labCode: newLabCode(), rotatingSecret: newRotatingSecret(), createdAt: t });
  }
  await batch.commit();
  await audit(caller.uid, creating ? "create_assignment" : "update_assignment", ref.path, { status: input.assignment.status });
  return { asgId: ref.id };
});

export const upsertQuestion = onCall(async (request) => {
  const caller = requireCaller(request);
  requireEditor(caller);
  const input = parseInput(UpsertQuestionRequest, request.data);
  await requireAssignment(input.courseId, input.asgId);

  const col = db.collection(paths.questions(input.courseId, input.asgId));
  const ref = input.qId ? col.doc(input.qId) : col.doc();
  const batch = db.batch();
  batch.set(ref, { ...input.question, updatedAt: now(), updatedBy: caller.uid });
  const secretRef = db.doc(paths.questionSecret(input.courseId, input.asgId, ref.id));
  if (input.question.type === "mcq") batch.set(secretRef, { correctOption: input.correctOption }, { merge: true });
  else batch.delete(secretRef);
  await batch.commit();
  await audit(caller.uid, "upsert_question", ref.path);
  return { qId: ref.id };
});

export const deleteQuestion = onCall(async (request) => {
  const caller = requireCaller(request);
  requireEditor(caller);
  const input = parseInput(DeleteQuestionRequest, request.data);
  const batch = db.batch();
  batch.delete(db.doc(paths.question(input.courseId, input.asgId, input.qId)));
  batch.delete(db.doc(paths.questionSecret(input.courseId, input.asgId, input.qId)));
  await batch.commit();
  await audit(caller.uid, "delete_question", paths.question(input.courseId, input.asgId, input.qId));
  return { ok: true };
});

/** Staff: the questions plus the MCQ answer key, for the builder. */
export const getAssignmentForEditing = onCall(async (request) => {
  const caller = requireCaller(request);
  requireEditor(caller);
  const { courseId, asgId } = parseInput(z.object({ courseId: z.string().min(1), asgId: z.string().min(1) }), request.data);
  const asg = await requireAssignment(courseId, asgId);
  const [questions, secrets] = await Promise.all([
    db.collection(paths.questions(courseId, asgId)).orderBy("order").get(),
    db.collection(`courses/${courseId}/assignments/${asgId}/questionSecrets`).get(),
  ]);
  const keys = new Map(secrets.docs.map((d) => [d.id, d.get("correctOption") as number | undefined]));
  return {
    assignment: asg.data(),
    questions: questions.docs.map((d) => ({ id: d.id, ...d.data(), correctOption: keys.get(d.id) ?? null })),
  };
});

const ViewRequest = z.object({ courseId: z.string().min(1), asgId: z.string().min(1), clientSessionId: z.string().min(8).max(80) });

/** Student view: every question resolved through the permission engine. */
export const getAssignmentView = onCall(async (request) => {
  const caller = requireCaller(request);
  const { courseId, asgId, clientSessionId } = parseInput(ViewRequest, request.data);
  const staff = isStaffRole(caller.identity.role);
  const [course, asgSnap, enrollment, unlock, questionsSnap, submission] = await Promise.all([
    db.doc(paths.course(courseId)).get(),
    db.doc(paths.assignment(courseId, asgId)).get(),
    db.doc(paths.enrollment(courseId, caller.uid)).get(),
    db.doc(paths.unlock(courseId, asgId, caller.uid)).get(),
    db.collection(paths.questions(courseId, asgId)).orderBy("order").get(),
    db.doc(paths.submission(courseId, asgId, caller.uid)).get(),
  ]);
  if (!course.exists || !asgSnap.exists) throw new HttpsError("not-found", "Assignment not found.");
  if (!staff && !enrollment.exists) throw new HttpsError("permission-denied", "You are not enrolled in this course.");
  const asg = Assignment.parse(asgSnap.data());
  if (!staff && asg.status !== "published") throw new HttpsError("not-found", "Assignment not found.");

  const extension = ((enrollment.get("extensions") as Record<string, Extension> | undefined) ?? {})[asgId];
  const base = {
    courseDefaults: (course.get("defaults") as PermissionOverrides | undefined) ?? {},
    labNetworks: (course.get("labNetworks") as string[] | undefined) ?? [],
    assignment: asg,
    student: { uid: caller.uid, section: (enrollment.get("section") as string | null) ?? undefined, extension },
    // Staff previewing their own view are never asked for a code.
    access: { ip: clientIp(request), codeUnlocked: staff || unlock.get("sessionId") === clientSessionId },
    now: now(),
  };
  const assignmentDecision = resolveAccess(base);
  const questions = questionsSnap.docs.map((d) => {
    const q = Question.parse(d.data());
    return studentQuestionView(d.id, q, resolveAccess({ ...base, questionOverrides: q.permissions }));
  });
  const accessMode = mergePermissions(SYSTEM_DEFAULTS, base.courseDefaults, asg.permissions).accessMode;
  return {
    assignment: {
      id: asgId,
      title: asg.title,
      window: assignmentDecision.window,
      phase: assignmentDecision.phase,
      latePenaltyPctNow: assignmentDecision.latePenaltyPctNow,
      latePolicy: asg.latePolicy ?? null,
      maxSubmissions: asg.maxSubmissions,
      accessMode,
      needsCode: assignmentDecision.denyReasons.includes("access_code_required"),
      canAttempt: assignmentDecision.canAttempt,
      denyReasons: assignmentDecision.denyReasons,
    },
    questions,
    submissions: (submission.get("count") as number | undefined) ?? 0,
    lastSubmittedAt: (submission.get("latest.submittedAt") as number | undefined) ?? null,
    serverTime: base.now,
  };
});

/** Staff: the current code to show in the lab. */
export const getAccessCode = onCall(async (request) => {
  const caller = requireCaller(request);
  requireEditor(caller);
  const input = parseInput(
    z.object({ courseId: z.string().min(1), asgId: z.string().min(1), regenerateLabCode: z.boolean().default(false) }),
    request.data,
  );
  await requireAssignment(input.courseId, input.asgId);
  const ref = db.doc(paths.accessSecret(input.courseId, input.asgId));
  let secrets = ((await ref.get()).data() ?? {}) as CodeSecrets;
  if (input.regenerateLabCode || !secrets.labCode || !secrets.rotatingSecret) {
    secrets = {
      labCode: input.regenerateLabCode || !secrets.labCode ? newLabCode() : secrets.labCode,
      rotatingSecret: secrets.rotatingSecret ?? newRotatingSecret(),
    };
    await ref.set(secrets, { merge: true });
    if (input.regenerateLabCode) await audit(caller.uid, "regenerate_lab_code", ref.path);
  }
  const t = now();
  return {
    labCode: secrets.labCode,
    rotatingCode: rotatingCodeAt(secrets.rotatingSecret!, input.asgId, t),
    secondsLeft: secondsUntilRotation(t),
  };
});

const UnlockRequest = z.object({
  courseId: z.string().min(1),
  asgId: z.string().min(1),
  code: z.string().trim().min(1).max(20),
  clientSessionId: z.string().min(8).max(80),
});

/** Student: enter the lab code. Unlocks this browser session only; brute force is rate limited. */
export const unlockAssignment = onCall(async (request) => {
  const caller = requireCaller(request);
  const input = parseInput(UnlockRequest, request.data);
  const [course, asgSnap, enrollment] = await Promise.all([
    db.doc(paths.course(input.courseId)).get(),
    db.doc(paths.assignment(input.courseId, input.asgId)).get(),
    db.doc(paths.enrollment(input.courseId, caller.uid)).get(),
  ]);
  if (!course.exists || !asgSnap.exists || !enrollment.exists) throw new HttpsError("not-found", "Assignment not found.");
  const asg = Assignment.parse(asgSnap.data());
  const mode = mergePermissions(SYSTEM_DEFAULTS, (course.get("defaults") as PermissionOverrides | undefined) ?? {}, asg.permissions).accessMode;
  if (codeModeFor(mode) === null) return { ok: true, message: "No code is needed for this assignment." };

  const unlockRef = db.doc(paths.unlock(input.courseId, input.asgId, caller.uid));
  const t = now();
  return db.runTransaction(async (tx) => {
    const [unlock, secret] = await Promise.all([tx.get(unlockRef), tx.get(db.doc(paths.accessSecret(input.courseId, input.asgId)))]);
    const failures = (unlock.get("failures") as number | undefined) ?? 0;
    const lastFailureAt = (unlock.get("lastFailureAt") as number | undefined) ?? null;
    if (!unlockAttemptAllowed(failures, lastFailureAt, t)) {
      return { ok: false, message: "Too many wrong codes. Wait 5 minutes and try again." };
    }
    const success = verifyAccessCode(mode, input.code, (secret.data() ?? {}) as CodeSecrets, input.asgId, t);
    const update: Record<string, unknown> = {
      uid: caller.uid,
      failures: nextFailures(failures, lastFailureAt, t, success),
      lastAttemptAt: t,
      lastAttemptIp: clientIp(request) ?? null,
    };
    if (success) Object.assign(update, { sessionId: input.clientSessionId, unlockedAt: t });
    else update.lastFailureAt = t;
    tx.set(unlockRef, update, { merge: true });
    return success ? { ok: true, message: "Unlocked." } : { ok: false, message: "That code is not correct." };
  });
});
