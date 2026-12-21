/**
 * Firestore security rules tests. Run against the emulator:
 *   pnpm test:rules
 * Every collection is tested for every role: student (enrolled and not),
 * TA (with and without the relevant power), admin, and signed-out users.
 */
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const ALL_POWERS = [
  "grade",
  "release_grades",
  "view_chats",
  "view_identities",
  "export",
  "edit_assignments",
  "publish_materials",
  "grant_extensions",
  "manage_experiments",
  "manage_roster",
];

let env: RulesTestEnvironment;

const student = () => env.authenticatedContext("stu1", { role: "student" }).firestore();
const otherStudent = () => env.authenticatedContext("stu2", { role: "student" }).firestore();
const outsider = () => env.authenticatedContext("out1", { role: "student" }).firestore();
const ta = (powers = ALL_POWERS) => env.authenticatedContext("ta1", { role: "ta", powers }).firestore();
const admin = () => env.authenticatedContext("adm1", { role: "admin" }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const without = (p: string) => ALL_POWERS.filter((x) => x !== p);

const draft = (asgId: string, uid = "stu1", extra: Record<string, unknown> = {}) => ({
  uid,
  courseId: "ca",
  asgId,
  answers: {},
  updatedAt: 1,
  ...extra,
});

const material = (status = "published") => ({
  kind: "slides",
  title: "Lecture 1: Pipelining",
  storagePath: "courses/ca/materials/m1/l1.pdf",
  status,
  order: 1,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-platform",
    firestore: { rules: readFileSync(new URL("../../infra/firestore.rules", import.meta.url), "utf8") },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/stu1"), { role: "student", name: "S One" });
    await setDoc(doc(db, "users/stu2"), { role: "student", name: "S Two" });
    await setDoc(doc(db, "roster/f2027001@pilani.bits-pilani.ac.in"), { role: "student", courseIds: ["ca"] });
    await setDoc(doc(db, "courses/ca"), { title: "Computer Architecture", term: "2027-S2" });
    await setDoc(doc(db, "courses/ca/enrollments/stu1"), { section: "P1" });
    await setDoc(doc(db, "courses/ca/enrollments/stu2"), { section: "P2" });
    await setDoc(doc(db, "courses/ca/materials/m1"), material("published"));
    await setDoc(doc(db, "courses/ca/materials/m2"), { ...material("draft"), storagePath: "courses/ca/materials/m2/x.pdf" });
    await setDoc(doc(db, "courses/ca/assignments/a1"), { title: "Lab 1", status: "published" });
    await setDoc(doc(db, "courses/ca/assignments/a2"), { title: "Lab 2", status: "draft" });
    await setDoc(doc(db, "courses/ca/assignments/a1/questions/q1"), { prompt: "secret question" });
    await setDoc(doc(db, "courses/ca/assignments/a1/questionSecrets/q1"), { hiddenTests: [] });
    await setDoc(doc(db, "notifications/stu1/items/n1"), { title: "New slides", read: false, createdAt: 1 });
    await setDoc(doc(db, "submissions/a1_stu1"), { uid: "stu1", versions: [] });
    await setDoc(doc(db, "chatSessions/c1"), { uid: "stu1", asgId: "a1" });
    await setDoc(doc(db, "chatSessions/c1/turns/t1"), { role: "user", text: "hi" });
    await setDoc(doc(db, "chatSessionsPrivate/c1"), { armId: "socratic" });
    await setDoc(doc(db, "chatSessionsPrivate/c1/turns/t1"), { tokensIn: 900, systemPromptHash: "abc" });
    await setDoc(doc(db, "experiments/e1"), { name: "Socratic" });
    await setDoc(doc(db, "experiments/e1/checks/k1"), { summary: [] });
    await setDoc(doc(db, "materialText/ca__m1"), { pages: ["slide text"] });
    await setDoc(doc(db, "config/ai"), { models: { claude: "anthropic/x", gpt: "openai/x", gemini: "google/x" } });
    await setDoc(doc(db, "systemPrompts/p1"), { text: "secret" });
    await setDoc(doc(db, "auditLog/x1"), { action: "export" });
    await setDoc(doc(db, "drafts/ca__a1_stu1"), draft("a1"));
    await setDoc(doc(db, "submissions/a1_stu1/versions/0001"), { uid: "stu1", version: 1 });
    await setDoc(doc(db, "courses/ca/assignments/a1/secrets/access"), { labCode: "ABC234" });
    await setDoc(doc(db, "unlocks/ca__a1__stu1"), { uid: "stu1", sessionId: "s" });
    await setDoc(doc(db, "usage/stu1__2027-01-10"), { uid: "stu1", tokens: 10 });
    await setDoc(doc(db, "grades/ca__a1_stu1"), { uid: "stu1", released: false, questions: { q1: { score: 2 } } });
    await setDoc(doc(db, "grades/ca__a2_stu1"), { uid: "stu1", released: true, questions: { q1: { score: 1 } } });
    await setDoc(doc(db, "usage/stu2__2027-01-10"), { uid: "stu2", tokens: 10 });
  });
});

