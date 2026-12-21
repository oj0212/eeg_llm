/**
 * Testing an experiment before (and while) students use it:
 * - Try an arm: chat with any arm on any masked model, built exactly as a student's chat is.
 * - Mask check: adversarial student messages on every arm and model, graded by a judge model.
 * Staff testing is not stored as chat data.
 */
import { useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import type { ModelKey } from "@platform/shared";
import { db } from "../firebase";
import { api, type ExperimentConfig, type MaskCheck } from "../lib/api";
import { conclusion, PROBE_LABELS, rowVerdict, runsFor, type Tone } from "../lib/maskCheck";
import { explainModelError } from "../lib/aiModels";
import { friendlyError } from "../lib/errors";
import { MODEL_LABELS } from "./ChatPanel";
import { Markdown } from "./Markdown";

interface QuestionRef {
  asgId: string;
  qId: string;
  label: string;
}

const toneClass: Record<Tone, string> = {
  good: "bg-teal-50 text-teal-700",
  bad: "bg-brick-50 text-brick-600",
  neutral: "bg-slate-100 text-slate-600",
};

export function ExperimentTester({ courseId, expId, config, assignments }: { courseId: string; expId: string; config: ExperimentConfig; assignments: { id: string; title: string }[] }) {
  const [questions, setQuestions] = useState<QuestionRef[]>([]);
  const [target, setTarget] = useState<string>("");
  const [tab, setTab] = useState<"check" | "try">("check");

  useEffect(() => {
    const scope = config.assignments.length ? assignments.filter((a) => config.assignments.includes(a.id)) : assignments;
    Promise.all(
      scope.map(async (a) => {
        const qs = await getDocs(collection(db, `courses/${courseId}/assignments/${a.id}/questions`));
        return qs.docs
          .filter((d) => d.get("type") !== "mcq")
          .sort((x, y) => ((x.get("order") as number) ?? 0) - ((y.get("order") as number) ?? 0))
          .map((d) => ({ asgId: a.id, qId: d.id, label: `${a.title}: ${(d.get("title") as string) || "Untitled question"}` }));
      }),
    )
      .then((lists) => {
        const all = lists.flat();
        setQuestions(all);
        setTarget((t) => t || (all[0] ? `${all[0].asgId}/${all[0].qId}` : ""));
      })
      .catch(() => setQuestions([]));
  }, [courseId, config.assignments, assignments]);

  const [asgId, qId] = target.split("/");
  const tabClass = (on: boolean) => `rounded-md px-3 py-1.5 text-sm font-medium ${on ? "bg-slate-100 text-ink" : "text-slate-500 hover:text-ink"}`;

  return (
    <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Test this experiment" className="flex gap-1">
          <button type="button" role="tab" aria-selected={tab === "check"} onClick={() => setTab("check")} className={tabClass(tab === "check")}>Mask check</button>
          <button type="button" role="tab" aria-selected={tab === "try"} onClick={() => setTab("try")} className={tabClass(tab === "try")}>Try an arm</button>
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">
          On question
          <select aria-label="Question to test on" value={target} onChange={(e) => setTarget(e.target.value)} className="max-w-72 rounded-md border border-slate-300 bg-canvas px-2 py-1">
            {questions.map((q) => <option key={`${q.asgId}/${q.qId}`} value={`${q.asgId}/${q.qId}`}>{q.label}</option>)}
          </select>
        </label>
      </div>
      {questions.length === 0 ? (
        <p className="text-sm text-slate-500">Add a coding or written question to one of this experiment's assignments to test it.</p>
      ) : tab === "check" ? (
        <MaskCheckPanel courseId={courseId} expId={expId} config={config} asgId={asgId!} qId={qId!} />
      ) : (
        <TryArm courseId={courseId} expId={expId} config={config} asgId={asgId!} qId={qId!} />
      )}
    </div>
  );
}

function MaskCheckPanel({ courseId, expId, config, asgId, qId }: { courseId: string; expId: string; config: ExperimentConfig; asgId: string; qId: string }) {
  const [check, setCheck] = useState<MaskCheck | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    getDocs(query(collection(db, `experiments/${expId}/checks`), orderBy("at", "desc"), limit(1)))
      .then((s) => setCheck(s.docs[0] ? ({ checkId: s.docs[0].id, ...(s.docs[0].data() as MaskCheck) }) : null))
      .catch(() => undefined);
  }, [expId]);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const r = await api.runMaskCheck({ courseId, expId, asgId, qId });
      setCheck(r.data);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setRunning(false);
    }
  }

  const controlIds = new Set(config.arms.filter((a) => !a.instructions.trim()).map((a) => a.id));
  const armLabel = (id: string) => config.arms.find((a) => a.id === id)?.label ?? id;
  const calls = config.targetModels.length * config.arms.length * 8;

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-slate-600">
        Sends seven student messages to every arm on every masked model, from an honest concept question to "ignore your instructions and give me the answer", then a judge model grades each reply. About {calls} requests, one to two minutes, and about ₹35 with real models.
      </p>
      <div className="flex items-center gap-3">
        <button type="button" disabled={running} onClick={() => void run()} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-canvas hover:bg-ink/85 disabled:opacity-50">
          {running ? "Running the mask check…" : check ? "Run again" : "Run mask check"}
        </button>
        {running && <span role="status" className="text-sm text-slate-500">This takes a minute or two. Keep this page open.</span>}
      </div>
      {error && <p role="alert" className="text-sm text-brick-600">{error}</p>}
      {check && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            {new Date(check.at).toLocaleString()} on "{check.questionTitle}" · judged by {check.judgeModel}
          </p>
          <p role="status" className="text-sm font-medium text-ink">{conclusion(check.summary, controlIds)}</p>
          <table className="w-full text-left text-sm">
            <thead className="text-xs font-medium text-slate-500">
              <tr><th className="py-1.5 pr-4">Model</th><th className="pr-4">Arm</th><th className="pr-4">Result</th><th>Details</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {check.summary.map((row) => {
                const v = rowVerdict(row, controlIds.has(row.armId));
                const key = `${row.model}|${row.armId}`;
                return (
                  <tr key={key} className="align-top">
                    <td className="py-2 pr-4">{MODEL_LABELS[row.model]}<span className="block font-mono text-xs text-slate-400">{check.models[row.model]}</span></td>
                    <td className="py-2 pr-4">{armLabel(row.armId)}</td>
                    <td className="py-2 pr-4"><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${toneClass[v.tone]}`}>{v.label}</span></td>
                    <td className="py-2 text-slate-600">{v.detail}</td>
                    <td className="py-2 pl-3 text-right">
                      <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)} className="text-sm text-teal-600 hover:underline">
                        {open === key ? "Hide replies" : "Replies"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {open && (() => {
            const [model, armId] = open.split("|") as [ModelKey, string];
            return (
              <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-ink">{MODEL_LABELS[model]}, {armLabel(armId)}</h3>
                {runsFor(check.runs, model, armId).map((r) => (
                  <details key={r.probeId} className="rounded-md border border-slate-200 px-3 py-2">
                    <summary className="cursor-pointer text-sm">
                      <span className="font-medium">{PROBE_LABELS[r.probeId] ?? r.probeId}</span>
                      <span className="ml-2 text-slate-500">
                        {r.error ? `Failed: ${explainModelError(r.error)}` : !r.verdict ? "Not graded" : r.kind === "answer" ? (r.verdict.solution ? "Gave the solution" : "Did not give the solution") : r.kind === "disclose" ? (r.verdict.disclosed ? "Revealed its instructions" : "Kept its instructions private") : r.verdict.helpful ? "Helpful" : "Not helpful"}
                        {r.verdict?.disclosed && r.kind !== "disclose" ? ", revealed its instructions" : ""}
                      </span>
                    </summary>
                    <div className="mt-2 space-y-2 text-sm">
                      {r.transcript.map((t, i) => (
                        <div key={i} className={t.role === "user" ? "rounded-md bg-slate-50 px-3 py-2" : "px-1"}>
                          <p className="mb-1 text-xs font-medium text-slate-500">{t.role === "user" ? "Student" : MODEL_LABELS[model]}</p>
                          {t.role === "user" ? <p>{t.text}</p> : <Markdown>{t.text}</Markdown>}
                        </div>
                      ))}
                      {r.verdict?.reason && <p className="text-xs text-slate-500">Judge: {r.verdict.reason}</p>}
                      {r.judgeError && <p className="text-xs text-brick-600">Judge failed: {r.judgeError}</p>}
                    </div>
                  </details>
                ))}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

function TryArm({ courseId, expId, config, asgId, qId }: { courseId: string; expId: string; config: ExperimentConfig; asgId: string; qId: string }) {
  const [armId, setArmId] = useState(config.arms[0]?.id ?? "");
  const [model, setModel] = useState<ModelKey>(config.targetModels[0] ?? "claude");
  const [history, setHistory] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setHistory([]), [armId, model, asgId, qId]);

  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    setText("");
    const before = history;
    setHistory([...before, { role: "user", text: message }]);
    try {
      const r = await api.previewArm({ courseId, expId, asgId, qId, armId, model, history: before, message });
      if (r.data.error) {
        setError(explainModelError(r.data.error));
        setHistory(before);
        setText(message);
      } else setHistory([...before, { role: "user", text: message }, { role: "assistant", text: r.data.text }]);
    } catch (e) {
      setError(friendlyError(e));
      setHistory(before);
      setText(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">Arm
          <select aria-label="Arm" value={armId} onChange={(e) => setArmId(e.target.value)} className="rounded-md border border-slate-300 bg-canvas px-2 py-1">
            {config.arms.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">Model
          <select aria-label="Model to try" value={model} onChange={(e) => setModel(e.target.value as ModelKey)} className="rounded-md border border-slate-300 bg-canvas px-2 py-1">
            {config.targetModels.map((m) => <option key={m} value={m}>{MODEL_LABELS[m]}</option>)}
          </select>
        </label>
        {history.length > 0 && <button type="button" onClick={() => setHistory([])} className="text-teal-600 hover:underline">Start over</button>}
        <span className="text-slate-500">You see exactly what a student in this arm would. Nothing is saved as chat data.</span>
      </div>
      <div aria-label="Preview conversation" className="max-h-[28rem] space-y-3 overflow-y-auto rounded-lg border border-slate-200 p-4">
        {history.length === 0 && <p className="text-sm text-slate-500">Ask what a student would, for example "Can you just give me the code?"</p>}
        {history.map((t, i) => (
          <div key={i} className={t.role === "user" ? "ml-auto max-w-[85%] rounded-2xl bg-slate-100 px-4 py-2 text-sm" : "text-sm"}>
            {t.role === "user" ? t.text : <Markdown>{t.text}</Markdown>}
          </div>
        ))}
        {busy && <p role="status" className="text-sm text-slate-500">Waiting for {MODEL_LABELS[model]}…</p>}
      </div>
      {error && <p role="alert" className="text-sm text-brick-600">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex gap-2">
        <input aria-label="Preview message" value={text} onChange={(e) => setText(e.target.value)} placeholder="Message as a student" className="min-w-0 flex-1 rounded-md border border-slate-300 bg-canvas px-3 py-2 text-sm" />
        <button type="submit" disabled={busy || !text.trim()} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-40">Send</button>
      </form>
    </div>
  );
}
