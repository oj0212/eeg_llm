/** Grading queue, manual grades, grade release, extensions. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { z } from "zod";
import { Assignment, Question, hasPower, paths, type Answer } from "@platform/shared";
import { audit, db, FieldValue, now } from "./lib/firebase.js";
import { parseInput, requireCaller, type Caller } from "./lib/callable.js";
import { GradeRequest, computeTotals, validateScore, type QuestionGrade, type QuestionScoreInfo } from "./logic/grading.js";
import { SetExtensionRequest, checkExtension } from "./logic/extensions.js";
import { chunk } from "./logic/notifications.js";

function need(caller: Caller, power: Parameters<typeof hasPower>[1]) {
  if (!hasPower(caller.identity, power)) throw new HttpsError("permission-denied", "not_allowed");
}

const QueueRequest = z.object({ courseId: z.string().min(1), asgId: z.string().min(1) });

/** Every submission of an assignment with answers, grades and totals. Names only with view_identities. */
export const getGradingData = onCall({ timeoutSeconds: 120 }, async (request) => {
  const caller = requireCaller(request);
  need(caller, "grade");
  const { courseId, asgId } = parseInput(QueueRequest, request.data);
  const showNames = hasPower(caller.identity, "view_identities");
  const [asgSnap, qSnap, keySnap, subs, grades, enrollments] = await Promise.all([
    db.doc(paths.assignment(courseId, asgId)).get(),
    db.collection(paths.questions(courseId, asgId)).orderBy("order").get(),
    db.collection(`courses/${courseId}/assignments/${asgId}/questionSecrets`).get(),
    db.collection("submissions").where("courseId", "==", courseId).where("asgId", "==", asgId).get(),
    db.collection("grades").where("courseId", "==", courseId).where("asgId", "==", asgId).get(),
    db.collection(`courses/${courseId}/enrollments`).where("role", "==", "student").get(),
  ]);
  if (!asgSnap.exists) throw new HttpsError("not-found", "Assignment not found.");
  const assignment = Assignment.parse(asgSnap.data());
  const questions = qSnap.docs.map((d) => ({ id: d.id, ...Question.parse(d.data()) }));
  const scoreInfo: QuestionScoreInfo[] = questions.map((q) => ({ id: q.id, type: q.type, points: q.points }));
  const gradeByUid = new Map(grades.docs.map((d) => [d.get("uid") as string, d.data()]));

  // Latest version answers for every submission.
  const latest = await Promise.all(
    subs.docs.map(async (s) => {
      const uid = s.get("uid") as string;
      const count = s.get("count") as number;
      const v = await db.doc(paths.submissionVersion(courseId, asgId, uid, count)).get();
      return { uid, version: count, answers: (v.get("answers") as Record<string, Answer> | undefined) ?? {}, meta: s.get("latest") };
    }),
  );
  const enrolled = new Map(enrollments.docs.map((e) => [e.id, e.data()]));
  const rows = latest.map((l) => {
    const g = gradeByUid.get(l.uid);
    const qGrades = (g?.questions as Record<string, QuestionGrade & { version?: number }> | undefined) ?? {};
    const e = enrolled.get(l.uid);
    return {
      uid: l.uid,
      name: showNames ? ((e?.name as string | undefined) ?? null) : null,
      email: showNames ? ((e?.email as string | undefined) ?? null) : null,
      section: (e?.section as string | null | undefined) ?? null,
      version: l.version,
      submittedAt: l.meta.submittedAt as number,
      late: l.meta.late as boolean,
      latePenaltyPct: l.meta.latePenaltyPct as number,
      auto: l.meta.auto as boolean,
      answers: l.answers,
      grades: qGrades,
      released: (g?.released as boolean | undefined) ?? false,
      totals: computeTotals(qGrades, scoreInfo, l.meta.latePenaltyPct as number),
    };
  });
  const missing = [...enrolled.keys()].filter((uid) => !latest.some((l) => l.uid === uid)).length;
  return {
    assignment: { title: assignment.title, window: assignment.window, gradesReleasedAt: (asgSnap.get("gradesReleasedAt") as number | undefined) ?? null },
    questions: questions.map((q) => ({ id: q.id, type: q.type, title: q.title, prompt: q.prompt, points: q.points, options: q.options ?? null })),
    answerKey: Object.fromEntries(keySnap.docs.map((d) => [d.id, d.get("correctOption") as number])),
    rows,
    notSubmitted: missing,
    showNames,
  };
});

