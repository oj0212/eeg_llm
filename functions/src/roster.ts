/** Roster import: the only way students get access. All-or-nothing validation. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { hasPower, paths } from "@platform/shared";
import { audit, auth, db } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import {
  ImportRosterRequest,
  emailsToRemove,
  mergeRosterEntry,
  parseRosterRows,
  type StoredRosterEntry,
} from "./logic/roster.js";
import { chunk } from "./logic/notifications.js";
import { syncUserFromRoster } from "./auth.js";
import { RosterEntry } from "./logic/signIn.js";

export const importRoster = onCall({ timeoutSeconds: 300 }, async (request) => {
  const caller = requireCaller(request);
  if (!hasPower(caller.identity, "manage_roster")) throw new HttpsError("permission-denied", "not_allowed");
  const input = parseInput(ImportRosterRequest, request.data);

  const course = await db.doc(paths.course(input.courseId)).get();
  if (!course.exists) throw new HttpsError("not-found", "No such course.");

  const parsed = parseRosterRows(input.rows);
  if (!parsed.ok) {
    // Nothing is written when any row is invalid.
    return { ok: false as const, errors: parsed.errors };
  }

  // Load existing entries for the imported emails.
  const refs = parsed.rows.map((r) => db.doc(paths.rosterEntry(r.email)));
  const existing = new Map<string, StoredRosterEntry>();
  for (const group of chunk(refs, 300)) {
    const snaps = await db.getAll(...group);
    for (const s of snaps) if (s.exists) existing.set(s.id, s.data() as StoredRosterEntry);
  }

  const merged = parsed.rows.map((row) => mergeRosterEntry(existing.get(row.email), row, input.courseId));

  // Entries on this course that a replace-import drops.
  let removed: string[] = [];
  const removals: StoredRosterEntry[] = [];
  if (input.replace) {
    const current = await db.collection("roster").where("courseIds", "array-contains", input.courseId).get();
    removed = emailsToRemove(
      current.docs.map((d) => d.id),
      parsed.rows,
    );
    for (const email of removed) {
      const entry = current.docs.find((d) => d.id === email)!.data() as StoredRosterEntry;
      const sections = { ...entry.sections };
      delete sections[input.courseId];
      removals.push({ ...entry, email, courseIds: entry.courseIds.filter((c) => c !== input.courseId), sections });
    }
  }

  const writes = [...merged, ...removals];
  for (const group of chunk(writes)) {
    const batch = db.batch();
    for (const entry of group) batch.set(db.doc(paths.rosterEntry(entry.email)), entry);
    await batch.commit();
  }

  // Users who already signed in get their enrollments updated now rather than at next sign-in.
  for (const group of chunk(writes, 100)) {
    const { users } = await auth.getUsers(group.map((e) => ({ email: e.email })));
    for (const user of users) {
      const entry = writes.find((e) => e.email === user.email?.toLowerCase());
      const parsedEntry = RosterEntry.safeParse(entry);
      if (parsedEntry.success) await syncUserFromRoster(user.uid, parsedEntry.data);
    }
  }

  await audit(caller.uid, "import_roster", paths.course(input.courseId), {
    imported: merged.length,
    removed: removed.length,
    replace: input.replace,
  });
  return { ok: true as const, imported: merged.length, removed };
});
