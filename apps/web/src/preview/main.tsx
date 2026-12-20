/**
 * Dev-only visual harness: renders real components with sample data so
 * screens can be checked without a Firebase backend. Not part of the build.
 */
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Question, type Assignment } from "@platform/shared";
import "../styles.css";
import { codeOf } from "../components/AnswerEditor";
import { Workspace } from "../components/Workspace";
import { emptyOutput, type OutputState } from "../components/OutputPane";
import { pythonRunner } from "../runner/pythonRunner";
import { clipboard } from "../lib/clipboard";
import { withAnswer, type Answers } from "../lib/drafts";
import { ChatPanel } from "../components/ChatPanel";
import { PermissionsEditor } from "../components/PermissionsEditor";
import { StudentPreview } from "../components/StudentPreview";
import type { AssignmentView, StudentQuestionView } from "../lib/api";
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
    <div className="mx-auto max-w-[1500px] p-4">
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
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <PermissionsEditor value={perms} inheritedFrom={inherited([])} onChange={setPerms} materials={[]} levelName="Assignment" />
      </div>
      <StudentPreview assignment={asg} questions={questions} courseDefaults={{}} labNetworks={["10.20.0.0/16"]} />
    </div>
  );
}

const screen = new URLSearchParams(location.search).get("screen");
createRoot(document.getElementById("root")!).render(screen === "builder" ? <Builder /> : <Student />);
