/** Records a student's answer to the data consent notice. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { z } from "zod";
import { CONSENT_VERSION, paths } from "@platform/shared";
import { audit, db, now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";

export const setConsent = onCall(async (request) => {
  const caller = requireCaller(request);
  const input = parseInput(z.object({ version: z.string(), accepted: z.boolean() }), request.data);
  if (input.version !== CONSENT_VERSION) throw new HttpsError("failed-precondition", "The consent notice has changed. Reload the page.");
  const t = now();
  await db.doc(paths.user(caller.uid)).set({ consent: { version: input.version, accepted: input.accepted, at: t } }, { merge: true });
  await audit(caller.uid, input.accepted ? "consent_accepted" : "consent_declined", paths.user(caller.uid), { version: input.version });
  return { ok: true };
});
