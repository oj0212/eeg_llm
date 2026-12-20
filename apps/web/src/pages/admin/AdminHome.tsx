import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { opsWarnings } from "../../lib/opsStatus";
import { Link } from "react-router";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { friendlyError } from "../../lib/errors";
import { useCourses } from "../../lib/useCourses";

const upsertCourse = httpsCallable<{ courseId: string; title: string; term: string; labNetworks: string[] }, { courseId: string }>(
  functions,
  "upsertCourse",
);

export function AdminHome() {
  const { session, can } = useAuth();
  const { courses, error } = useCourses(session);
  const [form, setForm] = useState({ courseId: "", title: "", term: "", labNetworks: "" });
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  useEffect(() => {
    if (session?.role !== "admin") return;
    api.getOpsStatus({}).then((r) => setWarnings(opsWarnings(r.data, Date.now()))).catch(() => setWarnings(["Could not load the status of the nightly jobs."]));
  }, [session?.role]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    setMessage(null);
    try {
      const labNetworks = form.labNetworks.split(/[\s,]+/).filter(Boolean);
      await upsertCourse({ courseId: form.courseId.trim(), title: form.title, term: form.term, labNetworks });
      setMessage(`Saved ${form.title}. Reload to see it in the list.`);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle title="Admin" subtitle="Courses, materials, roster and staff" />
      <ErrorBanner message={error ? friendlyError(error) : null} />
      {warnings.length > 0 && (
        <div role="status" className="mb-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {warnings.map((w) => <p key={w}>{w}</p>)}
        </div>
      )}
      <ul className="mb-10 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-surface">
        {(courses ?? []).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="mr-auto">
              <p className="font-medium text-navy-900">{c.title}</p>
              <p className="text-xs text-slate-500">{c.id} · {c.term}</p>
            </div>
            {can("edit_assignments") && (
              <Link to={`/admin/courses/${c.id}/assignments`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Assignments</Link>
            )}
            {can("view_chats") && (
              <Link to={`/admin/courses/${c.id}/chats`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Chats</Link>
            )}
            {can("view_identities") && (
              <Link to={`/admin/courses/${c.id}/students`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Students</Link>
            )}
            {can("manage_experiments") && (
              <Link to={`/admin/courses/${c.id}/experiments`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Experiments</Link>
            )}
            {can("export") && (
              <Link to={`/admin/courses/${c.id}/exports`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Exports</Link>
            )}
            {can("publish_materials") && (
              <Link to={`/admin/courses/${c.id}/materials`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Materials</Link>
            )}
            {can("manage_roster") && (
              <Link to={`/admin/courses/${c.id}/roster`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Roster</Link>
            )}
          </li>
        ))}
        {courses?.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No courses yet.</li>}
      </ul>

      {session?.role === "admin" && (
        <form onSubmit={submit} className="max-w-xl space-y-3 rounded-lg border border-slate-200 bg-surface p-5">
          <h2 className="font-semibold text-navy-900">Create or update a course</h2>
          <ErrorBanner message={formError} />
          {message && <p className="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-600">{message}</p>}
          <label className="block text-sm">Course ID (lowercase, dashes)
            <input required value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} placeholder="comp-arch" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">Title
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Computer Architecture" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">Term
            <input required value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} placeholder="2026-27 Semester 2" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">Lab network ranges (optional, comma separated)
            <input value={form.labNetworks} onChange={(e) => setForm({ ...form, labNetworks: e.target.value })} placeholder="10.20.0.0/16" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <button disabled={busy} className="rounded-md bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save course</button>
        </form>
      )}
    </>
  );
}
