import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import { collection, getDocs, query, where } from "firebase/firestore";
import { ARM_TEMPLATES, MODEL_KEYS, STUDY_ASG_ID, type ModelKey } from "@platform/shared";
import { db } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { MODEL_LABELS } from "../../components/ChatPanel";
import { api, type ExperimentConfig } from "../../lib/api";
import { friendlyError } from "../../lib/errors";
import { ExperimentTester } from "../../components/ExperimentTester";

interface ExpRow {
  id: string;
  config: ExperimentConfig;
  status: "draft" | "active" | "stopped";
  counts?: Record<string, number[]>;
  participants?: number;
  rostered?: number;
  allocatedAt: number | null;
}

const blank = (): ExperimentConfig => ({
  name: "",
  arms: [
    { id: "control", label: "Control", instructions: "" },
    { id: "socratic", label: "Socratic", instructions: ARM_TEMPLATES.socratic },
  ],
  targetModels: ["claude"],
  assignments: [],
  stratifyBy: "section",
  crossover: {},
  seed: `seed-${new Date().toISOString().slice(0, 10)}`,
});

export function ExperimentsPage() {
  const { courseId = "" } = useParams();
  const [rows, setRows] = useState<ExpRow[]>([]);
  const [assignments, setAssignments] = useState<{ id: string; title: string }[]>([]);
  const [editing, setEditing] = useState<{ expId?: string; config: ExperimentConfig } | null>(null);
  const [usage, setUsage] = useState<Map<string, Record<string, number>>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [e, a, priv] = await Promise.all([
        getDocs(query(collection(db, "experiments"), where("courseId", "==", courseId))),
        getDocs(collection(db, `courses/${courseId}/assignments`)),
        getDocs(query(collection(db, "chatSessionsPrivate"), where("courseId", "==", courseId))),
      ]);
      setRows(e.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpRow, "id">) })));
      setAssignments(a.docs.map((d) => ({ id: d.id, title: d.get("title") as string })));
      const m = new Map<string, Record<string, number>>();
      for (const d of priv.docs) {
        const exp = d.get("expId") as string | null;
        if (!exp) continue;
        const arm = d.get("armId") as string;
        const rec = m.get(exp) ?? {};
        rec[arm] = (rec[arm] ?? 0) + 1;
        m.set(exp, rec);
      }
      setUsage(m);
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [courseId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(fn: () => Promise<unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <PageTitle title="Experiments" subtitle="Randomized, hidden changes to how a model behaves. Students always see the model's normal name." />
        {!editing && <button type="button" onClick={() => setEditing({ config: blank() })} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas">New experiment</button>}
      </div>
      <ErrorBanner message={error} />
      {editing && (
        <ExperimentEditor
          initial={editing.config}
          assignments={assignments}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={(config) => act(async () => { await api.upsertExperiment({ courseId, ...(editing.expId ? { expId: editing.expId } : {}), config }); setEditing(null); })}
        />
      )}
      {rows.map((r) => (
        <section key={r.id} className="rounded-lg border border-slate-200 bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="mr-auto font-semibold text-navy-900">{r.config.name}</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${r.status === "active" ? "bg-teal-50 text-teal-600" : r.status === "stopped" ? "bg-slate-100 text-slate-500" : "bg-navy-50 text-navy-700"}`}>{r.status}</span>
            {r.status === "draft" && (
              <>
                <button type="button" disabled={busy} onClick={() => setEditing({ expId: r.id, config: r.config })} className="text-sm text-teal-600 hover:underline">Edit</button>
                <button type="button" disabled={busy} onClick={() => void act(() => api.allocateExperiment({ courseId, expId: r.id }))} className="rounded-md border border-slate-300 px-3 py-1 text-sm">{r.allocatedAt ? "Re-allocate" : "Allocate students"}</button>
                <button type="button" disabled={busy || !r.allocatedAt} onClick={() => void act(() => api.activateExperiment({ courseId, expId: r.id }), "Activate? Allocation is then fixed and chats start using the arms.")} className="rounded-md bg-ink hover:bg-ink/85 px-3 py-1 text-sm font-semibold text-canvas disabled:opacity-40">Activate</button>
              </>
            )}
            {r.status === "active" && (
              <button type="button" disabled={busy} onClick={() => void act(() => api.stopExperiment({ courseId, expId: r.id }), "Stop now? Every later chat gets the normal behaviour. This cannot be undone.")} className="rounded-md border border-brick-600 px-3 py-1 text-sm text-brick-600">Stop (kill switch)</button>
            )}
            {r.status !== "stopped" && (
              <button type="button" aria-expanded={testing === r.id} onClick={() => setTesting(testing === r.id ? null : r.id)} className="rounded-md border border-slate-300 px-3 py-1 text-sm">
                {testing === r.id ? "Close tests" : "Test"}
              </button>
            )}
          </div>
          <p className="text-sm text-slate-600">
            Models: {r.config.targetModels.map((m) => MODEL_LABELS[m]).join(", ")} · Assignments: {r.config.assignments.length ? r.config.assignments.map((a) => (a === STUDY_ASG_ID ? "Study mode" : (assignments.find((x) => x.id === a)?.title ?? a))).join(", ") : "all, and study mode"} · {r.config.stratifyBy === "section" ? "Balanced within each section" : "Balanced across the class"} · Seed {r.config.seed}
            {Object.keys(r.config.crossover).length > 0 && " · Crossover"}
          </p>
          {r.allocatedAt && r.rostered !== undefined && (r.participants ?? 0) < r.rostered && (
            <p className="mt-2 text-sm text-slate-600">
              Allocated {r.participants ?? 0} of {r.rostered} rostered students. The other {r.rostered - (r.participants ?? 0)} have not signed in yet; each is placed in the least-filled arm when they first use the AI, so the arms stay balanced.
            </p>
          )}
          {r.counts && (
            <table className="mt-3 text-sm">
              <thead className="text-xs font-medium text-slate-500">
                <tr><th className="pr-6 text-left">Stratum</th>{r.config.arms.map((a) => <th key={a.id} className="pr-6 text-right">{a.label}</th>)}</tr>
              </thead>
              <tbody>
                {Object.entries(r.counts).sort().map(([s, counts]) => (
                  <tr key={s}><td className="pr-6">{s}</td>{counts.map((c, i) => <td key={i} className="pr-6 text-right">{c}</td>)}</tr>
                ))}
                <tr className="border-t border-slate-200 text-slate-600">
                  <td className="pr-6">Chats so far</td>
                  {r.config.arms.map((a) => <td key={a.id} className="pr-6 text-right">{usage.get(r.id)?.[a.id] ?? 0}</td>)}
                </tr>
              </tbody>
            </table>
          )}
          {testing === r.id && <ExperimentTester courseId={courseId} expId={r.id} config={r.config} assignments={assignments} />}
        </section>
      ))}
      {rows.length === 0 && !editing && <p className="text-sm text-slate-500">No experiments yet.</p>}
    </div>
  );
}

function ExperimentEditor({ initial, assignments, busy, onSave, onCancel }: { initial: ExperimentConfig; assignments: { id: string; title: string }[]; busy: boolean; onSave: (c: ExperimentConfig) => void; onCancel: () => void }) {
  const [c, setC] = useState<ExperimentConfig>(initial);
  const [error, setError] = useState<string | null>(null);
  const setArm = (i: number, patch: Partial<ExperimentConfig["arms"][number]>) => setC({ ...c, arms: c.arms.map((a, j) => (j === i ? { ...a, ...patch } : a)) });

  function save() {
    if (!c.name.trim()) return setError("Name the experiment.");
    const ids = c.arms.map((a) => a.id);
    if (ids.some((id) => !/^[a-z0-9-]{1,30}$/.test(id))) return setError("Arm ids use lowercase letters, digits and dashes.");
    if (new Set(ids).size !== ids.length) return setError("Arm ids must be unique.");
    if (c.targetModels.length === 0) return setError("Pick at least one model to mask.");
    setError(null);
    onSave(c);
  }

  return (
    <section className="space-y-4 rounded-lg border border-teal-600/40 bg-surface p-5 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Name<input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
        <label>Seed (makes the allocation reproducible)<input value={c.seed} onChange={(e) => setC({ ...c, seed: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono" /></label>
      </div>
      <fieldset>
        <legend className="mb-1">Masked models</legend>
        <div className="flex gap-4">
          {MODEL_KEYS.map((m) => (
            <label key={m} className="flex items-center gap-1">
              <input type="checkbox" checked={c.targetModels.includes(m)} onChange={(e) => setC({ ...c, targetModels: e.target.checked ? [...c.targetModels, m] : c.targetModels.filter((x) => x !== m) as ModelKey[] })} />
              {MODEL_LABELS[m]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1">Assignments (none ticked = all, study mode included) and crossover offset</legend>
        <div className="space-y-1">
          {[...assignments, { id: STUDY_ASG_ID, title: "Study mode (AI beside course materials)" }].map((a) => (
            <div key={a.id} className="flex items-center gap-3">
              <label className="flex min-w-60 items-center gap-2">
                <input type="checkbox" checked={c.assignments.includes(a.id)} onChange={(e) => setC({ ...c, assignments: e.target.checked ? [...c.assignments, a.id] : c.assignments.filter((x) => x !== a.id) })} />
                {a.title}
              </label>
              <label className="text-xs text-slate-500">offset
                <input type="number" min={0} max={5} value={c.crossover[a.id] ?? 0} onChange={(e) => {
                  const v = Number(e.target.value);
                  const next = { ...c.crossover };
                  if (v > 0) next[a.id] = v;
                  else delete next[a.id];
                  setC({ ...c, crossover: next });
                }} className="ml-1 w-14 rounded border border-slate-300 px-1 py-0.5" />
              </label>
            </div>
          ))}
          <p className="text-xs text-slate-500">Offset 0 everywhere = each student stays in one arm. Offset 1 on an assignment = every student switches arm there (crossover).</p>
        </div>
      </fieldset>
      <label className="block">Balance within
        <select value={c.stratifyBy} onChange={(e) => setC({ ...c, stratifyBy: e.target.value as "section" | "none" })} className="ml-2 rounded-md border border-slate-300 px-2 py-1">
          <option value="section">each section</option>
          <option value="none">the whole class</option>
        </select>
      </label>
      <fieldset className="space-y-3">
        <legend className="mb-1">Arms (instructions are added, hidden, to the model's system prompt; leave empty for normal behaviour). Save, then use Test to check each arm on real models before activating.</legend>
        {c.arms.map((a, i) => (
          <div key={i} className="grid gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-[9rem_12rem_1fr_auto]">
            <input aria-label={`Arm ${i + 1} id`} value={a.id} onChange={(e) => setArm(i, { id: e.target.value })} className="rounded border border-slate-300 px-2 py-1 font-mono" />
            <input aria-label={`Arm ${i + 1} label`} value={a.label} onChange={(e) => setArm(i, { label: e.target.value })} className="rounded border border-slate-300 px-2 py-1" />
            <div className="space-y-1">
              <textarea aria-label={`Arm ${i + 1} instructions`} value={a.instructions} onChange={(e) => setArm(i, { instructions: e.target.value })} rows={a.instructions ? 6 : 2} placeholder="Empty: normal behaviour (control)" className="w-full rounded border border-slate-300 px-2 py-1" />
              <div className="flex flex-wrap gap-3 text-xs">
                <button type="button" onClick={() => setArm(i, { instructions: ARM_TEMPLATES.socratic })} className="text-teal-600 hover:underline">Socratic template</button>
                <button type="button" onClick={() => setArm(i, { instructions: ARM_TEMPLATES.hints })} className="text-teal-600 hover:underline">Hints-only template</button>
                <button type="button" onClick={() => setArm(i, { instructions: "" })} className="text-slate-500 hover:underline">Normal behaviour</button>
              </div>
            </div>
            <button type="button" disabled={c.arms.length <= 2} onClick={() => setC({ ...c, arms: c.arms.filter((_, j) => j !== i) })} className="text-xs text-brick-600 disabled:opacity-30">Remove</button>
          </div>
        ))}
        {c.arms.length < 6 && <button type="button" onClick={() => setC({ ...c, arms: [...c.arms, { id: `arm-${c.arms.length + 1}`, label: `Arm ${c.arms.length + 1}`, instructions: "" }] })} className="text-teal-600 hover:underline">Add arm</button>}
      </fieldset>
      {error && <p role="alert" className="text-brick-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md border border-slate-300 px-4 py-2">Cancel</button>
        <button type="button" disabled={busy} onClick={save} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 font-semibold text-canvas disabled:opacity-50">Save draft</button>
      </div>
    </section>
  );
}