describe("users and roster", () => {
  it("lets a user read only their own profile", async () => {
    await assertSucceeds(getDoc(doc(student(), "users/stu1")));
    await assertFails(getDoc(doc(student(), "users/stu2")));
    await assertFails(getDoc(doc(anon(), "users/stu1")));
  });
  it("lets roster managers read any profile", async () => {
    await assertSucceeds(getDoc(doc(ta(), "users/stu2")));
    await assertFails(getDoc(doc(ta(without("manage_roster")), "users/stu2")));
  });
  it("never lets a client write a profile (role escalation)", async () => {
    await assertFails(setDoc(doc(student(), "users/stu1"), { role: "admin" }));
    await assertFails(setDoc(doc(admin(), "users/stu1"), { role: "admin" }));
  });
  it("restricts the roster to roster managers and blocks all client writes", async () => {
    await assertFails(getDoc(doc(student(), "roster/f2027001@pilani.bits-pilani.ac.in")));
    await assertSucceeds(getDoc(doc(ta(), "roster/f2027001@pilani.bits-pilani.ac.in")));
    await assertFails(setDoc(doc(admin(), "roster/new@x.com"), { role: "student" }));
  });
});

describe("courses and enrollments", () => {
  it("lets enrolled students and staff read the course", async () => {
    await assertSucceeds(getDoc(doc(student(), "courses/ca")));
    await assertSucceeds(getDoc(doc(ta(), "courses/ca")));
    await assertFails(getDoc(doc(outsider(), "courses/ca")));
    await assertFails(getDoc(doc(anon(), "courses/ca")));
  });
  it("blocks client writes to course settings", async () => {
    await assertFails(updateDoc(doc(admin(), "courses/ca"), { title: "x" }));
  });
  it("lets a student read their own enrollment only", async () => {
    await assertSucceeds(getDoc(doc(student(), "courses/ca/enrollments/stu1")));
    await assertFails(getDoc(doc(student(), "courses/ca/enrollments/stu2")));
    await assertFails(setDoc(doc(student(), "courses/ca/enrollments/stu1"), { section: "P2" }));
  });
  it("shows enrollments (names, emails) only to staff who may see identities", async () => {
    await assertSucceeds(getDoc(doc(ta(), "courses/ca/enrollments/stu2")));
    await assertFails(getDoc(doc(ta(without("view_identities")), "courses/ca/enrollments/stu2")));
  });
});

describe("materials", () => {
  it("shows published materials to enrolled students only", async () => {
    await assertSucceeds(getDoc(doc(student(), "courses/ca/materials/m1")));
    await assertFails(getDoc(doc(student(), "courses/ca/materials/m2")));
    await assertFails(getDoc(doc(outsider(), "courses/ca/materials/m1")));
  });
  it("allows a student query only when it filters to published", async () => {
    const col = collection(student(), "courses/ca/materials");
    await assertSucceeds(getDocs(query(col, where("status", "==", "published"))));
    await assertFails(getDocs(col));
  });
  it("lets staff with publish_materials create, edit and delete", async () => {
    const db = ta();
    await assertSucceeds(
      setDoc(doc(db, "courses/ca/materials/m3"), { ...material("draft"), storagePath: "courses/ca/materials/m3/a.pdf" }),
    );
    await assertSucceeds(updateDoc(doc(db, "courses/ca/materials/m3"), { status: "published" }));
    await assertSucceeds(deleteDoc(doc(db, "courses/ca/materials/m3")));
  });
  it("blocks TAs whose publish power was revoked, and students", async () => {
    const m = { ...material("draft"), storagePath: "courses/ca/materials/m3/a.pdf" };
    await assertFails(setDoc(doc(ta(without("publish_materials")), "courses/ca/materials/m3"), m));
    await assertFails(setDoc(doc(student(), "courses/ca/materials/m3"), m));
  });
  it("rejects malformed material documents", async () => {
    const db = admin();
    const base = { ...material("draft"), storagePath: "courses/ca/materials/m4/a.pdf" };
    await assertFails(setDoc(doc(db, "courses/ca/materials/m4"), { ...base, kind: "video" }));
    await assertFails(setDoc(doc(db, "courses/ca/materials/m4"), { ...base, status: "live" }));
    await assertFails(setDoc(doc(db, "courses/ca/materials/m4"), { ...base, title: "" }));
    await assertFails(setDoc(doc(db, "courses/ca/materials/m4"), { ...base, storagePath: "elsewhere/a.pdf" }));
    await assertFails(setDoc(doc(db, "courses/ca/materials/m4"), { ...base, order: "1" }));
    await assertSucceeds(setDoc(doc(db, "courses/ca/materials/m4"), base));
  });
});