export const gradeAnswer = onCall(async (request) => {
  const caller = requireCaller(request);
  need(caller, "grade");
  const input = parseInput(GradeRequest, request.data);
  const qSnap = await db.doc(paths.question(input.courseId, input.asgId, input.qId)).get();
  if (!qSnap.exists) throw new HttpsError("not-found", "Question not found.");
  const max = qSnap.get("points") as number;
  const problem = validateScore(input.score, max);
  if (problem) throw new HttpsError("invalid-argument", problem);
  const ref = db.doc(paths.grades(input.courseId, input.asgId, input.uid));
  const sub = await db.doc(paths.submission(input.courseId, input.asgId, input.uid)).get();
  if (!sub.exists) throw new HttpsError("failed-precondition", "This student has not submitted.");
  const t = now();
  await ref.set(
    {
      uid: input.uid,
      courseId: input.courseId,
      asgId: input.asgId,
      questions: { [input.qId]: { score: input.score, max, feedback: input.feedback, auto: false, gradedBy: caller.uid, gradedAt: t, version: sub.get("count") } },
      updatedAt: t,
    },
    { merge: true },
  );
  await audit(caller.uid, "grade", ref.path, { qId: input.qId, score: input.score });
  return { ok: true };
});

const ReleaseRequest = z.object({ courseId: z.string().min(1), asgId: z.string().min(1), released: z.boolean() });

/** Release (or withdraw) grades for everyone who submitted, and notify them on release. */
export const releaseGrades = onCall({ timeoutSeconds: 120 }, async (request) => {
  const caller = requireCaller(request);
  need(caller, "release_grades");
  const { courseId, asgId, released } = parseInput(ReleaseRequest, request.data);
  const asg = await db.doc(paths.assignment(courseId, asgId)).get();
  if (!asg.exists) throw new HttpsError("not-found", "Assignment not found.");
  const grades = await db.collection("grades").where("courseId", "==", courseId).where("asgId", "==", asgId).get();
  const t = now();
  for (const group of chunk(grades.docs, 200)) {
    const batch = db.batch();
    for (const g of group) {
      batch.update(g.ref, { released, releasedAt: released ? t : null });
      if (released) {
        batch.set(db.doc(paths.notification(g.get("uid") as string, `grades-${courseId}-${asgId}`)), {
          kind: "grades",
          title: "Grades released",
          body: asg.get("title") as string,
          link: `/courses/${courseId}/assignments/${asgId}`,
          courseId,
          read: false,
          createdAt: t,
        });
      }
    }
    await batch.commit();
  }
  await asg.ref.update({ gradesReleasedAt: released ? t : FieldValue.delete() });
  await audit(caller.uid, released ? "release_grades" : "withdraw_grades", asg.ref.path, { count: grades.size });
  return { count: grades.size };
});

export const setExtension = onCall(async (request) => {
  const caller = requireCaller(request);
  need(caller, "grant_extensions");
  const input = parseInput(SetExtensionRequest, request.data);
  const [asg, enrollment] = await Promise.all([
    db.doc(paths.assignment(input.courseId, input.asgId)).get(),
    db.doc(paths.enrollment(input.courseId, input.uid)).get(),
  ]);
  if (!asg.exists || !enrollment.exists) throw new HttpsError("not-found", "Student or assignment not found.");
  const field = `extensions.${input.asgId}`;
  if (input.extension === null) {
    await enrollment.ref.update({ [field]: FieldValue.delete() });
  } else {
    const problem = checkExtension(input.extension.dueAt, asg.get("window.dueAt") as number);
    if (problem) throw new HttpsError("invalid-argument", problem);
    await enrollment.ref.update({ [field]: { ...input.extension, grantedBy: caller.uid, grantedAt: now() } });
    // A later hard close means auto-submit must run again for this assignment.
    await asg.ref.update({ autoSubmitDoneAt: FieldValue.delete() });
  }
  await audit(caller.uid, input.extension ? "grant_extension" : "remove_extension", enrollment.ref.path, { asgId: input.asgId });
  return { ok: true };
});
