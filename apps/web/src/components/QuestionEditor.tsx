import { useState, type FormEvent } from "react";
import { LANGUAGES, Question, type Language, type PermissionOverrides, type ResolvedPermissions } from "@platform/shared";
import type { EditableQuestion } from "../lib/api";
import { Markdown } from "./Markdown";
import { PermissionsEditor } from "./PermissionsEditor";

interface Props {
  initial: EditableQuestion | null;
  order: number;
  inheritedFrom: ResolvedPermissions;
  materials: { id: string; title: string }[];
  onSave: (question: Question, correctOption: number | undefined) => Promise<void>;
  onCancel: () => void;
}

export function QuestionEditor({ initial, order, inheritedFrom, materials, onSave, onCancel }: Props) {
  const [type, setType] = useState<Question["type"]>(initial?.type ?? "paragraph");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [points, setPoints] = useState(String(initial?.points ?? 5));
  const [options, setOptions] = useState<string[]>(initial?.options ?? ["", ""]);
  const [correct, setCorrect] = useState<number | null>(initial?.correctOption ?? null);
  const [language, setLanguage] = useState<Language>(initial?.language ?? "python");
  const [starterCode, setStarterCode] = useState(initial?.starterCode ?? "");
  const [maxWords, setMaxWords] = useState(initial?.maxWords ? String(initial.maxWords) : "");
  const [permissions, setPermissions] = useState<PermissionOverrides>(initial?.permissions ?? {});
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = Question.safeParse({
      type,
      title,
      prompt,
      points: Number(points),
      order: initial?.order ?? order,
      permissions,
      ...(type === "mcq" ? { options: options.map((o) => o.trim()) } : {}),
      ...(type === "code" ? { language, ...(starterCode ? { starterCode } : {}) } : {}),
      ...(type === "paragraph" && maxWords.trim() ? { maxWords: Number(maxWords) } : {}),
    });
    if (!parsed.success) {
      const i = parsed.error.issues[0]!;
      setError(i.path[0] === "prompt" ? "Write the question." : i.path[0] === "options" ? "Every option needs text (at least two)." : `${i.path.join(".")}: ${i.message}`);
      return;
    }
    if (type === "mcq" && (correct === null || correct >= options.length)) {
      setError("Mark the correct option.");
      return;
    }
    setBusy(true);
    try {
      await onSave(parsed.data, type === "mcq" ? correct! : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-lg border border-teal-600/40 bg-surface p-5">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr_6rem]">
        <label className="text-sm">Type
          <select value={type} onChange={(e) => setType(e.target.value as Question["type"])} disabled={initial !== null} className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-2 py-2">
            <option value="paragraph">Paragraph</option>
            <option value="code">Code</option>
            <option value="mcq">Multiple choice</option>
          </select>
        </label>
        <label className="text-sm">Title (optional)
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="text-sm">Points
          <input value={points} onChange={(e) => setPoints(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-sm">
          <span>Question (Markdown)</span>
          <button type="button" onClick={() => setPreview((p) => !p)} className="text-xs text-teal-600 hover:underline">{preview ? "Edit" : "Preview"}</button>
        </div>
        {preview ? (
          <div className="min-h-32 rounded-md border border-slate-200 p-3"><Markdown>{prompt || "*Nothing yet*"}</Markdown></div>
        ) : (
          <textarea aria-label="Question text" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={8} className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
        )}
      </div>

      {type === "mcq" && (
        <fieldset className="space-y-2">
          <legend className="text-sm">Options (select the correct one)</legend>
          {options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="correct" aria-label={`Option ${i + 1} is correct`} checked={correct === i} onChange={() => setCorrect(i)} />
              <input aria-label={`Option ${i + 1}`} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
              <button
                type="button"
                disabled={options.length <= 2}
                onClick={() => {
                  setOptions(options.filter((_, j) => j !== i));
                  setCorrect(correct === null ? null : correct === i ? null : correct > i ? correct - 1 : correct);
                }}
                className="text-xs text-brick-600 disabled:opacity-30"
              >
                Remove
              </button>
            </div>
          ))}
          {options.length < 10 && (
            <button type="button" onClick={() => setOptions([...options, ""])} className="text-sm text-teal-600 hover:underline">Add option</button>
          )}
        </fieldset>
      )}

      {type === "code" && (
        <div className="grid gap-3">
          <label className="text-sm">Language of the starter code
            <select value={language} onChange={(e) => setLanguage(e.target.value as Language)} className="mt-1 block rounded-md border border-slate-300 bg-surface px-2 py-2">
              {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="text-sm">Starter code (optional)
            <textarea value={starterCode} onChange={(e) => setStarterCode(e.target.value)} rows={6} spellCheck={false} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
          </label>
        </div>
      )}

      {type === "paragraph" && (
        <label className="block text-sm">Word limit (optional)
          <input value={maxWords} onChange={(e) => setMaxWords(e.target.value)} inputMode="numeric" className="mt-1 w-32 rounded-md border border-slate-300 px-3 py-2" />
        </label>
      )}

      <details className="rounded-md border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-medium text-navy-900">Question permissions ({Object.keys(permissions).length} overridden)</summary>
        <div className="mt-3">
          <PermissionsEditor value={permissions} inheritedFrom={inheritedFrom} onChange={setPermissions} materials={materials} levelName="Question" />
        </div>
      </details>

      {error && <p role="alert" className="text-sm text-brick-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
        <button disabled={busy} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-50">Save question</button>
      </div>
    </form>
  );
}