describe("assignments and questions", () => {
  it("shows published assignment metadata to enrolled students", async () => {
    await assertSucceeds(getDoc(doc(student(), "courses/ca/assignments/a1")));
    await assertFails(getDoc(doc(student(), "courses/ca/assignments/a2")));
    await assertFails(getDoc(doc(outsider(), "courses/ca/assignments/a1")));
  });
  it("never lets students read questions directly (they are served by functions)", async () => {
    await assertFails(getDoc(doc(student(), "courses/ca/assignments/a1/questions/q1")));
    await assertSucceeds(getDoc(doc(ta(), "courses/ca/assignments/a1/questions/q1")));
  });
  it("hides question secrets from everyone, including admins", async () => {
    await assertFails(getDoc(doc(admin(), "courses/ca/assignments/a1/questionSecrets/q1")));
  });
  it("blocks client writes to assignments and questions", async () => {
    await assertFails(updateDoc(doc(admin(), "courses/ca/assignments/a1"), { status: "draft" }));
    await assertFails(setDoc(doc(admin(), "courses/ca/assignments/a1/questions/q2"), { prompt: "x" }));
  });
});

describe("notifications", () => {
  it("lets a student read their own notifications only", async () => {
    await assertSucceeds(getDoc(doc(student(), "notifications/stu1/items/n1")));
    await assertFails(getDoc(doc(otherStudent(), "notifications/stu1/items/n1")));
  });
  it("lets a student mark their own notification read, and nothing else", async () => {
    await assertSucceeds(updateDoc(doc(student(), "notifications/stu1/items/n1"), { read: true }));
    await assertFails(updateDoc(doc(student(), "notifications/stu1/items/n1"), { title: "edited" }));
    await assertFails(updateDoc(doc(student(), "notifications/stu1/items/n1"), { read: false }));
    await assertFails(updateDoc(doc(otherStudent(), "notifications/stu1/items/n1"), { read: true }));
  });
  it("blocks creating or deleting notifications from clients", async () => {
    await assertFails(setDoc(doc(admin(), "notifications/stu1/items/n2"), { title: "x", read: false }));
    await assertFails(deleteDoc(doc(student(), "notifications/stu1/items/n1")));
  });
});

