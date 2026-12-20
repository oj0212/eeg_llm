/**
 * Code workspace endpoints.
 * - startRun: permission and run-limit check before a student runs code
 *   (Python runs in the browser; the server is the authority on whether and how often).
 * - logEditorEvents: stores batched editor activity; decides on the server
 *   whether a paste matches one of the student's AI answers.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { z } from "zod";
import {
  Assignment,
  DENY_MESSAGES,
  Language,
  LogEditorEventsRequest,
  Question,
  type LogEditorEventsRequest as LogEditorEventsInput,
  canRun,
  matchPasteToAi,
  paths,
  resolveAccess,
  type ChatTurn,
  type Extension,
  type PermissionOverrides,
} from "@platform/shared";
import { FieldValue, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { clientIp } from "./lib/request.js";

const RunRequest = z.object({
  courseId: z.string().min(1).max(60),
  asgId: z.string().min(1).max(60),
  qId: z.string().min(1).max(60),
  language: Language,
  clientSessionId: z.string().min(8).max(80),
});

export type RunRequest = z.infer<typeof RunRequest>;

/** Exported for emulator tests; the callable below is a thin wrapper. */
export async function handleStartRun(caller: { uid: string }, input: RunRequest, ip: string | undefined) {
  const { courseId, asgId, qId, language } = input;
  const usageRef = db.doc(paths.usageQuestion(courseId, asgId, qId, caller.uid));
  return db.runTransaction(async (tx) => {
    const [course, asg, question, enrollment, unlock, usage] = await Promise.all([
      tx.get(db.doc(paths.course(courseId))),
      tx.get(db.doc(paths.assignment(courseId, asgId))),
      tx.get(db.doc(paths.question(courseId, asgId, qId))),
      tx.get(db.doc(paths.enrollment(courseId, caller.uid))),
      tx.get(db.doc(paths.unlock(courseId, asgId, caller.uid))),
      tx.get(usageRef),
    ]);
    if (!course.exists || !asg.exists || !question.exists || !enrollment.exists) throw new HttpsError("not-found", "Question not found.");
    const q = Question.parse(question.data());
    const decision = resolveAccess({
      courseDefaults: (course.get("defaults") as PermissionOverrides | undefined) ?? {},
      labNetworks: (course.get("labNetworks") as string[] | undefined) ?? [],
      assignment: Assignment.parse(asg.data()),
      questionOverrides: q.permissions,
      student: {
        uid: caller.uid,
        section: (enrollment.get("section") as string | null) ?? undefined,
        extension: ((enrollment.get("extensions") as Record<string, Extension> | undefined) ?? {})[asgId],
      },
      access: { ip, codeUnlocked: unlock.get("sessionId") === input.clientSessionId },
      now: now(),
    });
    const runsSoFar = (usage.get("runs") as number | undefined) ?? 0;
    const verdict = canRun(decision, language, runsSoFar);
    if (!verdict.allowed) return { allowed: false, messages: verdict.reasons.map((r) => DENY_MESSAGES[r]), runsLeft: null };
    tx.set(usageRef, { uid: caller.uid, courseId, asgId, qId, runs: FieldValue.increment(1), updatedAt: now() }, { merge: true });
    const max = decision.permissions.editorMaxRuns;
    return { allowed: true, messages: [], runsLeft: max === null ? null : max - runsSoFar - 1 };
  });
}

export const startRun = onCall(async (request) => {
  const caller = requireCaller(request);
  return handleStartRun(caller, parseInput(RunRequest, request.data), clientIp(request));
});

/** The student's AI answers on this question, newest sessions first, for paste matching. */
async function aiAnswers(uid: string, courseId: string, asgId: string, qId: string) {
  const sessions = await db
    .collection("chatSessions")
    .where("uid", "==", uid)
    .where("courseId", "==", courseId)
    .where("asgId", "==", asgId)
    .where("qId", "==", qId)
    .orderBy("startedAt", "desc")
    .limit(5)
    .get();
  const out: { sessionId: string; turnId: string; text: string }[] = [];
  for (const s of sessions.docs) {
    const turns = await s.ref.collection("turns").where("role", "==", "assistant").limit(50).get();
    for (const t of turns.docs) out.push({ sessionId: s.id, turnId: t.id, text: (t.data() as ChatTurn).text });
  }
  return out;
}

/** Exported for emulator tests; the callable below is a thin wrapper. */
export async function handleLogEditorEvents(caller: { uid: string }, input: LogEditorEventsInput, ipAddress: string | undefined) {
  const { courseId, asgId, qId } = input;
  const [enrollment, asg, question] = await Promise.all([
    db.doc(paths.enrollment(courseId, caller.uid)).get(),
    db.doc(paths.assignment(courseId, asgId)).get(),
    db.doc(paths.question(courseId, asgId, qId)).get(),
  ]);
  if (!enrollment.exists || !asg.exists || !question.exists || asg.get("status") !== "published") {
    throw new HttpsError("not-found", "Question not found.");
  }

  const answers = input.events.some((e) => e.type === "paste") ? await aiAnswers(caller.uid, courseId, asgId, qId) : [];
  const t = now();
  const ip = ipAddress ?? null;
  const col = db.collection(paths.editorEvents(courseId, asgId, qId, caller.uid));
  const batch = db.batch();
  batch.set(db.doc(paths.editorEventsParent(courseId, asgId, qId, caller.uid)), { uid: caller.uid, courseId, asgId, qId, lastEventAt: t }, { merge: true });
  input.events.forEach((event, i) => {
    const extra: Record<string, unknown> = {};
    if (event.type === "paste") {
      const m = matchPasteToAi(event.text, answers.map((a) => a.text));
      const hit = m.index === null ? null : answers[m.index]!;
      extra.aiMatch = { matched: m.matched, overlap: m.overlap, sessionId: hit?.sessionId ?? null, turnId: hit?.turnId ?? null };
    }
    // seq keeps events from one batch in order even when serverTs is equal.
    batch.set(col.doc(), { ...event, ...extra, uid: caller.uid, serverTs: t, seq: i, ip });
  });
  await batch.commit();
  return { stored: input.events.length };
}

export const logEditorEvents = onCall(async (request) => {
  const caller = requireCaller(request);
  return handleLogEditorEvents(caller, parseInput(LogEditorEventsRequest, request.data), clientIp(request));
});
