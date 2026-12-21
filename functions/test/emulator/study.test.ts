/**
 * Study mode against Firestore and Storage (emulators) with a fake model: the material's text is
 * extracted, cached and sent with the open page; a closed-book quiz pauses it; hidden material is refused.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { CONSENT_VERSION } from "@platform/shared";
// @ts-expect-error plain .mjs without types
import { slidesPdf } from "../../../infra/demo/pdf.mjs";

process.env.GCLOUD_PROJECT ??= "demo-platform";
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: "demo-platform", storageBucket: "demo-platform.appspot.com" });
const { db, storage } = await import("../../src/lib/firebase.js");
const { firestoreChatStore } = await import("../../src/chatStore.js");
const { materialText, materialTextPath } = await import("../../src/materialText.js");
const { handleChat, ChatRequest } = await import("../../src/logic/gateway.js");
const { DEFAULT_MODEL_MAP } = await import("../../src/logic/models.js");

const C = "study-ca";
const H = 3600_000;
const PATH = `courses/${C}/materials/m1/lecture2.pdf`;

function deps(seen: string[][]) {
  return {
    store: firestoreChatStore,
    provider: {
      async *stream(_model: string, messages: { content: string }[]) {
        seen.push(messages.map((m) => m.content));
        yield { type: "delta" as const, text: "Here is the idea." };
        yield { type: "done" as const };
      },
    },
    models: DEFAULT_MODEL_MAP,
    now: () => Date.now(),
    ip: "203.0.113.1",
    emit: async () => undefined,
    signal: new AbortController().signal,
  };
}
const req = (over: Record<string, unknown> = {}) =>
  ChatRequest.parse({ courseId: C, asgId: "_study", qId: "m1", model: "claude", message: "Explain this slide", clientSessionId: "browser-study-1", page: 2, ...over });

beforeAll(async () => {
  await db.doc("users/study-u1").set({ role: "student", consent: { version: CONSENT_VERSION, accepted: true, at: 1 } });
  await db.doc(`courses/${C}`).set({ title: "Computer Architecture", term: "T", defaults: {}, labNetworks: [] });
  await db.doc(`courses/${C}/enrollments/study-u1`).set({ uid: "study-u1", role: "student", section: "P1" });
  await storage.bucket().file(PATH).save(slidesPdf("Lecture 2", [["Pipelining basics"], ["The load-use stall needs one bubble"], ["Forwarding paths"]]), { contentType: "application/pdf" });
  await db.doc(`courses/${C}/materials/m1`).set({ kind: "slides", title: "Lecture 2: Pipelining", storagePath: PATH, status: "published", order: 0 });
  await db.doc(`courses/${C}/materials/m2`).set({ kind: "slides", title: "Draft", storagePath: PATH, status: "draft", order: 1 });
});

describe("study chat", () => {
  it("sends the open page and its neighbours, caches the text, and logs the page", async () => {
    const seen: string[][] = [];
    const r = await handleChat(deps(seen), "study-u1", req());
    expect(r).toMatchObject({ ok: true, text: "Here is the idea." });
    const system = seen[0]![0]!;
    expect(system).toContain('"Lecture 2: Pipelining" (page 2 of 3 is open)');
    expect(system).toMatch(/\[Page 2, open on screen\]\nLecture 2\nThe load-use stall needs one bubble/);
    expect(system).toContain("[Page 1]");
    expect(system).toContain("[Page 3]");
    const cached = await db.doc(materialTextPath(C, "m1")).get();
    expect(cached.get("pages")).toHaveLength(3);
    expect(cached.get("readable")).toBe(true);
    if (!r.ok) return;
    const session = await db.doc(`chatSessions/${r.sessionId}`).get();
    expect(session.data()).toMatchObject({ asgId: "_study", qId: "m1", uid: "study-u1" });
    const turns = await db.collection(`chatSessions/${r.sessionId}/turns`).get();
    expect(turns.docs.map((d) => d.get("studyPage"))).toEqual([2, 2]);
  });

  it("re-reads the file only when a new one is uploaded, and caches unreadable kinds as empty", async () => {
    await db.doc(materialTextPath(C, "m1")).update({ pages: ["cached"] });
    expect(await materialText(C, "m1", PATH)).toEqual(["cached"]);
    const notes = `courses/${C}/materials/m3/notes.docx`;
    await storage.bucket().file(notes).save(Buffer.from("not a pdf"));
    expect(await materialText(C, "m3", notes)).toEqual([]);
    expect((await db.doc(materialTextPath(C, "m3")).get()).get("readable")).toBe(false);
    expect(await materialText(C, "m4", `courses/${C}/missing.pdf`)).toEqual([]);
    expect((await db.doc(materialTextPath(C, "m4")).get()).exists).toBe(false);
  });

  it("refuses a material that is not published", async () => {
    expect(await handleChat(deps([]), "study-u1", req({ qId: "m2" }))).toMatchObject({ ok: false, reasons: ["not_found"] });
  });

  it("pauses while a closed-book quiz is open, then resumes", async () => {
    const quiz = db.doc(`courses/${C}/assignments/q1`);
    await quiz.set({ title: "Quiz 1", status: "published", window: { availableFrom: Date.now() - H, dueAt: Date.now() + H }, permissions: { llmEnabled: "deny" }, maxSubmissions: 1 });
    const seen: string[][] = [];
    expect(await handleChat(deps(seen), "study-u1", req())).toMatchObject({ ok: false, reasons: ["study_paused"] });
    expect(seen).toEqual([]);
    await quiz.update({ "window.dueAt": Date.now() - 1000, "window.availableFrom": Date.now() - 2 * H });
    expect(await handleChat(deps(seen), "study-u1", req())).toMatchObject({ ok: true });
  });
});
