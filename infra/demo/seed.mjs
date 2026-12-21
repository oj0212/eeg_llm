// Writes the demo course, roster, materials and assignments into the emulators.
import { createRequire } from "node:module";
import { COURSE, MATERIALS, STAFF, STUDENTS, assignments } from "./data.mjs";
import { slidesPdf, textPdf } from "./pdf.mjs";

const require = createRequire(new URL("../../functions/package.json", import.meta.url));
const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

export const PROJECT = "demo-platform";
export const BUCKET = `${PROJECT}.appspot.com`;

export function admin() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Refusing to run: not connected to the Firestore emulator.");
  if (getApps().length === 0) initializeApp({ projectId: PROJECT, storageBucket: BUCKET });
  return { db: getFirestore(), bucket: getStorage().bucket() };
}

export async function seed(t = Date.now()) {
  const { db, bucket } = admin();
  const batch = db.batch();
  batch.set(db.doc(`courses/${COURSE.id}`), { title: COURSE.title, term: COURSE.term, defaults: {}, labNetworks: [], createdAt: t });
  for (const p of [...STAFF, ...STUDENTS]) {
    batch.set(db.doc(`roster/${p.email}`), {
      email: p.email,
      name: p.name,
      role: p.role,
      courseIds: [COURSE.id],
      sections: p.section ? { [COURSE.id]: p.section } : {},
      ...(p.bitsId ? { bitsId: p.bitsId } : {}),
      active: true,
    });
  }
  for (const a of assignments(t)) {
    const base = `courses/${COURSE.id}/assignments/${a.id}`;
    batch.set(db.doc(base), { ...a.doc, createdAt: t, updatedAt: t });
    for (const q of a.questions) {
      batch.set(db.doc(`${base}/questions/${q.id}`), q.doc);
      if (q.secret) batch.set(db.doc(`${base}/questionSecrets/${q.id}`), q.secret);
    }
  }
  await batch.commit();

  for (const [i, m] of MATERIALS.entries()) {
    const storagePath = `courses/${COURSE.id}/materials/${m.id}/${m.id}.pdf`;
    await bucket.file(storagePath).save(m.pages ? slidesPdf(m.title, m.pages) : textPdf(m.title, m.lines), { contentType: "application/pdf" });
    await db.doc(`courses/${COURSE.id}/materials/${m.id}`).set({ title: m.title, kind: m.kind, ...(m.week ? { week: m.week } : {}), storagePath, status: "published", order: i });
  }
}
