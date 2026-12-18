import type { Answer, Language } from "@platform/shared";
import type { StudentQuestionView } from "../lib/api";
import { wordCount } from "../lib/drafts";

const LANGUAGE_LABELS: Record<Language, string> = { python: "Python", javascript: "JavaScript", c: "C", cpp: "C++", java: "Java" };

interface Props {
  question: StudentQuestionView;
  answer: Answer | undefined;
  disabled: boolean;
  onChange: (patch: Answer) => void;
}

export function AnswerEditor({ question: q, answer, disabled, onChange }: Props) {
  if (q.type === "mcq") {
    return (
      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="sr-only">Choose one answer</legend>
        {(q.options ?? []).map((opt, i) => (
          <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 text-sm ${answer?.choice === i ? "border-teal-600 bg-teal-50" : "border-slate-200 bg-white"}`}>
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
      <div>
        <textarea
          aria-label="Your answer"
          value={answer?.text ?? ""}
          disabled={disabled}
          onChange={(e) => onChange({ text: e.target.value })}
          rows={14}
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed"
        />
        <p className={`mt-1 text-right text-xs ${over ? "text-brick-600" : "text-slate-500"}`}>
          {words} words{q.maxWords !== null && ` / ${q.maxWords}`}
          {over && " (over the limit)"}
        </p>
      </div>
    );
  }

  // Code. Phase 3 replaces this textarea with the Monaco editor and runner.
  const language = answer?.language ?? q.language ?? q.languages[0]!;
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <label className="text-xs text-slate-600" htmlFor={`lang-${q.id}`}>Language</label>
        <select
          id={`lang-${q.id}`}
          value={language}
          disabled={disabled || q.languages.length < 2}
          onChange={(e) => onChange({ language: e.target.value as Language })}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          {q.languages.map((l) => (
            <option key={l} value={l}>{LANGUAGE_LABELS[l]}</option>
          ))}
        </select>
      </div>
      <textarea
        aria-label="Your code"
        value={answer?.code ?? q.starterCode ?? ""}
        disabled={disabled}
        spellCheck={false}
        onChange={(e) => onChange({ code: e.target.value, language })}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: s, selectionEnd: end, value } = el;
            const next = value.slice(0, s) + "    " + value.slice(end);
            onChange({ code: next, language });
            requestAnimationFrame(() => el.setSelectionRange(s + 4, s + 4));
          }
        }}
        rows={18}
        className="w-full rounded-md border border-slate-300 bg-navy-900 px-3 py-2 font-mono text-sm text-slate-100"
      />
    </div>
  );
}
