/**
 * Dev-only visual harness: renders real components with sample data so
 * screens can be checked without a Firebase backend. Not part of the build.
 */
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Question, type Assignment } from "@platform/shared";
import "../styles.css";
import { AnswerEditor } from "../components/AnswerEditor";
import { ChatPanel } from "../components/ChatPanel";
import { Markdown } from "../components/Markdown";
import { PermissionsEditor } from "../components/PermissionsEditor";
import { StudentPreview } from "../components/StudentPreview";
import type { StudentQuestionView } from "../lib/api";
import { inherited } from "../lib/permissionsEditor";

const q: StudentQuestionView = {
  id: "q1", type: "paragraph", title: "Pipeline hazards", points: 10, order: 0, visible: true,
  prompt: "A 5-stage MIPS pipeline executes:\n\n```\nlw  $t0, 0($s1)\nadd $t1, $t0, $t2\n```\n\n**Identify the hazard** and explain how forwarding or stalling resolves it.",
  options: null, language: null, starterCode: null, maxWords: 250, allowedModels: ["claude", "gpt", "gemini"], canChat: true, canRun: true,
  languages: ["python"], materialsVisible: { mode: "all" }, externalPaste: "log", denyReasons: [],
};

function Student() {
  const [answer, setAnswer] = useState({ text: "This is a load-use data hazard: add needs $t0 in EX, but lw only produces it at the end of MEM." });
  return (
    <div className="mx-auto max-w-7xl p-6">
      <div className="mb-4 flex items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold text-navy-900">Lab 3: Pipelining</h1>
        <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-600">Open</span>
        <span className="text-sm text-slate-600">Due Fri 22 Jan, 23:59</span>
        <span className="text-xs text-slate-500">Draft saved</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,26rem)]">
        <nav className="space-y-1">
          {["Pipeline hazards", "Forwarding paths", "CPI calculation"].map((t, i) => (
            <button key={t} className={`flex w-full justify-between rounded-md px-3 py-2 text-left text-sm ${i === 0 ? "bg-navy-900 text-white" : "bg-white text-slate-700"}`}>
              <span>{t}</span>{i === 0 && <span className="text-teal-50">●</span>}
            </button>
          ))}
          <div className="pt-4"><p className="mb-2 text-xs text-slate-500">1 of 3 answered · 0 submissions</p>
            <button className="w-full rounded-md bg-teal-600 px-3 py-2 text-sm font-semibold text-white">Submit</button></div>
        </nav>
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4 flex justify-between"><h2 className="font-semibold text-navy-900">Pipeline hazards</h2><span className="text-xs text-slate-500">10 points</span></div>
          <div className="mb-5"><Markdown>{q.prompt!}</Markdown></div>
          <AnswerEditor question={q} answer={answer} disabled={false} onChange={(p) => setAnswer({ ...answer, ...p } as typeof answer)} />
        </section>
        <ChatPanel uid="u" courseId="c" asgId="a" question={q} consentAccepted initialMessages={[
          { role: "user", text: "Why can't forwarding fix a load followed by a dependent add?", model: "claude" },
          { role: "assistant", model: "claude", text: "Forwarding moves a value from a **later stage's latch** back to the ALU input. For `lw`, the value only exists at the end of **MEM**, but `add` needs it at the start of **EX**, one cycle earlier.\n\nSo the pipeline must:\n1. stall `add` for one cycle, then\n2. forward from MEM/WB to EX." },
          { role: "note", text: "Not sent: AI turns for this question are used up." },
        ]} />
      </div>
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
