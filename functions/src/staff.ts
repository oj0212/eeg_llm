/** Admin-only: change a user's role or switch individual TA powers on and off. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { paths } from "@platform/shared";
import { audit, auth, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { SetStaffRequest, planStaffChange } from "./logic/staff.js";

export const setStaff = onCall(async (request) => {
  const caller = requireCaller(request);
  const input = parseInput(SetStaffRequest, request.data);

  const result = await db.runTransaction(async (tx) => {
    const targetRef = db.doc(paths.user(input.targetUid));
    const target = await tx.get(targetRef);
    if (!target.exists) throw new HttpsError("not-found", "No such user.");
    const admins = await tx.get(db.collection("users").where("role", "==", "admin"));
    const plan = planStaffChange(
      caller.identity,
      { role: target.get("role"), powers: target.get("powers") ?? {} },
      input,
      admins.size,
    );
    if (!plan.ok) {
      const code = plan.reason === "not_allowed" ? "permission-denied" : "failed-precondition";
      throw new HttpsError(code, plan.reason);
    }
    tx.update(targetRef, { role: plan.next.role, powers: plan.next.powers, claimsUpdatedAt: now() });
    const email = target.get("email") as string | undefined;
    if (email) {
      tx.set(db.doc(paths.rosterEntry(email)), { role: plan.next.role, powers: plan.next.powers }, { merge: true });
    }
    return plan;
  });

  // Claims take effect on the user's next token refresh; the web app listens
  // to claimsUpdatedAt and refreshes immediately.
  await auth.setCustomUserClaims(input.targetUid, result.claims);
  await audit(caller.uid, "set_staff", paths.user(input.targetUid), { role: result.next.role, powers: result.next.powers });
  return { role: result.next.role, powers: result.claims.powers };
});
