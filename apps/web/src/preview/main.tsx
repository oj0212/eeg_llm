/**
 * Dev-only visual harness: renders real components with sample data so
 * screens can be checked without a Firebase backend. Not part of the build.
 */
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Question, type Assignment } from "@platform/shared";
import "../styles.css";
import { applyTheme } from "../lib/theme";
applyTheme(new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light");
import { codeOf } from "../components/AnswerEditor";
import { Workspace } from "../components/Workspace";
import { emptyOutput, type OutputState } from "../components/OutputPane";
import { pythonRunner } from "../runner/pythonRunner";
import { clipboard } from "../lib/clipboard";
import { withAnswer, type Answers } from "../lib/drafts";
import { ChatPanel } from "../components/ChatPanel";
import { PermissionsEditor } from "../components/PermissionsEditor";
import { StudentPreview } from "../components/StudentPreview";
import { api, type AssignmentView, type GradingData, type StudentQuestionView } from "../lib/api";
import { AuthContext } from "../auth/AuthProvider";
import { GradingPage } from "../pages/admin/GradingPage";
import { MemoryRouter, Route, Routes } from "react-router";
import { Layout } from "../components/Layout";
import { CONSENT_VERSION } from "@platform/shared";
import type { User } from "firebase/auth";
import { inherited } from "../lib/permissionsEditor";

const q: StudentQuestionView = {
  id: "q1", type: "paragraph", title: "Pipeline hazards", points: 10, order: 0, visible: true,
  prompt: "A 5-stage MIPS pipeline executes:\n\n```\nlw  $t0, 0($s1)\nadd $t1, $t0, $t2\n```\n\n**Identify the hazard** and explain how forwarding or stalling resolves it.",
  options: null, language: null, starterCode: null, maxWords: 250, allowedModels: ["claude", "gpt", "gemini"], canChat: true, canRun: true,
  languages: ["python"], materialsVisible: { mode: "all" }, externalPaste: "log", denyReasons: [],
};

function Student() {
  const codeQ: StudentQuestionView = {
    ...q, id: "q2", type: "code", title: "Fibonacci", maxWords: null, language: "python",
    prompt: "Write `fib(n)` and print the first 10 Fibonacci numbers.", starterCode: "def fib(n):\n    pass\n",
    externalPaste: (new URLSearchParams(location.search).get("paste") as "deny" | null) ?? "log",
  };
  const view: AssignmentView = {
    assignment: { id: "a", title: "Lab 3", window: { availableFrom: 0, dueAt: Date.now() + 86_400_000, hardCloseAt: Date.now() + 86_400_000 }, phase: "open", latePenaltyPctNow: 0, latePolicy: null, maxSubmissions: null, accessMode: "anywhere", needsCode: false, canAttempt: true, denyReasons: [] },
    questions: [q, codeQ], submissions: 0, lastSubmittedAt: null, serverTime: Date.now(),
  };
  const start = new URLSearchParams(location.search).get("q") === "code" ? 1 : 0;
  const [current, setCurrent] = useState(start);
  const [answers, setAnswers] = useState<Answers>({ q1: { text: "This is a load-use data hazard: add needs $t0 in EX, but lw only produces it at the end of MEM." } });
  const [output, setOutput] = useState<OutputState>(emptyOutput);
  const [stdin, setStdin] = useState("");
  const [ready, setReady] = useState(false);
  const [pastes, setPastes] = useState<string[]>([]);
  useEffect(() => clipboard.attach(document), []);
  useEffect(() => {
    const r = pythonRunner();
    r.warmUp();
    return r.onReady(setReady);
  }, []);
  const run = async (question: StudentQuestionView) => {
    setOutput({ ...emptyOutput, status: "running" });
    const res = await pythonRunner().run(codeOf(question, answers[question.id]), stdin, (stream, text) =>
      setOutput((o) => ({ ...o, chunks: [...o.chunks, { stream, text }] })),
    );
    setOutput((o) => ({ ...o, status: res.timedOut ? "timeout" : res.ok ? "done" : "error", durationMs: res.durationMs }));
  };
  return (
    <div className={screen === "shell" ? "" : "mx-auto max-w-[1500px] p-4"}>
      <p data-testid="pastes" className="hidden">{pastes.join("|")}</p>
      <Workspace
        view={view} current={current} setCurrent={setCurrent} answers={answers} editable
        onAnswer={(id, p) => setAnswers((a) => withAnswer(a, id, p))}
        onPaste={(_q, info) => setPastes((p) => [...p, `${info.source}:${info.blocked}`])}
        onSubmitClick={() => undefined} submitDisabled={false}
        chat={(question) => (
          <ChatPanel uid="u" courseId="c" asgId="a" question={question} consentAccepted initialMessages={question.id === "q1" ? [
            { role: "user", text: "Why can't forwarding fix a load followed by a dependent add?", model: "claude" },
            { role: "assistant", model: "claude", text: "Forwarding moves a value from a **later stage's latch** back to the ALU input. For `lw`, the value only exists at the end of **MEM**, but `add` needs it at the start of **EX**, one cycle earlier.\n\nSo the pipeline must:\n1. stall `add` for one cycle, then\n2. forward from MEM/WB to EX." },
          ] : [{ role: "assistant", model: "gpt", text: "```python\ndef fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n```" }]} />
        )}
        materials={() => <p className="p-4 text-sm">Materials list</p>}
        runner={{ output, stdin, setStdin, run: (question) => void run(question), clear: () => setOutput(emptyOutput), pythonReady: ready, runsLeft: null }}
      />
    </div>
  );
}

function Builder() {
  const [perms, setPerms] = useState<Record<string, unknown>>({ llmModels: ["claude", "gemini"], llmMaxTurns: 15, accessMode: "rotating_code" });
  const T = Date.now();
  const asg: Assignment = { title: "Lab 3", status: "published", window: { availableFrom: T - 3600_000, dueAt: T + 86_400_000 }, permissions: perms, maxSubmissions: null };
  const questions = [
    { id: "q1", ...Question.parse({ type: "paragraph", title: "Pipeline hazards", prompt: "x", points: 10, order: 0 }), correctOption: null },
    { id: "q2", ...Question.parse({ type: "mcq", title: "Forwarding paths", prompt: "x", points: 2, order: 1, options: ["A", "B"], permissions: { llmEnabled: "deny" } }), correctOption: 0 },
  ];
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="rounded-lg border border-slate-200 bg-surface p-5">
        <PermissionsEditor value={perms} inheritedFrom={inherited([])} onChange={setPerms} materials={[]} levelName="Assignment" />
      </div>
      <StudentPreview assignment={asg} questions={questions} courseDefaults={{}} labNetworks={["10.20.0.0/16"]} />
    </div>
  );
}

