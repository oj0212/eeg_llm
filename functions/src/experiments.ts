/**
 * Experiments: admin functions and the per-chat arm lookup used by the gateway.
 * Students never see the arm; it lives in server-only documents.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { z } from "zod";
import { hasPower, type ModelKey } from "@platform/shared";
import { audit, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller, type Caller } from "./lib/callable.js";
import { chunk } from "./logic/notifications.js";
import {
  ExperimentConfig,
  allocate,
  appliesTo,
  armIndexFor,
  balanceTable,
  lateJoinerArm,
  overlaps,
  stratumOf,
} from "./logic/experiments.js";

export type ArmLookup = { armId: string | null; expId: string | null; instructions: string | null };
const CONTROL: ArmLookup = { armId: null, expId: null, instructions: null };

/** The arm for this student's chat, or control when no active experiment applies. */
export async function armFor(uid: string, courseId: string, asgId: string, model: ModelKey, section: string | null): Promise<ArmLookup> {
  const active = await db.collection("experiments").where("courseId", "==", courseId).where("status", "==", "active").get();
  const match = active.docs.find((d) => {
    const c = ExperimentConfig.safeParse(d.get("config"));
    return c.success && appliesTo(c.data, asgId, model);
  });
  if (!match) return CONTROL;
  const config = ExperimentConfig.parse(match.get("config"));
  const allocRef = match.ref.collection("allocations").doc(uid);
  let base: number;
  const existing = await allocRef.get();
  if (existing.exists) {
    base = existing.get("base") as number;
  } else {
    // Late joiner: least-filled arm of their stratum, assigned once in a transaction.
    const stratum = stratumOf({ uid, section }, config.stratifyBy);
    base = await db.runTransaction(async (tx) => {
      const [exp, again] = await Promise.all([tx.get(match.ref), tx.get(allocRef)]);
      if (again.exists) return again.get("base") as number;
      const counts = ((exp.get(`counts.${stratum}`) as number[] | undefined) ?? config.arms.map(() => 0)).slice();
      const arm = lateJoinerArm(counts);
      counts[arm]! += 1;
      tx.set(allocRef, { uid, base: arm, stratum, late: true, at: now() });
      tx.update(match.ref, { [`counts.${stratum}`]: counts });
      return arm;
    });
    logger.info("experiment late joiner allocated", { expId: match.id, base });
  }
  const arm = config.arms[armIndexFor(base, asgId, config)]!;
  return { armId: arm.id, expId: match.id, instructions: arm.instructions.trim() || null };
}

function need(caller: Caller) {
  if (!hasPower(caller.identity, "manage_experiments")) throw new HttpsError("permission-denied", "not_allowed");
}

const Ref = z.object({ courseId: z.string().min(1).max(60), expId: z.string().min(1).max(60) });

export const upsertExperiment = onCall(async (request) => {
  const caller = requireCaller(request);
  need(caller);
  const input = parseInput(z.object({ courseId: z.string().min(1).max(60), expId: z.string().min(1).max(60).optional(), config: ExperimentConfig }), request.data);
  const ref = input.expId ? db.doc(`experiments/${input.expId}`) : db.collection("experiments").doc();
  if (input.expId) {
    const cur = await ref.get();
    if (!cur.exists || cur.get("courseId") !== input.courseId) throw new HttpsError("not-found", "Experiment not found.");
    if (cur.get("status") !== "draft") throw new HttpsError("failed-precondition", "Only a draft experiment can be edited.");
  }
  await ref.set(
    { courseId: input.courseId, config: input.config, status: "draft", updatedAt: now(), updatedBy: caller.uid, ...(input.expId ? {} : { createdAt: now(), allocatedAt: null }) },
    { merge: true },
  );
  await audit(caller.uid, input.expId ? "update_experiment" : "create_experiment", ref.path);
  return { expId: ref.id };
});

async function loadDraft(courseId: string, expId: string) {
  const ref = db.doc(`experiments/${expId}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get("courseId") !== courseId) throw new HttpsError("not-found", "Experiment not found.");
  return { ref, snap, config: ExperimentConfig.parse(snap.get("config")) };
}

/** Allocates every enrolled student (draft only; re-running replaces the allocation). */
export const allocateExperiment = onCall({ timeoutSeconds: 120 }, async (request) => {
  const caller = requireCaller(request);
  need(caller);
  const { courseId, expId } = parseInput(Ref, request.data);
  const { ref, snap, config } = await loadDraft(courseId, expId);
  if (snap.get("status") !== "draft") throw new HttpsError("failed-precondition", "Allocation is fixed once an experiment is active.");
  const students = await db.collection(`courses/${courseId}/enrollments`).where("role", "==", "student").get();
  const participants = students.docs.map((d) => ({ uid: d.id, section: (d.get("section") as string | null) ?? null }));
  const allocation = allocate(participants, config);
  const old = await ref.collection("allocations").get();
  for (const group of chunk(old.docs, 400)) {
    const batch = db.batch();
    for (const d of group) batch.delete(d.ref);
    await batch.commit();
  }
  for (const group of chunk(participants, 400)) {
    const batch = db.batch();
    for (const p of group) batch.set(ref.collection("allocations").doc(p.uid), { uid: p.uid, base: allocation.get(p.uid), stratum: stratumOf(p, config.stratifyBy), late: false, at: now() });
    await batch.commit();
  }
  const counts = balanceTable(participants, allocation, config);
  // Enrollments appear when a student first signs in, so compare with the roster: students who
  // have not signed in yet are placed when they first use the AI (least-filled arm, so still balanced).
  const roster = await db.collection("roster").where("courseIds", "array-contains", courseId).get();
  const rostered = roster.docs.filter((d) => d.get("role") === "student" && d.get("active") !== false).length;
  await ref.update({ counts, allocatedAt: now(), participants: participants.length, rostered });
  await audit(caller.uid, "allocate_experiment", ref.path, { participants: participants.length });
  return { participants: participants.length, rostered, counts };
});

export const activateExperiment = onCall(async (request) => {
  const caller = requireCaller(request);
  need(caller);
  const { courseId, expId } = parseInput(Ref, request.data);
  const { ref, snap, config } = await loadDraft(courseId, expId);
  if (snap.get("status") !== "draft") throw new HttpsError("failed-precondition", "Only a draft can be activated.");
  if (!snap.get("allocatedAt")) throw new HttpsError("failed-precondition", "Allocate students before activating.");
  const active = await db.collection("experiments").where("courseId", "==", courseId).where("status", "==", "active").get();
  const clash = active.docs.find((d) => overlaps(ExperimentConfig.parse(d.get("config")), config));
  if (clash) throw new HttpsError("failed-precondition", `It overlaps the active experiment "${clash.get("config.name")}". Stop that one first or change the scope.`);
  await ref.update({ status: "active", activatedAt: now(), activatedBy: caller.uid });
  await audit(caller.uid, "activate_experiment", ref.path);
  return { ok: true };
});

/** Kill switch: every later chat gets the normal behaviour. */
export const stopExperiment = onCall(async (request) => {
  const caller = requireCaller(request);
  need(caller);
  const { courseId, expId } = parseInput(Ref, request.data);
  const ref = db.doc(`experiments/${expId}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get("courseId") !== courseId) throw new HttpsError("not-found", "Experiment not found.");
  if (snap.get("status") !== "active") throw new HttpsError("failed-precondition", "Only an active experiment can be stopped.");
  await ref.update({ status: "stopped", stoppedAt: now(), stoppedBy: caller.uid });
  await audit(caller.uid, "stop_experiment", ref.path);
  return { ok: true };
});

