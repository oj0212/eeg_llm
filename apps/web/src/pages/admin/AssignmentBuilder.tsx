import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import type { Assignment, PermissionOverrides, Question } from "@platform/shared";
import { db } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { PermissionsEditor } from "../../components/PermissionsEditor";
import { QuestionEditor } from "../../components/QuestionEditor";
import { StudentPreview } from "../../components/StudentPreview";
import { api, type EditableQuestion } from "../../lib/api";
import { assignmentFromForm, emptyForm, formFromAssignment, type AssignmentForm } from "../../lib/assignmentForm";
import { friendlyError } from "../../lib/errors";
import { inherited } from "../../lib/permissionsEditor";

export function AssignmentBuilder() {
  const { courseId = "", asgId = "new" } = useParams();
  const navigate = useNavigate();
  const creating = asgId === "new";
  const [form, setForm] = useState<AssignmentForm>(emptyForm());
  const [saved, setSaved] = useState<Assignment | null>(null);
  const [questions, setQuestions] = useState<EditableQuestion[]>([]);
  const [course, setCourse] = useState<{ defaults: PermissionOverrides; labNetworks: string[] }>({ defaults: {}, labNetworks: [] });
  const [materials, setMaterials] = useState<{ id: string; title: string }[]>([]);
  const [editing, setEditing] = useState<EditableQuestion | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([getDoc(doc(db, "courses", courseId)), getDocs(collection(db, `courses/${courseId}/materials`))]);
      setCourse({ defaults: (c.get("defaults") as PermissionOverrides | undefined) ?? {}, labNetworks: (c.get("labNetworks") as string[] | undefined) ?? [] });
      setMaterials(m.docs.map((d) => ({ id: d.id, title: d.get("title") as string })));
      if (!creating) {
        const r = await api.getAssignmentForEditing({ courseId, asgId });
        setSaved(r.data.assignment);
        setForm(formFromAssignment(r.data.assignment));
        setQuestions(r.data.questions);
      }
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [courseId, asgId, creating]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const r = assignmentFromForm(form);
    if (!r.ok) return setError(r.error);
    if (r.assignment.status === "published" && saved?.status !== "published" && !window.confirm("Publish now? Every enrolled student is notified.")) return;
    setBusy(true);
    try {
      const res = await api.upsertAssignment({ courseId, ...(creating ? {} : { asgId }), assignment: r.assignment });
      setSaved(r.assignment);
      setNotice("Saved.");
      if (creating) navigate(`/admin/courses/${courseId}/assignments/${res.data.asgId}`, { replace: true });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveQuestion(target: EditableQuestion | "new", question: Question, correctOption: number | undefined) {
    await api.upsertQuestion({ courseId, asgId, ...(target === "new" ? {} : { qId: target.id }), question, ...(correctOption !== undefined ? { correctOption } : {}) });
    setEditing(null);
    await load();
  }

  async function removeQuestion(q: EditableQuestion) {
    if (!window.confirm(`Delete "${q.title || "this question"}"? Student drafts for it are ignored at submission.`)) return;
    try {
      await api.deleteQuestion({ courseId, asgId, qId: q.id });
      await load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  const field = (key: keyof AssignmentForm, label: string, type = "text", extra: Record<string, unknown> = {}) => (
    <label className="text-sm">
      {label}
      <input type={type} value={form[key] as string} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" {...extra} />
    </label>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={creating ? "New assignment" : form.title || "Assignment"} subtitle={`Course ${courseId}`} />
        {!creating && (
          <div className="flex gap-2">
            <Link to={`/courses/${courseId}/assignments/${asgId}`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Open as student</Link>
            <Link to={`/admin/courses/${courseId}/assignments/${asgId}/code`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Access code</Link>
          </div>
        )}
      </div>
      <ErrorBanner message={error} />
      {notice && <p className="rounded-md bg-teal-50 px-4 py-2 text-sm text-teal-600">{notice}</p>}

      <form onSubmit={saveSettings} className="space-y-5 rounded-lg border border-slate-200 bg-surface p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("title", "Title", "text", { required: true, maxLength: 200 })}
          <label className="text-sm">Status
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AssignmentForm["status"] })} className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2">
              <option value="draft">Draft (hidden)</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          {form.status === "scheduled" && field("publishAt", "Publish at", "datetime-local")}
          {field("availableFrom", "Opens", "datetime-local")}
          {field("dueAt", "Due", "datetime-local")}
          {field("hardCloseAt", "Hard close (optional, for late submissions)", "datetime-local")}
          {field("penaltyPctPerDay", "Late penalty % per day (blank = none)", "text", { inputMode: "decimal" })}
          {field("maxPenaltyPct", "Maximum late penalty %", "text", { inputMode: "decimal" })}
          {field("maxSubmissions", "Maximum submissions (blank = unlimited)", "text", { inputMode: "numeric" })}
          {field("sections", "Only these sections (blank = everyone)", "text", { placeholder: "P1, P2" })}
        </div>
        <PermissionsEditor value={form.permissions} inheritedFrom={inherited([course.defaults])} onChange={(permissions) => setForm({ ...form, permissions })} materials={materials} levelName="Assignment" />
        <div className="flex justify-end">
          <button disabled={busy} className="rounded-md bg-ink hover:bg-ink/85 px-5 py-2 text-sm font-semibold text-canvas disabled:opacity-50">{creating ? "Create assignment" : "Save settings"}</button>
        </div>
      </form>

      {!creating && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-navy-900">Questions</h2>
            {editing === null && <button type="button" onClick={() => setEditing("new")} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas">Add question</button>}
          </div>
          {questions.map((q, i) =>
            editing !== "new" && editing?.id === q.id ? (
              <QuestionEditor key={q.id} initial={q} order={i} inheritedFrom={inherited([course.defaults, form.permissions])} materials={materials} onSave={(question, c) => saveQuestion(q, question, c)} onCancel={() => setEditing(null)} />
            ) : (
              <div key={q.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-surface px-5 py-3">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{q.type}</span>
                <span className="mr-auto truncate text-sm font-medium text-navy-900">{q.title || q.prompt.slice(0, 80)}</span>
                <span className="text-xs text-slate-500">{q.points} pts</span>
                {Object.keys(q.permissions).length > 0 && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-600">{Object.keys(q.permissions).length} overrides</span>}
                <button type="button" onClick={() => setEditing(q)} className="text-sm text-teal-600 hover:underline">Edit</button>
                <button type="button" onClick={() => void removeQuestion(q)} className="text-sm text-brick-600 hover:underline">Delete</button>
              </div>
            ),
          )}
          {editing === "new" && (
            <QuestionEditor initial={null} order={questions.length} inheritedFrom={inherited([course.defaults, form.permissions])} materials={materials} onSave={(question, c) => saveQuestion("new", question, c)} onCancel={() => setEditing(null)} />
          )}
          {questions.length === 0 && editing === null && <p className="text-sm text-slate-500">No questions yet.</p>}
        </section>
      )}

      {!creating && saved && <StudentPreview assignment={{ ...saved, permissions: form.permissions }} questions={questions} courseDefaults={course.defaults} labNetworks={course.labNetworks} />}
    </div>
  );
}
