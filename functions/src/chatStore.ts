/** Firestore implementation of the gateway's ChatStore. */
import { Assignment, PRIVATE_TURN_FIELDS, Question, paths, type ChatTurn, type Extension, type PermissionOverrides } from "@platform/shared";
import { logger } from "firebase-functions";
import { FieldValue, db } from "./lib/firebase.js";
import { lockIsFree, type ChatContext, type ChatRequest, type ChatStore } from "./logic/gateway.js";
import type { HistoryTurn } from "./logic/prompt.js";
import { armFor } from "./experiments.js";

const HISTORY_LIMIT = 40;

export const firestoreChatStore: ChatStore = {
  async acquireLock(uid, now) {
    const ref = db.doc(`chatLocks/${uid}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!lockIsFree((snap.get("lockedAt") as number | undefined) ?? null, now)) return false;
      tx.set(ref, { uid, lockedAt: now });
      return true;
    });
  },

  async releaseLock(uid) {
    await db.doc(`chatLocks/${uid}`).delete();
  },

  async load(uid, req, day) {
    const [user, enrollment, course, assignment, question, unlock, session, usageQ, usageDay] = await Promise.all([
      db.doc(paths.user(uid)).get(),
      db.doc(paths.enrollment(req.courseId, uid)).get(),
      db.doc(paths.course(req.courseId)).get(),
      db.doc(paths.assignment(req.courseId, req.asgId)).get(),
      db.doc(paths.question(req.courseId, req.asgId, req.qId)).get(),
      db.doc(paths.unlock(req.courseId, req.asgId, uid)).get(),
      req.sessionId ? db.doc(paths.chatSession(req.sessionId)).get() : Promise.resolve(null),
      db.doc(paths.usageQuestion(req.courseId, req.asgId, req.qId, uid)).get(),
      db.doc(paths.usageDaily(uid, day)).get(),
    ]);
    if (!course.exists || !assignment.exists || !question.exists) return null;
    const asg = Assignment.safeParse(assignment.data());
    const q = Question.safeParse(question.data());
    if (!asg.success || !q.success) {
      logger.error("chat: invalid assignment or question document", { asg: asg.error?.issues, q: q.error?.issues });
      return null;
    }

    let history: HistoryTurn[] = [];
    if (session?.exists) {
      const turns = await db
        .collection(paths.chatTurns(session.id))
        .orderBy("ts", "desc")
        .limit(HISTORY_LIMIT)
        .get();
      history = turns.docs
        .map((d) => d.data() as ChatTurn)
        .filter((t) => t.role === "user" || (t.role === "assistant" && t.text !== ""))
        .reverse()
        .map((t) => ({ role: t.role as "user" | "assistant", text: t.text }));
    }

    const consent = user.get("consent") as { version?: string; accepted?: boolean } | undefined;
    const extensions = (enrollment.get("extensions") as Record<string, Extension> | undefined) ?? {};
    return {
      consentVersion: consent?.accepted ? (consent.version ?? null) : null,
      enrollment: enrollment.exists
        ? { section: (enrollment.get("section") as string | null) ?? undefined, extension: extensions[req.asgId] }
        : null,
      course: {
        title: (course.get("title") as string | undefined) ?? "",
        defaults: (course.get("defaults") as PermissionOverrides | undefined) ?? {},
        labNetworks: (course.get("labNetworks") as string[] | undefined) ?? [],
      },
      assignment: asg.data,
      question: { title: q.data.title, prompt: q.data.prompt, permissions: q.data.permissions, language: q.data.language },
      unlockSessionId: (unlock.get("sessionId") as string | undefined) ?? null,
      session: session?.exists
        ? {
            uid: session.get("uid") as string,
            courseId: session.get("courseId") as string,
            asgId: session.get("asgId") as string,
            qId: session.get("qId") as string,
          }
        : null,
      history,
      turnsOnQuestion: (usageQ.get("turns") as number | undefined) ?? 0,
      tokensToday: (usageDay.get("tokens") as number | undefined) ?? 0,
      arm: enrollment.exists
        ? await armFor(uid, req.courseId, req.asgId, req.model, (enrollment.get("section") as string | null) ?? null)
        : { armId: null, expId: null, instructions: null },
    } satisfies ChatContext;
  },

  async createSession(uid, req, arm, now) {
    const ref = db.collection("chatSessions").doc();
    const batch = db.batch();
    batch.set(ref, {
      uid,
      courseId: req.courseId,
      asgId: req.asgId,
      qId: req.qId,
      modelChosen: req.model,
      startedAt: now,
      lastTurnAt: now,
      turnCount: 0,
    });
    batch.set(db.doc(paths.chatSessionPrivate(ref.id)), { uid, armId: arm.armId, expId: arm.expId, courseId: req.courseId, asgId: req.asgId, startedAt: now });
    await batch.commit();
    return ref.id;
  },

  async writeTurn(sessionId, turn) {
    const ref = db.collection(paths.chatTurns(sessionId)).doc();
    const { pub, priv } = splitTurn(turn);
    const batch = db.batch();
    batch.set(ref, pub);
    batch.set(db.doc(paths.chatTurnPrivate(sessionId, ref.id)), { ...priv, uid: turn.uid, courseId: turn.courseId, ts: turn.ts });
    batch.update(db.doc(paths.chatSession(sessionId)), { lastTurnAt: turn.ts, turnCount: FieldValue.increment(1) });
    await batch.commit();
    return ref.id;
  },

  async recordUsage(uid: string, req: ChatRequest, day: string, tokens: number, now: number) {
    const batch = db.batch();
    batch.set(
      db.doc(paths.usageQuestion(req.courseId, req.asgId, req.qId, uid)),
      { uid, courseId: req.courseId, asgId: req.asgId, qId: req.qId, turns: FieldValue.increment(1), updatedAt: now },
      { merge: true },
    );
    batch.set(db.doc(paths.usageDaily(uid, day)), { uid, day, tokens: FieldValue.increment(tokens), updatedAt: now }, { merge: true });
    await batch.commit();
  },
};

/** Splits a turn into the student-readable part and the staff-only part (see PRIVATE_TURN_FIELDS). */
export function splitTurn(turn: ChatTurn): { pub: Record<string, unknown>; priv: Record<string, unknown> } {
  const pub: Record<string, unknown> = { ...turn };
  const priv: Record<string, unknown> = {};
  for (const f of PRIVATE_TURN_FIELDS) {
    priv[f] = turn[f] ?? null;
    delete pub[f];
  }
  return { pub, priv };
}
