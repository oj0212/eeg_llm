import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { setGlobalOptions } from "firebase-functions/v2";

if (getApps().length === 0) initializeApp();

// Every function runs in Mumbai, next to Firestore.
setGlobalOptions({ region: "asia-south1", maxInstances: 50 });

export const db = getFirestore();
export const auth = getAuth();
export const storage = getStorage();
export { FieldValue };

/** Server clock. Tests stub this instead of the system clock. */
export const now = (): number => Date.now();

export async function audit(
  actorUid: string,
  action: string,
  target: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await db.collection("auditLog").add({ actorUid, action, target, details, ts: now() });
}
