import { useState, type ReactNode } from "react";
import { Panel, PanelGroup } from "react-resizable-panels";
import { DENY_MESSAGES, type Answer } from "@platform/shared";
import type { AssignmentView, StudentQuestionView } from "../lib/api";
import { isAnswered, type Answers } from "../lib/drafts";
import type { PasteInfo } from "../editor/CodeEditor";
import { RUNNABLE, LANGUAGE_LABELS } from "../editor/languages";
import { AnswerEditor, languageOf } from "./AnswerEditor";
import { Markdown } from "./Markdown";
import { OutputPane, type OutputState } from "./OutputPane";
import { ResizeHandle, resetLayout } from "./ResizeHandle";

export interface RunnerControls {
  output: OutputState;
  stdin: string;
  setStdin: (v: string) => void;
  run: (q: StudentQuestionView) => void;
  clear: () => void;
  pythonReady: boolean;
  runsLeft: number | null;
}

interface Props {
  view: AssignmentView;
  current: number;
  setCurrent: (i: number) => void;
  answers: Answers;
  editable: boolean;
  onAnswer: (qId: string, patch: Answer) => void;
  onPaste: (q: StudentQuestionView, info: PasteInfo) => void;
  onSubmitClick: () => void;
  submitDisabled: boolean;
  chat: (q: StudentQuestionView) => ReactNode;
  materials: (q: StudentQuestionView) => ReactNode;
  runner: RunnerControls;
}

/** The student workspace: question list | question and answer (editor + output for code) | AI chat and materials. Panes resize; sizes persist per browser. */
export function Workspace({ view, current, setCurrent, answers, editable, onAnswer, onPaste, onSubmitClick, submitDisabled, chat, materials, runner }: Props) {
  const [side, setSide] = useState<"chat" | "materials">("chat");
  const q = view.questions[current];
  const answeredCount = view.questions.filter((x) => isAnswered(answers[x.id])).length;

  const prompt = q && (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold tracking-tight">{q.title || `Question ${current + 1}`}</h2>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">{q.points} points</span>
      </div>
      <Markdown>{q.prompt ?? ""}</Markdown>
      {q.type !== "code" && (
        <div className="mt-5">
          <AnswerEditor question={q} answer={answers[q.id]} disabled={!editable} onChange={(p) => onAnswer(q.id, p)} onPaste={(i) => onPaste(q, i)} />
        </div>
      )}
    </div>
  );

  const codeArea = q && q.type === "code" && (
    <PanelGroup direction="vertical" autoSaveId="workspace-code">
      <Panel defaultSize={30} minSize={10}>{prompt}</Panel>
      <ResizeHandle direction="vertical" />
      <Panel defaultSize={45} minSize={15}>
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-2 border-y border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
            <label htmlFor={`lang-${q.id}`}>Language</label>
            <select
              id={`lang-${q.id}`}
              value={languageOf(q, answers[q.id])}
              disabled={!editable || q.languages.length < 2}
              onChange={(e) => onAnswer(q.id, { language: e.target.value as Answer["language"] })}
              className="rounded-md border border-slate-300 bg-surface px-2 py-0.5"
            >
              {q.languages.map((l) => <option key={l} value={l}>{LANGUAGE_LABELS[l]}</option>)}
            </select>
            {q.externalPaste === "deny" && <span className="ml-auto text-slate-400">Pasting from outside the platform is turned off</span>}
          </div>
          <div className="min-h-0 flex-1">
            <AnswerEditor question={q} answer={answers[q.id]} disabled={!editable} onChange={(p) => onAnswer(q.id, p)} onPaste={(i) => onPaste(q, i)} onRun={() => runner.run(q)} />
          </div>
        </div>
      </Panel>
      <ResizeHandle direction="vertical" />
      <Panel defaultSize={25} minSize={10}>
        <OutputPane
          state={runner.output}
          stdin={runner.stdin}
          onStdin={runner.setStdin}
          onRun={() => runner.run(q)}
          onClear={runner.clear}
          canRun={q.canRun && editable}
          runnable={RUNNABLE.has(languageOf(q, answers[q.id]))}
          pythonReady={runner.pythonReady}
          runsLeft={runner.runsLeft}
        />
      </Panel>
    </PanelGroup>
  );

  return (
    <div className="h-[calc(100dvh-8.5rem)] min-h-[32rem] overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm">
      <PanelGroup direction="horizontal" autoSaveId="workspace-main">
        <Panel defaultSize={14} minSize={8} collapsible collapsedSize={0}>
          <nav aria-label="Questions" className="flex h-full flex-col gap-0.5 overflow-y-auto bg-slate-50 p-2">
            {view.questions.map((x, i) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setCurrent(i)}
                aria-current={i === current ? "step" : undefined}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${i === current ? "bg-surface font-medium text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-slate-100 hover:text-ink"}`}
              >
                <span className="truncate">{x.title || `Question ${i + 1}`}</span>
                {isAnswered(answers[x.id]) && <span aria-label="answered" className="h-2 w-2 shrink-0 rounded-full bg-teal-600" />}
              </button>
            ))}
            <div className="mt-auto space-y-2 pt-4">
              <p className="text-xs text-slate-500">
                {answeredCount} of {view.questions.length} answered · {view.submissions} submission{view.submissions === 1 ? "" : "s"}
                {view.assignment.maxSubmissions !== null && ` of ${view.assignment.maxSubmissions}`}
              </p>
              <button type="button" disabled={submitDisabled} onClick={onSubmitClick} className="w-full rounded-lg bg-teal-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-40">
                {view.submissions > 0 ? "Resubmit" : "Submit"}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetLayout();
                  location.reload();
                }}
                className="w-full rounded-lg px-3 py-1 text-xs text-slate-500 hover:bg-slate-100"
              >
                Reset layout
              </button>
            </div>
          </nav>
        </Panel>
        <ResizeHandle direction="horizontal" />
        <Panel defaultSize={50} minSize={25}>
          {!q ? (
            <p className="p-5 text-sm text-slate-500">This assignment has no questions yet.</p>
          ) : !q.visible ? (
            <p className="p-5 text-sm text-slate-600">{q.denyReasons[0] ? DENY_MESSAGES[q.denyReasons[0]] : "Not available."}</p>
          ) : q.type === "code" ? (
            codeArea
          ) : (
            prompt
          )}
        </Panel>
        <ResizeHandle direction="horizontal" />
        <Panel defaultSize={36} minSize={18} collapsible collapsedSize={0}>
          <div className="flex h-full flex-col">
            <div role="tablist" className="m-2 mb-0 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm">
              {(["chat", "materials"] as const).map((t) => (
                <button key={t} role="tab" aria-selected={side === t} type="button" onClick={() => setSide(t)} className={`rounded-md px-3 py-1.5 ${side === t ? "bg-surface font-medium text-ink shadow-sm" : "text-slate-500 hover:text-ink"}`}>
                  {t === "chat" ? "AI assistant" : "Materials"}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">{q?.visible ? (side === "chat" ? chat(q) : materials(q)) : null}</div>
          </div>
        </Panel>
      </PanelGroup>
    </div>
  );
}
