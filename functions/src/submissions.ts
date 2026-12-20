/** Submitting, and auto-submitting drafts when an assignment hard-closes. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { z } from "zod";
import { Assignment, effectiveWindow, paths, resolveAccess, type Answer, type Extension, type PermissionOverrides } from "@platform/shared";
import { db, now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { clientIp } from "./lib/request.js";
import { planAutoSubmissions, planSubmission } from "./logic/submit.js";
import { autoGradeMcq, type QuestionScoreInfo } from "./logic/grading.js";

/** Question info and MCQ keys for grading. Reads go through the transaction when one is given. */
async function gradingInfo(courseId: string, asgId: string, tx?: FirebaseFirestore.Transaction) {
  const qRef = db.collection(paths.questions(courseId, asgId));
  const kRef = db.collection(`courses/${courseId}/assignments/${asgId}/questionSecrets`);
  const [qs, ks] = tx ? await Promise.all([tx.get(qRef), tx.get(kRef)]) : await Promise.all([qRef.get(), kRef.get()]);
  const questions: QuestionScoreInfo[] = qs.docs.map((d) => ({ id: d.id, type: d.get("type"), points: d.get("points") }));
  const keys: Record<string, number | undefined> = Object.fromEntries(ks.docs.map((d) => [d.id, d.get("correctOption") as number | undefined]));
  return { questions, keys };
}
import { chunk } from "./logic/notifications.js";
import { DENY_MESSAGES } from "@platform/shared";

const SubmitRequest = z.object({ courseId: z.string().min(1), asgId: z.string().min(1), clientSessionId: z.string().min(8).max(80) });

export const submitAssignment = onCall(async (request) => {
  const caller = requireCaller(request);
  const input = parseInput(SubmitRequest, request.data);
  const { courseId, asgId } = input;
  const uid = caller.uid;
  const t = now();
  const ip = clientIp(request);

  return db.runTransaction(async (tx) => {
    const subRef = db.doc(paths.submission(courseId, asgId, uid));
    const draftRef = db.doc(paths.draft(courseId, asgId, uid));
    const gradesRef = db.doc(paths.grades(courseId, asgId, uid));
    const [info, gradesSnap] = await Promise.all([gradingInfo(courseId, asgId, tx), tx.get(gradesRef)]);
    const [course, asgSnap, enrollment, unlock, questions, draft, sub] = await Promise.all([
      tx.get(db.doc(paths.course(courseId))),
      tx.get(db.doc(paths.assignment(courseId, asgId))),
      tx.get(db.doc(paths.enrollment(courseId, uid))),
      tx.get(db.doc(paths.unlock(courseId, asgId, uid))),
      tx.get(db.collection(paths.questions(courseId, asgId))),
      tx.get(draftRef),
      tx.get(subRef),
    ]);
    if (!course.exists || !asgSnap.exists || !enrollment.exists) throw new HttpsError("not-found", "Assignment not found.");
    const asg = Assignment.parse(asgSnap.data());
    const decision = resolveAccess({
      courseDefaults: (course.get("defaults") as PermissionOverrides | undefined) ?? {},
      labNetworks: (course.get("labNetworks") as string[] | undefined) ?? [],
      assignment: asg,
      student: {
        uid,
        section: (enrollment.get("section") as string | null) ?? undefined,
        extension: ((enrollment.get("extensions") as Record<string, Extension> | undefined) ?? {})[asgId],
      },
      access: { ip, codeUnlocked: unlock.get("sessionId") === input.clientSessionId },
      now: t,
    });
    const existing = (sub.get("count") as number | undefined) ?? 0;
    const plan = planSubmission({
      decision,
      answers: draft.get("answers") as Record<string, Answer> | undefined,
      questionIds: questions.docs.map((d) => d.id),
      existingVersions: existing,
      maxSubmissions: asg.maxSubmissions,
      now: t,
    });
    if (!plan.ok) return { ok: false as const, reasons: plan.reasons, messages: plan.reasons.map((r) => DENY_MESSAGES[r]) };

    const v = plan.version;
    tx.set(db.doc(paths.submissionVersion(courseId, asgId, uid, v.version)), { ...v, uid, courseId, asgId, ip: ip ?? null });
    tx.set(subRef, {
      uid,
      courseId,
      asgId,
      count: v.version,
      latest: { version: v.version, submittedAt: v.submittedAt, late: v.late, latePenaltyPct: v.latePenaltyPct, auto: false },
      updatedAt: t,
    });
    if (asg.maxSubmissions !== null && v.version >= asg.maxSubmissions && draft.exists) tx.update(draftRef, { locked: true });
    // MCQ scores go to the grades doc (hidden until release), never to the submission the student can read.
    const auto = autoGradeMcq(v.answers, info.questions, info.keys, t);
    const prior = (gradesSnap.get("questions") as Record<string, unknown> | undefined) ?? {};
    tx.set(gradesRef, {
      uid,
      courseId,
      asgId,
      questions: { ...prior, ...Object.fromEntries(Object.entries(auto).map(([q, g]) => [q, { ...g, version: v.version }])) },
      latestVersion: v.version,
      latePenaltyPct: v.latePenaltyPct,
      released: (gradesSnap.get("released") as boolean | undefined) ?? false,
      updatedAt: t,
    });
    return { ok: true as const, version: v.version, submittedAt: v.submittedAt, late: v.late, latePenaltyPct: v.latePenaltyPct };
  });
});

