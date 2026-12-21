// k6 scenario: a lab of N students starting together and working for ~20 minutes, compressed.
//   k6 run -e PROJECT=my-staging -e REGION=asia-south1 infra/load/lab-session.js
// Prerequisite: node infra/load/seed.mjs (writes tokens.json), and the chat function pointed at the mock model server.
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

const seed = JSON.parse(open("./tokens.json"));
const PROJECT = __ENV.PROJECT || seed.project;
const REGION = __ENV.REGION || "asia-south1";
const BASE = `https://${REGION}-${PROJECT}.cloudfunctions.net`;
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const { courseId, asgId, qId } = seed;

const chatTime = new Trend("chat_total_ms", true);

export const options = {
  scenarios: {
    lab: {
      executor: "ramping-vus",
      startVUs: 0,
      // Everyone arrives within two minutes of the lab opening, then works.
      stages: [
        { duration: "2m", target: seed.users.length },
        { duration: "8m", target: seed.users.length },
        { duration: "1m", target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{fn:getAssignmentView}": ["p(95)<1500"],
    "http_req_duration{fn:startRun}": ["p(95)<800"],
    "http_req_duration{fn:logEditorEvents}": ["p(95)<800"],
    "http_req_duration{fn:draft}": ["p(95)<800"],
    chat_total_ms: ["p(95)<20000"],
  },
};

function callable(name, token, data, extra = {}) {
  return http.post(`${BASE}/${name}`, JSON.stringify({ data }), {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(extra.headers || {}) },
    tags: { fn: name },
    timeout: "60s",
  });
}

function saveDraft(user, code) {
  const id = `${courseId}__${asgId}_${user.uid}`;
  const body = {
    fields: {
      uid: { stringValue: user.uid },
      courseId: { stringValue: courseId },
      asgId: { stringValue: asgId },
      updatedAt: { integerValue: String(Date.now()) },
      answers: { mapValue: { fields: { [qId]: { mapValue: { fields: { code: { stringValue: code }, language: { stringValue: "python" } } } } } } },
    },
  };
  return http.patch(`${FIRESTORE}/drafts/${id}`, JSON.stringify(body), {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.idToken}` },
    tags: { fn: "draft" },
  });
}

export default function () {
  const user = seed.users[(__VU - 1) % seed.users.length];
  const clientSessionId = `k6-${user.uid}-${__ITER}`;
  const ctx = { courseId, asgId, qId };

  const view = callable("getAssignmentView", user.idToken, { courseId, asgId, clientSessionId });
  check(view, { "view 200": (r) => r.status === 200 });
  sleep(Math.random() * 10);

  let code = "def count_raw(instrs):\n    hazards = 0\n";
  for (let step = 0; step < 4; step++) {
    code += `    # step ${step}\n`;
    check(saveDraft(user, code), { "draft saved": (r) => r.status === 200 });
    const run = callable("startRun", user.idToken, { ...ctx, language: "python", clientSessionId });
    check(run, { "run 200": (r) => r.status === 200 });
    const events = callable("logEditorEvents", user.idToken, {
      ...ctx,
      events: [
        { type: "snapshot", clientTs: Date.now(), language: "python", code },
        { type: "run", clientTs: Date.now(), language: "python", ok: step > 1, timedOut: false, durationMs: 120, stdoutChars: 10, stderr: step > 1 ? "" : "NameError" },
      ],
    });
    check(events, { "events 200": (r) => r.status === 200 });

    if (step % 2 === 0) {
      const started = Date.now();
      const chat = callable("chat", user.idToken, { ...ctx, model: "claude", message: `Why does my hazard count fail at step ${step}?`, code, clientSessionId }, { headers: { Accept: "text/event-stream" } });
      chatTime.add(Date.now() - started);
      check(chat, { "chat 200": (r) => r.status === 200, "chat answered": (r) => /"result"/.test(r.body || "") });
    }
    sleep(20 + Math.random() * 40);
  }

  const submit = callable("submitAssignment", user.idToken, { courseId, asgId, clientSessionId });
  check(submit, { "submit 200": (r) => r.status === 200 });
  sleep(30);
}
