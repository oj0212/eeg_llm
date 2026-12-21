// Data for the full-stack browser test, written through the Admin SDK to the Firestore emulator.
import { createRequire } from "node:module";

const require = createRequire(new URL("../../functions/package.json", import.meta.url));
const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
import { slidesPdf } from "../demo/pdf.mjs";

export const PROF = { email: "prof@pilani.bits-pilani.ac.in", name: "Prof. Test" };
export const STUDENT = { email: "f20230001@pilani.bits-pilani.ac.in", name: "Asha Student" };
export const COURSE = { id: "ca", title: "Computer Architecture" };

export async function seed() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Refusing to seed: FIRESTORE_EMULATOR_HOST is not set.");
  if (getApps().length === 0) initializeApp({ projectId: "demo-platform", storageBucket: "demo-platform.appspot.com" });
  const db = getFirestore();
  const t = Date.now();
  const H = 3600_000;
  const batch = db.batch();
  batch.set(db.doc(`roster/${PROF.email}`), { email: PROF.email, name: PROF.name, role: "admin", courseIds: [COURSE.id], sections: {}, active: true });
  batch.set(db.doc(`roster/${STUDENT.email}`), { email: STUDENT.email, name: STUDENT.name, bitsId: "2023A7PS0001P", role: "student", courseIds: [COURSE.id], sections: { [COURSE.id]: "P1" }, active: true });
  batch.set(db.doc(`courses/${COURSE.id}`), { title: COURSE.title, term: "2026-27 Sem 2", defaults: {}, labNetworks: [], createdAt: t });
  const a = `courses/${COURSE.id}/assignments/a1`;
  batch.set(db.doc(a), { title: "Lab 1: Pipelines", status: "published", window: { availableFrom: t - H, dueAt: t + 3 * H }, permissions: {}, maxSubmissions: null, createdAt: t, updatedAt: t });
  batch.set(db.doc(`${a}/questions/q1`), { type: "code", title: "", prompt: "Print the sum of 2 and 3.", points: 5, order: 0, permissions: {}, language: "python" });
  batch.set(db.doc(`${a}/questions/q2`), { type: "mcq", title: "", prompt: "Which stage reads memory?", points: 2, order: 1, permissions: {}, options: ["IF", "EX", "MEM"] });
  batch.set(db.doc(`${a}/questionSecrets/q2`), { correctOption: 2 });
  batch.set(db.doc(`${a}/questions/q3`), { type: "paragraph", title: "", prompt: "Explain a data hazard.", points: 3, order: 2, permissions: {} });
  const a2 = `courses/${COURSE.id}/assignments/a2`;
  batch.set(db.doc(a2), { title: "Lab 2: Caches", status: "published", window: { availableFrom: t - H, dueAt: t + 3 * H }, permissions: { accessMode: "lab_code" }, maxSubmissions: null, createdAt: t, updatedAt: t });
  batch.set(db.doc(`${a2}/questions/q1`), { type: "paragraph", title: "Hit rate", prompt: "What is a cache hit rate?", points: 2, order: 0, permissions: {} });
  await batch.commit();

  // A three-page lecture for study mode.
  const storagePath = `courses/${COURSE.id}/materials/lec3/lec3.pdf`;
  const pages = [
    ["Caches keep recently used data close to the CPU", "Hit: found in the cache. Miss: fetched from memory"],
    ["Direct-mapped: each block has one place", "Index bits choose the line, tag bits check it"],
    ["Write-back caches write to memory only on eviction", "A dirty bit marks changed lines"],
  ];
  await getStorage().bucket().file(storagePath).save(slidesPdf("Lecture 3: Caches", pages), { contentType: "application/pdf" });
  await db.doc(`courses/${COURSE.id}/materials/lec3`).set({ title: "Lecture 3: Caches", kind: "slides", week: 3, storagePath, status: "published", order: 0 });
}