describe("logs and research data are server-only", () => {
  it("lets a student read their own chat and turns, but never write them", async () => {
    await assertSucceeds(getDoc(doc(student(), "chatSessions/c1")));
    await assertSucceeds(getDoc(doc(student(), "chatSessions/c1/turns/t1")));
    await assertFails(getDoc(doc(otherStudent(), "chatSessions/c1/turns/t1")));
    await assertFails(setDoc(doc(student(), "chatSessions/c1/turns/t2"), { role: "user", text: "fake" }));
    await assertFails(deleteDoc(doc(student(), "chatSessions/c1/turns/t1")));
  });
  it("lets staff with view_chats read chats, and nobody write them", async () => {
    await assertSucceeds(getDoc(doc(ta(), "chatSessions/c1/turns/t1")));
    await assertFails(getDoc(doc(ta(without("view_chats")), "chatSessions/c1/turns/t1")));
    await assertFails(setDoc(doc(admin(), "chatSessions/c1/turns/t9"), { text: "x" }));
  });
  it("hides experiment arms from students", async () => {
    await assertFails(getDoc(doc(student(), "chatSessionsPrivate/c1")));
    await assertFails(getDoc(doc(student(), "experiments/e1")));
    await assertSucceeds(getDoc(doc(ta(), "chatSessionsPrivate/c1")));
    await assertFails(getDoc(doc(ta(without("manage_experiments")), "chatSessionsPrivate/c1")));
    await assertFails(getDoc(doc(student(), "chatSessionsPrivate/c1/turns/t1")));
    await assertSucceeds(getDoc(doc(ta(), "chatSessionsPrivate/c1/turns/t1")));
    await assertFails(getDoc(doc(ta(without("manage_experiments")), "chatSessionsPrivate/c1/turns/t1")));
    await assertFails(setDoc(doc(ta(), "chatSessionsPrivate/c1/turns/t2"), { tokensIn: 1 }));
    await assertFails(getDoc(doc(student(), "experiments/e1/checks/k1")));
    await assertSucceeds(getDoc(doc(ta(), "experiments/e1/checks/k1")));
    await assertFails(getDoc(doc(ta(without("manage_experiments")), "experiments/e1/checks/k1")));
  });
  it("keeps extracted material text server-only", async () => {
    await assertFails(getDoc(doc(student(), "materialText/ca__m1")));
    await assertFails(getDoc(doc(admin(), "materialText/ca__m1")));
    await assertFails(setDoc(doc(student(), "materialText/ca__m1"), { pages: [] }));
  });
  it("keeps the AI model configuration server-only", async () => {
    await assertFails(getDoc(doc(student(), "config/ai")));
    await assertFails(getDoc(doc(admin(), "config/ai")));
    await assertFails(setDoc(doc(admin(), "config/ai"), { models: {} }));
  });
  it("shows system prompts and the audit log to admins only", async () => {
    await assertFails(getDoc(doc(ta(), "systemPrompts/p1")));
    await assertSucceeds(getDoc(doc(admin(), "systemPrompts/p1")));
    await assertFails(getDoc(doc(ta(), "auditLog/x1")));
    await assertSucceeds(getDoc(doc(admin(), "auditLog/x1")));
    await assertFails(setDoc(doc(admin(), "auditLog/x2"), { action: "fake" }));
  });
  it("lets students read their own submission only, and never write it", async () => {
    await assertSucceeds(getDoc(doc(student(), "submissions/a1_stu1")));
    await assertFails(getDoc(doc(otherStudent(), "submissions/a1_stu1")));
    await assertFails(updateDoc(doc(student(), "submissions/a1_stu1"), { versions: ["x"] }));
    await assertSucceeds(getDoc(doc(ta(), "submissions/a1_stu1")));
  });
});

describe("drafts", () => {
  it("lets a student create and edit their own draft", async () => {
    await assertSucceeds(setDoc(doc(student(), "drafts/ca__a2_stu1"), draft("a2")));
    await assertSucceeds(updateDoc(doc(student(), "drafts/ca__a1_stu1"), { answers: { q1: { text: "x" } }, updatedAt: 2 }));
    await assertSucceeds(getDoc(doc(student(), "drafts/ca__a1_stu1")));
  });
  it("blocks drafts under someone else's id or with a mismatched id", async () => {
    await assertFails(setDoc(doc(student(), "drafts/ca__a2_stu2"), draft("a2", "stu2")));
    await assertFails(setDoc(doc(student(), "drafts/ca__a2_stu1"), draft("a2", "stu2")));
    await assertFails(setDoc(doc(student(), "drafts/ca__a3_stu1"), draft("a2")));
    await assertFails(getDoc(doc(otherStudent(), "drafts/ca__a1_stu1")));
  });
  it("rejects extra fields, a non-map answers field, and self-locking", async () => {
    await assertFails(setDoc(doc(student(), "drafts/ca__a2_stu1"), draft("a2", "stu1", { grade: 100 })));
    await assertFails(setDoc(doc(student(), "drafts/ca__a2_stu1"), draft("a2", "stu1", { answers: "x" })));
    await assertFails(setDoc(doc(student(), "drafts/ca__a2_stu1"), draft("a2", "stu1", { locked: true })));
  });
  it("blocks editing a locked draft, and unlocking it", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), "drafts/ca__a1_stu1"), { locked: true });
    });
    await assertFails(updateDoc(doc(student(), "drafts/ca__a1_stu1"), { answers: { q1: { text: "late" } } }));
    await assertFails(updateDoc(doc(student(), "drafts/ca__a1_stu1"), { locked: false }));
  });
});

