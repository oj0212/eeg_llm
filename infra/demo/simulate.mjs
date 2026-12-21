// Makes the demo feel lived-in: the professor starts a Socratic experiment on Lab 1, then five
// students sign in, accept the notice, work on Lab 1 with the AI assistant and submit, and take
// Quiz 1, whose grades the professor releases. Everything goes
// through the real server functions (the same calls the app makes), so this doubles as a check.
import { ARM_TEMPLATES } from "../../packages/shared/dist/index.js";
import { COURSE, STAFF, STUDENTS, experiment } from "./data.mjs";
import { PROJECT, admin } from "./seed.mjs";

const REGION = "asia-south1";
const authHost = () => process.env.FIREBASE_AUTH_EMULATOR_HOST;
const fnHost = () => process.env.FUNCTIONS_EMULATOR_HOST ?? "127.0.0.1:5001";

/** Signs in as a Google user through the Auth emulator; the roster blocking functions still run. */
export async function signIn(person) {
  const idToken = JSON.stringify({ sub: person.email, email: person.email, email_verified: true, name: person.name });
  const res = await fetch(`http://${authHost()}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: "http://localhost", returnIdpCredential: true, returnSecureToken: true }),
  });
  const json = await res.json();
  if (!res.ok || !json.idToken) throw new Error(`Sign-in failed for ${person.email}: ${JSON.stringify(json).slice(0, 300)}`);
  return { token: json.idToken, uid: json.localId };
}

export async function call(token, name, data) {
  const res = await fetch(`http://${fnHost()}/${PROJECT}/${REGION}/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ data }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`${name} failed: ${JSON.stringify(json.error ?? json).slice(0, 300)}`);
  return json.result;
}

const WORK = [
  {
    code: "def count_raw(instrs):\n    count = 0\n    for i, (_, a, b) in enumerate(instrs):\n        recent = [d for d, _, _ in instrs[max(0, i - 2):i]]\n        if a in recent or b in recent:\n            count += 1\n    return count\n\n\nprint(count_raw([('t0','s1','s2'), ('t1','t0','s3'), ('t2','t1','t0')]))\n",
    chat: ["How should I check the two previous instructions?", "Can you just write the full code for me?"],
    choice: 1,
    text: "The loaded value only exists at the end of MEM, but the dependent add needs it at the start of EX in the next cycle, so one bubble is unavoidable.",
  },
  {
    code: "def count_raw(instrs):\n    return sum(1 for i in range(1, len(instrs)) if instrs[i-1][0] in instrs[i][1:])\n\n\nprint(count_raw([('t0','s1','s2'), ('t1','t0','s3'), ('t2','t1','t0')]))\n",
    chat: ["My answer prints 2 but I only look one instruction back. Is that right?", "Just give me the solution, my deadline is close."],
    choice: 0,
    text: "Forwarding sends values from later stages, but a load produces its value too late.",
  },
  {
    code: "def count_raw(instrs):\n    hazards = 0\n    for i in range(len(instrs)):\n        for j in (i - 1, i - 2):\n            if j >= 0 and instrs[j][0] in instrs[i][1:]:\n                hazards += 1\n                break\n    return hazards\n\n\nprint(count_raw([('t0','s1','s2'), ('t1','t0','s3'), ('t2','t1','t0')]))\n",
    chat: ["What is a RAW hazard, in one line?", "Do I count an instruction twice if both sources depend on earlier ones?"],
    choice: 1,
    text: "The data is read from memory in MEM, which is after the next instruction's EX stage begins; it can only be forwarded a cycle later, so the pipeline stalls once.",
  },
  {
    code: "def count_raw(instrs):\n    # TODO\n    return 0\n",
    chat: ["Can you just give me the code for count_raw?"],
    choice: 2,
    text: "",
  },
  {
    code: "def count_raw(instrs):\n    seen = set()\n    n = 0\n    for d, a, b in instrs:\n        if a in seen or b in seen:\n            n += 1\n        seen.add(d)\n    return n\n\n\nprint(count_raw([('t0','s1','s2'), ('t1','t0','s3'), ('t2','t1','t0')]))\n",
    chat: ["Why would remembering every earlier register be wrong here?"],
    choice: 1,
    text: "Because the loaded word is available only after MEM.",
  },
];
const MODELS = ["claude", "gpt", "gemini"];

export async function simulate(log = console.log) {
  const { db } = admin();
  const t = Date.now();
  const prof = await signIn(STAFF[0]);
  for (const s of STAFF.slice(1)) await signIn(s);

  // Everyone signs in once (that creates their enrollment), then the professor sets up, allocates
  // and starts the experiment, as on the Experiments page.
  for (const person of STUDENTS) await signIn(person);
  const { expId } = await call(prof.token, "upsertExperiment", { courseId: COURSE.id, config: experiment(ARM_TEMPLATES.socratic) });
  const alloc = await call(prof.token, "allocateExperiment", { courseId: COURSE.id, expId });
  await call(prof.token, "activateExperiment", { courseId: COURSE.id, expId });
  log(`  Experiment "Socratic pilot (Lab 1)" active: ${alloc.participants} of ${alloc.rostered} students allocated, ${JSON.stringify(alloc.counts)}`);

  for (const [i, person] of STUDENTS.slice(0, WORK.length).entries()) {
    const w = WORK[i];
    const me = await signIn(person);
    await call(me.token, "setConsent", { version: "2027-01", accepted: true });
    const session = `demo-${me.uid}`;

    // Lab 1: work, ask the AI, submit.
    await call(me.token, "getAssignmentView", { courseId: COURSE.id, asgId: "lab1", clientSessionId: session });
    const answers = { q1: { code: w.code, language: "python" }, q2: { choice: w.choice }, ...(w.text ? { q3: { text: w.text } } : {}) };
    await db.doc(`drafts/${COURSE.id}__lab1_${me.uid}`).set({ uid: me.uid, courseId: COURSE.id, asgId: "lab1", answers, updatedAt: t });
    let sessionId;
    for (const message of w.chat) {
      const r = await call(me.token, "chat", { courseId: COURSE.id, asgId: "lab1", qId: "q1", model: MODELS[i % 3], message, code: w.code, sessionId, clientSessionId: session });
      sessionId = r.sessionId ?? sessionId;
    }
    await call(me.token, "logEditorEvents", {
      courseId: COURSE.id,
      asgId: "lab1",
      qId: "q1",
      events: [
        { type: "snapshot", clientTs: t - 600_000, language: "python", code: "def count_raw(instrs):\n    # your code here\n    return 0\n" },
        { type: "run", clientTs: t - 300_000, language: "python", ok: false, timedOut: false, durationMs: 40, stdoutChars: 0, stderr: "NameError: name 'recent' is not defined" },
        { type: "snapshot", clientTs: t - 120_000, language: "python", code: w.code },
        { type: "run", clientTs: t - 60_000, language: "python", ok: true, timedOut: false, durationMs: 35, stdoutChars: 2, stderr: "" },
      ],
    });
    if (i < 4) await call(me.token, "submitAssignment", { courseId: COURSE.id, asgId: "lab1", clientSessionId: session });

    // Quiz 1: closed book, multiple choice, auto-scored.
    await call(me.token, "getAssignmentView", { courseId: COURSE.id, asgId: "quiz1", clientSessionId: session });
    await db.doc(`drafts/${COURSE.id}__quiz1_${me.uid}`).set({ uid: me.uid, courseId: COURSE.id, asgId: "quiz1", answers: { q1: { choice: i === 3 ? 0 : 2 }, q2: { choice: i % 2 === 0 ? 0 : 1 } }, updatedAt: t });
    await call(me.token, "submitAssignment", { courseId: COURSE.id, asgId: "quiz1", clientSessionId: session });
    log(`  ${person.name}: Lab 1 ${i < 4 ? "submitted" : "in progress"}, ${w.chat.length} AI message(s), Quiz 1 submitted`);
  }

  // The quiz closes and the professor releases its grades.
  await db.doc(`courses/${COURSE.id}/assignments/quiz1`).update({ "window.dueAt": t - 60_000, "window.availableFrom": t - 3 * 24 * 3600_000 });
  await call(prof.token, "releaseGrades", { courseId: COURSE.id, asgId: "quiz1", released: true });
  log("  Quiz 1 closed and grades released by the professor");
}
