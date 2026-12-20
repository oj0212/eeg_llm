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
import { IconBook, IconCopy, IconEdit, IconList, IconShield, IconSparkle, IconUsers } from "../../components/Icons";
import { Skeleton } from "../../components/Skeleton";
import { addressName, greeting } from "../../lib/greeting";
import type { Power } from "@platform/shared";

const upsertCourse = httpsCallable<{ courseId: string; title: string; term: string; labNetworks: string[] }, { courseId: string }>(
  functions,
  "upsertCourse",
);

const TOOLS: { path: string; label: string; hint: string; power?: Power; Icon: typeof IconList }[] = [
  { path: "assignments", label: "Assignments", hint: "Create, schedule and set AI rules", power: "edit_assignments", Icon: IconEdit },
  { path: "materials", label: "Materials", hint: "Slides, tutorials and lab sheets", power: "publish_materials", Icon: IconBook },
  { path: "chats", label: "Chats", hint: "Every AI conversation, with code replay", power: "view_chats", Icon: IconSparkle },
  { path: "students", label: "Students", hint: "Progress, grades and extensions", power: "view_identities", Icon: IconUsers },
  { path: "roster", label: "Roster", hint: "Who can sign in", power: "manage_roster", Icon: IconList },
  { path: "experiments", label: "Experiments", hint: "Hidden model instructions by group", power: "manage_experiments", Icon: IconShield },
  { path: "exports", label: "Exports", hint: "Research data, pseudonymized", power: "export", Icon: IconCopy },
];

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
      <PageTitle title={`${greeting()}, ${addressName(session?.name ?? "")}`} subtitle="Your courses and teaching tools. Press Ctrl+K (Cmd+K on a Mac) to jump anywhere." />
      <ErrorBanner message={error ? friendlyError(error) : null} />
      {warnings.length > 0 && (
        <div role="status" className="mb-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {warnings.map((w) => <p key={w}>{w}</p>)}
        </div>
      )}
      <div className="mb-10 space-y-6">
        {(courses ?? []).map((c) => {
          const tools = TOOLS.filter((t) => !t.power || can(t.power));
          return (
            <section key={c.id} aria-label={c.title} className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight">{c.title}</h2>
                  <p className="text-sm text-slate-500">{c.term}</p>
                </div>
                <Link to={`/courses/${c.id}`} className="text-sm text-slate-500 hover:text-ink">View as student</Link>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {tools.map((t) => (
                  <li key={t.path}>
                    <Link to={`/admin/courses/${c.id}/${t.path}`} className="flex h-full items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:border-slate-300 hover:bg-slate-50">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700"><t.Icon width={17} height={17} /></span>
                      <span>
                        <span className="block text-sm font-medium">{t.label}</span>
                        <span className="block text-xs leading-snug text-slate-500">{t.hint}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {courses === null && <Skeleton lines={2} title={false} />}
        {courses?.length === 0 && <p className="text-sm text-slate-500">No courses yet. Create one below.</p>}
      </div>

      {session?.role === "admin" && (
        <form onSubmit={submit} className="max-w-xl space-y-3 rounded-2xl border border-slate-200 bg-surface p-5">
          <h2 className="font-semibold">Create or update a course</h2>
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
          <button disabled={busy} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-50">Save course</button>
        </form>
      )}
    </>
  );
}