describe("grades", () => {
  it("hides a student's grades until they are released", async () => {
    await assertFails(getDoc(doc(student(), "grades/ca__a1_stu1")));
    await assertSucceeds(getDoc(doc(student(), "grades/ca__a2_stu1")));
  });
  it("never shows one student another's grades, and lets graders read all", async () => {
    await assertFails(getDoc(doc(otherStudent(), "grades/ca__a2_stu1")));
    await assertSucceeds(getDoc(doc(ta(), "grades/ca__a1_stu1")));
    await assertFails(getDoc(doc(ta(without("grade")), "grades/ca__a1_stu1")));
  });
  it("blocks every client write", async () => {
    await assertFails(setDoc(doc(student(), "grades/ca__a2_stu1"), { uid: "stu1", released: true, questions: { q1: { score: 99 } } }));
    await assertFails(setDoc(doc(admin(), "grades/ca__a1_stu1"), { uid: "stu1" }));
  });
});

describe("Phase 2 server-only collections", () => {
  it("hides lab codes from everyone, including admins", async () => {
    await assertFails(getDoc(doc(admin(), "courses/ca/assignments/a1/secrets/access")));
    await assertFails(getDoc(doc(student(), "courses/ca/assignments/a1/secrets/access")));
  });
  it("keeps material-view logs server-written and staff-readable", async () => {
    await assertFails(setDoc(doc(student(), "materialViews/v1"), { uid: "stu1" }));
    await assertFails(getDoc(doc(student(), "materialViews/v0")));
  });
  it("hides unlock records and failure counters", async () => {
    await assertFails(getDoc(doc(student(), "unlocks/ca__a1__stu1")));
    await assertFails(setDoc(doc(student(), "unlocks/ca__a1__stu1"), { uid: "stu1", sessionId: "forged" }));
  });
  it("lets students read their own usage counters only, and never write them", async () => {
    await assertSucceeds(getDoc(doc(student(), "usage/stu1__2027-01-10")));
    await assertFails(getDoc(doc(student(), "usage/stu2__2027-01-10")));
    await assertFails(setDoc(doc(student(), "usage/stu1__2027-01-10"), { uid: "stu1", tokens: 0 }));
  });
  it("lets students read their own submission versions, graders read all, nobody write", async () => {
    await assertSucceeds(getDoc(doc(student(), "submissions/a1_stu1/versions/0001")));
    await assertFails(getDoc(doc(otherStudent(), "submissions/a1_stu1/versions/0001")));
    await assertSucceeds(getDoc(doc(ta(), "submissions/a1_stu1/versions/0001")));
    await assertFails(setDoc(doc(student(), "submissions/a1_stu1/versions/0002"), { uid: "stu1", version: 2 }));
  });
});

describe("first visits: reading your own documents before they exist", () => {
  it("lets a student read their own missing draft, submission and grades, but not someone else's", async () => {
    await assertSucceeds(getDoc(doc(student(), "drafts/ca__a9_stu1")));
    await assertSucceeds(getDoc(doc(student(), "submissions/ca__a9_stu1")));
    await assertSucceeds(getDoc(doc(student(), "grades/ca__a9_stu1")));
    await assertFails(getDoc(doc(student(), "drafts/ca__a9_stu2")));
    await assertFails(getDoc(doc(student(), "submissions/ca__a9_stu2")));
    await assertFails(getDoc(doc(student(), "grades/ca__a9_stu2")));
  });
  it("does not let a uid that is a suffix of another read the other's documents", async () => {
    const tu1 = env.authenticatedContext("tu1", { role: "student" }).firestore();
    await assertFails(getDoc(doc(tu1, "drafts/ca__a1_stu1")));
    await assertFails(getDoc(doc(tu1, "drafts/ca__a9_stu1")));
  });
});

describe("operations collections are server-only", () => {
  it("hides chat locks and ops records from everyone", async () => {
    await assertFails(getDoc(doc(student(), "chatLocks/stu1")));
    await assertFails(setDoc(doc(student(), "chatLocks/stu1"), { uid: "stu1", lockedAt: 0 }));
    await assertFails(getDoc(doc(admin(), "ops/integrity")));
    await assertFails(setDoc(doc(admin(), "ops/backup"), { x: 1 }));
  });
});

describe("default deny", () => {
  it("denies unknown collections", async () => {
    await assertFails(getDoc(doc(admin(), "random/x")));
    await assertFails(setDoc(doc(admin(), "random/x"), { a: 1 }));
  });
});
