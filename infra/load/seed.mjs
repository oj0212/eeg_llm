// Creates a load-test course with N students in a STAGING project and writes their ID tokens to tokens.json.
//   GOOGLE_APPLICATION_CREDENTIALS=sa.json node infra/load/seed.mjs --project my-staging --api-key <web api key> --students 100
//   node infra/load/seed.mjs --project my-staging --cleanup
// Never run against production: it refuses project ids that contain "prod".
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createRequire } from "node:module";

// firebase-admin lives in the functions package; resolve it from there.
const require = createRequire(new URL("../../functions/package.json", import.meta.url));
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
import { loadTestAssignment, loadTestQuestion } from "./fixtures.mjs";

const { values } = parseArgs({
  options: {
    project: { type: "string" },
    "api-key": { type: "string" },
    students: { type: "string", default: "100" },
    cleanup: { type: "boolean", default: false },
  },
});
const project = values.project;
if (!project) throw new Error("--project is required");
if (/prod/i.test(project)) throw new Error(`Refusing to seed ${project}: load tests run on staging only.`);

initializeApp({ credential: applicationDefault(), projectId: project });
const auth = getAuth();
const db = getFirestore();
const COURSE = "loadtest";
const N = Number(values.students);
const uid = (i) => `loadtest-${String(i).padStart(3, "0")}`;

if (values.cleanup) {
  const uids = Array.from({ length: 500 }, (_, i) => uid(i + 1));
  for (let i = 0; i < uids.length; i += 100) await auth.deleteUsers(uids.slice(i, i + 100));
  await db.recursiveDelete(db.doc(`courses/${COURSE}`));
  for (const col of ["drafts", "submissions", "grades", "usage"]) {
    const snap = await db.collection(col).where("courseId", "==", COURSE).get();
    const w = db.bulkWriter();
    snap.docs.forEach((d) => w.delete(d.ref));
    await w.close();
  }
  console.log("Cleaned up. Chat sessions are kept (they are research data shaped); delete them by courseId if needed.");
  process.exit(0);
}

const apiKey = values["api-key"];
if (!apiKey) throw new Error("--api-key is required (the web app's Firebase apiKey)");
const t = Date.now();
await db.doc(`courses/${COURSE}`).set({ title: "Load test", term: "LOAD", defaults: {}, labNetworks: [], createdAt: t });
await db.doc(`courses/${COURSE}/assignments/a1`).set(loadTestAssignment(t));
await db.doc(`courses/${COURSE}/assignments/a1/questions/q1`).set(loadTestQuestion);

const tokens = [];
for (let i = 1; i <= N; i++) {
  const id = uid(i);
  try {
    await auth.createUser({ uid: id, email: `${id}@loadtest.invalid`, displayName: `Load ${i}` });
  } catch (e) {
    if (e.code !== "auth/uid-already-exists") throw e;
  }
  await auth.setCustomUserClaims(id, { role: "student", powers: [] });
  await db.doc(`users/${id}`).set({ uid: id, role: "student", consent: { version: "2027-01", accepted: true, at: t } }, { merge: true });
  await db.doc(`courses/${COURSE}/enrollments/${id}`).set({ uid: id, role: "student", name: `Load ${i}`, section: i % 2 ? "P1" : "P2" });
  const custom = await auth.createCustomToken(id);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  if (!res.ok) throw new Error(`Token exchange failed for ${id}: ${res.status} ${await res.text()}`);
  tokens.push({ uid: id, idToken: (await res.json()).idToken });
}
writeFileSync(new URL("./tokens.json", import.meta.url), JSON.stringify({ project, courseId: COURSE, asgId: "a1", qId: "q1", users: tokens }));
console.log(`Seeded ${N} students. tokens.json is valid for one hour; re-run to refresh.`);