/** Every 5 minutes: submit non-empty drafts of students whose hard close has passed. */
export const autoSubmit = onSchedule({ schedule: "every 5 minutes", timeZone: "Asia/Kolkata" }, async () => {
  const t = now();
  const open = await db.collectionGroup("assignments").where("status", "==", "published").get();
  for (const asgDoc of open.docs) {
    if (asgDoc.get("autoSubmitDoneAt")) continue;
    const parsed = Assignment.safeParse(asgDoc.data());
    if (!parsed.success) continue;
    const asg = parsed.data;
    if (t <= (asg.window.hardCloseAt ?? asg.window.dueAt)) continue;

    const courseId = asgDoc.ref.parent.parent!.id;
    const asgId = asgDoc.id;
    const [enrollments, questions] = await Promise.all([
      db.collection(`courses/${courseId}/enrollments`).where("role", "==", "student").get(),
      db.collection(paths.questions(courseId, asgId)).get(),
    ]);
    const uids = enrollments.docs.map((d) => d.id);
    const draftRefs = uids.map((u) => db.doc(paths.draft(courseId, asgId, u)));
    const subRefs = uids.map((u) => db.doc(paths.submission(courseId, asgId, u)));
    const drafts = new Map<string, Record<string, Answer> | undefined>();
    const submitted = new Set<string>();
    for (const group of chunk(draftRefs, 300)) for (const d of await db.getAll(...group)) if (d.exists) drafts.set(d.id, d.get("answers"));
    for (const group of chunk(subRefs, 300)) for (const s of await db.getAll(...group)) if (s.exists) submitted.add(s.id);

    const candidates = enrollments.docs.map((e) => ({
      uid: e.id,
      extension: ((e.get("extensions") as Record<string, Extension> | undefined) ?? {})[asgId],
      answers: drafts.get(`${courseId}__${asgId}_${e.id}`),
      alreadySubmitted: submitted.has(`${courseId}__${asgId}_${e.id}`),
    }));
    const info = await gradingInfo(courseId, asgId);
    const plans = planAutoSubmissions({ window: asg.window, latePolicy: asg.latePolicy, questionIds: questions.docs.map((d) => d.id), candidates, now: t });
    for (const group of chunk(plans, 200)) {
      const batch = db.batch();
      for (const { uid, version } of group) {
        batch.create(db.doc(paths.submissionVersion(courseId, asgId, uid, 1)), { ...version, uid, courseId, asgId, ip: null });
        batch.create(db.doc(paths.submission(courseId, asgId, uid)), {
          uid,
          courseId,
          asgId,
          count: 1,
          latest: { version: 1, submittedAt: version.submittedAt, late: version.late, latePenaltyPct: version.latePenaltyPct, auto: true },
          updatedAt: t,
        });
        batch.update(db.doc(paths.draft(courseId, asgId, uid)), { locked: true });
        const auto = autoGradeMcq(version.answers, info.questions, info.keys, t);
        batch.set(db.doc(paths.grades(courseId, asgId, uid)), {
          uid,
          courseId,
          asgId,
          questions: Object.fromEntries(Object.entries(auto).map(([q, g]) => [q, { ...g, version: 1 }])),
          latestVersion: 1,
          latePenaltyPct: version.latePenaltyPct,
          released: false,
          updatedAt: t,
        });
      }
      await batch.commit();
    }
    // Done only once nobody with a later (extended) hard close remains.
    const pending = candidates.some((c) => c.extension !== undefined && effectiveWindow(asg.window, c.extension).hardCloseAt >= t);
    if (!pending) await asgDoc.ref.update({ autoSubmitDoneAt: t });
    if (plans.length > 0) logger.info("auto-submitted drafts", { courseId, asgId, count: plans.length });
  }
});
