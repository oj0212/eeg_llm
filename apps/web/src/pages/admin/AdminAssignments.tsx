import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { friendlyError } from "../../lib/errors";
import { formatDue } from "../../lib/drafts";

interface Row {
  id: string;
  title: string;
  status: string;
  dueAt: number;
}

export function AdminAssignments() {
  const { courseId = "" } = useParams();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () =>
      onSnapshot(
        collection(db, `courses/${courseId}/assignments`),
        (snap) =>
          setRows(
            snap.docs
              .map((d) => ({ id: d.id, title: d.get("title") as string, status: d.get("status") as string, dueAt: (d.get("window.dueAt") as number) ?? 0 }))
              .sort((a, b) => a.dueAt - b.dueAt),
          ),
        (e) => setError(friendlyError(e)),
      ),
    [courseId],
  );
  return (
    <>
      <div className="flex items-start justify-between">
        <PageTitle title="Assignments" subtitle={`Course ${courseId}`} />
        <Link to={`/admin/courses/${courseId}/assignments/new`} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas">New assignment</Link>
      </div>
      <ErrorBanner message={error} />
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-surface">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <Link to={`/admin/courses/${courseId}/assignments/${r.id}`} className="mr-auto text-sm font-medium text-navy-900 hover:underline">{r.title}</Link>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{r.status}</span>
            <span className="text-xs text-slate-500">Due {formatDue(r.dueAt)}</span>
            <Link to={`/admin/courses/${courseId}/assignments/${r.id}/grading`} className="text-sm text-teal-600 hover:underline">Grade</Link>
            <Link to={`/admin/courses/${courseId}/assignments/${r.id}/code`} className="text-sm text-teal-600 hover:underline">Access code</Link>
          </li>
        ))}
        {rows.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No assignments yet.</li>}
      </ul>
    </>
  );
}
