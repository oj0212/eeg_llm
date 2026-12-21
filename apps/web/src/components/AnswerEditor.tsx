import { lazy, Suspense } from "react";
import type { Answer, Language } from "@platform/shared";
import type { StudentQuestionView } from "../lib/api";
import { wordCount } from "../lib/drafts";
import { clipboard } from "../lib/clipboard";
import type { PasteInfo } from "../editor/CodeEditor";

const CodeEditor = lazy(() => import("../editor/CodeEditor"));

interface Props {
  question: StudentQuestionView;
  answer: Answer | undefined;
  disabled: boolean;
  onChange: (patch: Answer) => void;
  onPaste: (info: PasteInfo) => void;
  onRun?: () => void;
}

export function codeOf(q: StudentQuestionView, a: Answer | undefined): string {
  return a?.code ?? q.starterCode ?? "";
}

export function languageOf(q: StudentQuestionView, a: Answer | undefined): Language {
  return a?.language ?? q.language ?? q.languages[0]!;
}

export function AnswerEditor({ question: q, answer, disabled, onChange, onPaste, onRun }: Props) {
  if (q.type === "mcq") {
    return (
      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="sr-only">Choose one answer</legend>
        {(q.options ?? []).map((opt, i) => (
          <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 text-sm ${answer?.choice === i ? "border-teal-600 bg-teal-50" : "border-slate-200 bg-surface"}`}>
            <input type="radio" name={`q-${q.id}`} checked={answer?.choice === i} onChange={() => onChange({ choice: i })} className="mt-0.5" />
            <span>{opt}</span>
          </label>
        ))}
      </fieldset>
    );
  }

  if (q.type === "paragraph") {
    const words = wordCount(answer?.text ?? "");
    const over = q.maxWords !== null && words > q.maxWords;
    return (
      <div className="flex h-full flex-col">
        <textarea
          aria-label="Your answer"
          value={answer?.text ?? ""}
          disabled={disabled}
          onChange={(e) => onChange({ text: e.target.value })}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text/plain");
            if (!text) return;
            const source = clipboard.isInternal(text) ? "internal" : "external";
            const blocked = source === "external" && q.externalPaste === "deny";
            if (blocked) e.preventDefault();
            onPaste({ text, source, blocked });
          }}
          className="min-h-[14rem] w-full flex-1 resize-none rounded-md border border-slate-300 bg-surface px-3 py-2 text-sm leading-relaxed"
        />
        <p className={`mt-1 text-right text-xs ${over ? "text-brick-600" : "text-slate-500"}`}>
          {words} words{q.maxWords !== null && ` / ${q.maxWords}`}
          {over && " (over the limit)"}
        </p>
      </div>
    );
  }

  return (
    <Suspense fallback={<p className="p-4 text-sm text-slate-400">Loading editor…</p>}>
      <CodeEditor
        value={codeOf(q, answer)}
        language={languageOf(q, answer)}
        readOnly={disabled}
        pasteRule={q.externalPaste}
        onChange={(code) => onChange({ code, language: languageOf(q, answer) })}
        onPaste={onPaste}
        onRun={onRun}
      />
    </Suspense>
  );
}
