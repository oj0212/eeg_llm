import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { Markdown } from "../../components/Markdown";
import { api, type GradingData, type GradingRow } from "../../lib/api";
import { friendlyError } from "../../lib/errors";
import { gradeState, gradebookCsv, nextUngraded, parseScore, studentLabel } from "../../lib/grading";
import { Skeleton } from "../../components/Skeleton";

const STATE_STYLE = {
  ungraded: "bg-slate-100 text-slate-600",
  graded: "bg-teal-50 text-teal-600",
  auto: "bg-navy-50 text-navy-700",
  regrade: "bg-amber-50 text-amber-700",
} as const;

export function GradingPage() {
  const { courseId = "", asgId = "" } = useParams();
  const { can } = useAuth();
  const [data, setData] = useState<GradingData | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [rowIndex, setRowIndex] = useState(0);
  const [blind, setBlind] = useState(true);
  const [view, setView] = useState<"queue" | "gradebook">("queue");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData((await api.getGradingData({ courseId, asgId })).data);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [courseId, asgId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function release(released: boolean) {
    if (!data) return;
    const pending = data.rows.reduce(
      (n, r) => n + data.questions.filter((q) => ["ungraded", "regrade"].includes(gradeState(r, q.id))).length,
      0,
    );
    const warning = pending > 0 ? ` ${pending} answer${pending === 1 ? " still needs" : "s still need"} grading or regrading.` : "";
    const msg = released
      ? `Release grades to ${data.rows.length} students? They will be notified.${warning}`
      : "Withdraw released grades? Students will no longer see them.";
    if (!window.confirm(msg)) return;
    try {
      await api.releaseGrades({ courseId, asgId, released });
      await load();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  function download() {
    if (!data) return;
    const blob = new Blob([gradebookCsv(data, blind)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${data.assignment.title.replace(/\W+/g, "_")}_gradebook.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (!data) return error ? <ErrorBanner message={error} /> : <Skeleton lines={3} />;
  const q = data.questions[qIndex];
  const row = data.rows[rowIndex];
  const ungradedCount = q ? data.rows.filter((r) => ["ungraded", "regrade"].includes(gradeState(r, q.id))).length : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={`Grading: ${data.assignment.title}`} subtitle={`${data.rows.length} submitted · ${data.notSubmitted} not submitted · ${data.assignment.gradesReleasedAt ? `released ${new Date(data.assignment.gradesReleasedAt).toLocaleString()}` : "not released"}`} />
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/admin/courses/${courseId}/assignments/${asgId}`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Edit assignment</Link>
          {data.showNames && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} /> Blind grading
            </label>
          )}
          <button type="button" onClick={download} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Download CSV</button>
          {can("release_grades") &&
            (data.assignment.gradesReleasedAt ? (
              <button type="button" onClick={() => void release(false)} className="rounded-md border border-brick-600 px-3 py-1.5 text-sm text-brick-600">Withdraw grades</button>
            ) : (
              <button type="button" onClick={() => void release(true)} className="rounded-md bg-ink hover:bg-ink/85 px-3 py-1.5 text-sm font-semibold text-canvas">Release grades</button>
            ))}
        </div>
      </div>
      <ErrorBanner message={error} />
      <div role="tablist" className="flex gap-1 border-b border-slate-200">
        {(["queue", "gradebook"] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} type="button" onClick={() => setView(v)} className={`px-4 py-2 text-sm ${view === v ? "border-b-2 border-teal-600 font-medium text-navy-900" : "text-slate-500"}`}>
            {v === "queue" ? "Grade by question" : "Gradebook"}
          </button>
        ))}
      </div>

      {view === "gradebook" ? (
        <Gradebook data={data} blind={blind} />
      ) : data.rows.length === 0 || !q ? (
        <p className="text-sm text-slate-500">No submissions yet.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
          <aside className="space-y-3">
            <label className="block text-sm">Question
              <select value={qIndex} onChange={(e) => { setQIndex(Number(e.target.value)); setRowIndex(0); }} className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-2 py-1.5">
                {data.questions.map((x, i) => <option key={x.id} value={i}>{i + 1}. {x.title || x.type} ({x.points} pts)</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-500">{ungradedCount} need grading on this question</p>
            <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
              {data.rows.map((r, i) => {
                const s = gradeState(r, q.id);
                return (
                  <li key={r.uid}>
                    <button type="button" onClick={() => setRowIndex(i)} className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-sm ${i === rowIndex ? "bg-teal-50 font-medium text-ink ring-1 ring-inset ring-teal-600/40" : "bg-surface hover:bg-slate-100"}`}>
                      <span className="truncate">{studentLabel(r, blind)}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs ${STATE_STYLE[s]}`}>{s}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
          {row && (
            <GradeCard
              key={`${row.uid}-${q.id}`}
              data={data}
              row={row}
              qIndex={qIndex}
              blind={blind}
              onSaved={async () => {
                await load();
                const next = nextUngraded(data.rows, q.id, rowIndex);
                if (next !== null) setRowIndex(next);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function GradeCard({ data, row, qIndex, blind, onSaved }: { data: GradingData; row: GradingRow; qIndex: number; blind: boolean; onSaved: () => Promise<void> }) {
  const { courseId = "", asgId = "" } = useParams();
  const q = data.questions[qIndex]!;
  const existing = row.grades[q.id];
  const [score, setScore] = useState(existing ? String(existing.score) : "");
  const [feedback, setFeedback] = useState(existing?.feedback ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const answer = row.answers[q.id];

  async function save() {
    const parsed = parseScore(score, q.points);
    if (typeof parsed === "string") return setError(parsed);
    setBusy(true);
    setError(null);
    try {
      await api.gradeAnswer({ courseId, asgId, uid: row.uid, qId: q.id, score: parsed, feedback });
      await onSaved();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-surface p-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-semibold text-navy-900">{studentLabel(row, blind)}</span>
        {!blind && row.section && <span className="text-slate-500">{row.section}</span>}
        <span className="text-slate-500">version {row.version} · {new Date(row.submittedAt).toLocaleString()}</span>
        {row.late && <span className="rounded-full bg-brick-50 px-2 py-0.5 text-xs text-brick-600">late, −{row.latePenaltyPct}%</span>}
        {row.auto && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">auto-submitted</span>}
        {gradeState(row, q.id) === "regrade" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">resubmitted after grading</span>}
        <Link to={`/admin/courses/${courseId}/chats?asg=${asgId}&q=${q.id}&uid=${row.uid}`} className="ml-auto text-teal-600 hover:underline">AI chats for this answer</Link>
      </div>
      <details className="rounded-md bg-slate-50 p-3 text-sm">
        <summary className="cursor-pointer text-slate-600">Question</summary>
        <div className="mt-2"><Markdown>{q.prompt}</Markdown></div>
      </details>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Answer</h3>
        {!answer ? (
          <p className="text-sm text-slate-500">No answer.</p>
        ) : q.type === "mcq" ? (
          <ul className="space-y-1 text-sm">
            {(q.options ?? []).map((o, i) => (
              <li key={i} className={`rounded px-3 py-1.5 ${answer.choice === i ? (data.answerKey[q.id] === i ? "bg-teal-50 font-medium" : "bg-brick-50 font-medium") : ""}`}>
                {answer.choice === i ? "● " : "○ "}{o}{data.answerKey[q.id] === i && " (correct)"}
              </li>
            ))}
          </ul>
        ) : q.type === "code" ? (
          <pre className="max-h-96 overflow-auto rounded-md code-block p-3 font-mono text-xs">{answer.code ?? ""}</pre>
        ) : (
          <p className="whitespace-pre-wrap rounded-md border border-slate-200 p-3 text-sm leading-relaxed">{answer.text}</p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <label className="text-sm">Score / {q.points}
          <input value={score} onChange={(e) => setScore(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="text-sm">Feedback (shown to the student on release)
          <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} maxLength={5000} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
      </div>
      {existing?.auto && <p className="text-xs text-slate-500">Auto-graded from the answer key. Saving replaces it with your grade.</p>}
      {error && <p role="alert" className="text-sm text-brick-600">{error}</p>}
      <div className="flex justify-end">
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-50">Save and next</button>
      </div>
    </section>
  );
}

function Gradebook({ data, blind }: { data: GradingData; blind: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs font-medium text-slate-500">
          <tr>
            <th className="px-3 py-2">Student</th>
            {data.questions.map((q, i) => <th key={q.id} className="px-3 py-2 text-right">Q{i + 1}<span className="block normal-case text-slate-400">/{q.points}</span></th>)}
            <th className="px-3 py-2 text-right">Raw</th>
            <th className="px-3 py-2 text-right">Late</th>
            <th className="px-3 py-2 text-right">Final</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.rows.map((r) => (
            <tr key={r.uid}>
              <td className="px-3 py-2">{studentLabel(r, blind)}</td>
              {data.questions.map((q) => {
                const s = gradeState(r, q.id);
                return <td key={q.id} className={`px-3 py-2 text-right ${s === "regrade" ? "text-amber-700" : s === "ungraded" ? "text-slate-300" : ""}`}>{r.grades[q.id]?.score ?? "–"}</td>;
              })}
              <td className="px-3 py-2 text-right">{r.totals.raw}/{r.totals.max}</td>
              <td className="px-3 py-2 text-right">{r.latePenaltyPct ? `−${r.latePenaltyPct}%` : ""}</td>
              <td className={`px-3 py-2 text-right font-medium ${r.totals.complete ? "text-navy-900" : "text-slate-400"}`}>{r.totals.final}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