function Grading() {
  const now = Date.now();
  const mk = (uid: string, name: string, para: string, grades: GradingData["rows"][number]["grades"], extra: Partial<GradingData["rows"][number]> = {}) => ({
    uid, name, email: `${uid}@pilani.bits-pilani.ac.in`, section: "P1", version: 1, submittedAt: now - 3600_000, late: false, latePenaltyPct: 0, auto: false,
    answers: { m1: { choice: 1 }, p1: { text: para } }, grades, released: false,
    totals: { raw: Object.values(grades).reduce((a, g) => a + g.score, 0), max: 7, gradedQuestions: Object.keys(grades).length, totalQuestions: 2, latePenaltyPct: 0, final: Object.values(grades).reduce((a, g) => a + g.score, 0), complete: Object.keys(grades).length === 2 },
    ...extra,
  });
  const auto = { score: 2, max: 2, feedback: "", auto: true, gradedBy: null, gradedAt: now, version: 1 };
  const sample: GradingData = {
    assignment: { title: "Lab 3: Pipelining", window: { dueAt: now }, gradesReleasedAt: null },
    questions: [
      { id: "m1", type: "mcq", title: "Hazard type", prompt: "Which hazard does `lw` then `add` cause?", points: 2, options: ["Structural", "Load-use data hazard", "Control"] },
      { id: "p1", type: "paragraph", title: "Forwarding", prompt: "Explain how **forwarding** and **stalling** resolve it.", points: 5, options: null },
    ],
    answerKey: { m1: 1 }, notSubmitted: 3, showNames: true,
    rows: [
      mk("u1aaaa", "Asha Rao", "The add needs $t0 in EX but lw produces it at the end of MEM, so one stall cycle is needed, then MEM/WB forwards it.", { m1: auto }),
      mk("u2bbbb", "Rohan Mehta", "Forwarding fixes it without stalls.", { m1: { ...auto, score: 0 }, p1: { score: 2, max: 5, feedback: "Forwarding alone is not enough here.", auto: false, gradedBy: "t", gradedAt: now, version: 1 } }, { late: true, latePenaltyPct: 10 }),
      mk("u3cccc", "Kavya Iyer", "A stall then forwarding.", { m1: auto, p1: { score: 4, max: 5, feedback: "", auto: false, gradedBy: "t", gradedAt: now, version: 1 } }, { version: 2 }),
    ],
  };
  api.getGradingData = (async () => ({ data: sample })) as unknown as typeof api.getGradingData;
  const auth = { session: null, loading: false, error: null, signIn: async () => undefined, signOutUser: async () => undefined, can: () => true };
  return (
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={["/admin/courses/ca/assignments/a1/grading"]}>
        <div className="mx-auto max-w-6xl p-6">
          <Routes><Route path="/admin/courses/:courseId/assignments/:asgId/grading" element={<GradingPage />} /></Routes>
        </div>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

/** The real app shell (sidebar, theme switcher) around the student workspace. */
function Shell() {
  const auth = {
    session: { user: { uid: "u" } as User, role: "student" as const, powers: [], name: "Asha Rao", courseIds: [], consent: { version: CONSENT_VERSION, accepted: true } },
    loading: false, error: null, signIn: async () => undefined, signOutUser: async () => undefined, can: () => false,
  };
  return (
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={["/courses/ca/assignments/a1"]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/courses/:courseId/assignments/:asgId" element={<Student />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

const screen = new URLSearchParams(location.search).get("screen");
createRoot(document.getElementById("root")!).render(screen === "builder" ? <Builder /> : screen === "grading" ? <Grading /> : screen === "shell" ? <Shell /> : <Student />);
