/**
 * Sign-in gate. Blocking functions run before Firebase Auth creates a user or
 * finishes a sign-in, so nobody off the roster ever gets a session, and
 * claims (role, powers) always reflect the current roster.
 *
 * Requires Firebase Authentication with Identity Platform enabled.
 */
import { beforeUserCreated, beforeUserSignedIn, HttpsError } from "firebase-functions/v2/identity";
import { defineString } from "firebase-functions/params";
import { db, now } from "./lib/firebase.js";
import { RosterEntry, SIGN_IN_MESSAGES, decideSignIn } from "./logic/signIn.js";
import { paths } from "@platform/shared";

const ALLOWED_EMAIL_DOMAINS = defineString("ALLOWED_EMAIL_DOMAINS", {
  default: "pilani.bits-pilani.ac.in",
  description: "Comma-separated email domains allowed for students.",
});

async function loadRoster(email: string | undefined): Promise<RosterEntry | null> {
  if (!email) return null;
  const snap = await db.doc(paths.rosterEntry(email)).get();
  if (!snap.exists) return null;
  const parsed = RosterEntry.safeParse({ email: email.toLowerCase(), ...snap.data() });
  return parsed.success ? parsed.data : null;
}

/** Mirrors the roster into users/{uid} and course enrollments. */
export async function syncUserFromRoster(uid: string, entry: RosterEntry): Promise<void> {
  const userRef = db.doc(paths.user(uid));
  const previous = await userRef.get();
  const previousCourses: string[] = (previous.get("courseIds") as string[] | undefined) ?? [];
  const batch = db.batch();
  batch.set(
    userRef,
    {
      email: entry.email,
      name: entry.name,
      bitsId: entry.bitsId ?? null,
      role: entry.role,
      powers: entry.powers ?? {},
      courseIds: entry.courseIds,
      lastSyncedAt: now(),
    },
    { merge: true },
  );
  for (const courseId of entry.courseIds) {
    batch.set(
      db.doc(paths.enrollment(courseId, uid)),
      { uid, email: entry.email, name: entry.name, section: entry.sections[courseId] ?? null, role: entry.role },
      { merge: true },
    );
  }
  for (const courseId of previousCourses.filter((c) => !entry.courseIds.includes(c))) {
    batch.delete(db.doc(paths.enrollment(courseId, uid)));
  }
  await batch.commit();
}

async function gate(uid: string, email: string | undefined, emailVerified: boolean | undefined) {
  const roster = await loadRoster(email);
  const domains = ALLOWED_EMAIL_DOMAINS.value().split(",");
  const decision = decideSignIn({ email, emailVerified }, roster, domains);
  if (!decision.allow) {
    throw new HttpsError("permission-denied", SIGN_IN_MESSAGES[decision.reason]);
  }
  await syncUserFromRoster(uid, roster!);
  return { customClaims: decision.claims };
}

export const beforecreated = beforeUserCreated(async (event) => {
  const user = event.data!;
  return gate(user.uid, user.email, user.emailVerified);
});

export const beforesignedin = beforeUserSignedIn(async (event) => {
  const user = event.data!;
  return gate(user.uid, user.email, user.emailVerified);
});
