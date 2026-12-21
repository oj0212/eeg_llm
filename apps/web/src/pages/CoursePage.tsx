import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { ErrorBanner, PageTitle } from "../components/Layout";
import { friendlyError } from "../lib/errors";
import { groupMaterials, type MaterialRow } from "../lib/materials";
import { formatDue } from "../lib/drafts";
import { Skeleton } from "../components/Skeleton";
import { IconSparkle } from "../components/Icons";

export function CoursePage() {
  const { courseId = "" } = useParams();
  const [title, setTitle] = useState("");
  const [materials, setMaterials] = useState<MaterialRow[] | null>(null);
  const [assignments, setAssignments] = useState<{ id: string; title: string; opensAt: number; dueAt: number; hardCloseAt: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDoc(doc(db, "courses", courseId))
      .then((d) => setTitle((d.get("title") as string | undefined) ?? "Course"))
      .catch((e) => setError(friendlyError(e)));
    const unsubAssignments = onSnapshot(
      query(collection(db, `courses/${courseId}/assignments`), where("status", "==", "published")),
      (snap) =>
        setAssignments(
          snap.docs
            .map((d) => {
              const w = d.get("window") as { availableFrom?: number; dueAt: number; hardCloseAt?: number };
              return { id: d.id, title: d.get("title") as string, opensAt: w.availableFrom ?? 0, dueAt: w.dueAt, hardCloseAt: w.hardCloseAt ?? w.dueAt };
            })
            .sort((a, b) => a.dueAt - b.dueAt),
        ),
      (e) => setError(friendlyError(e)),
    );
    const q = query(collection(db, `courses/${courseId}/materials`), where("status", "==", "published"));
    const unsubMaterials = onSnapshot(
      q,
      (snap) => setMaterials(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialRow, "id">) }))),
      (e) => setError(friendlyError(e)),
    );
    return () => {
      unsubAssignments();
      unsubMaterials();
    };
  }, [courseId]);

  const groups = groupMaterials(materials ?? []);
  return (
    <>
      <PageTitle title={title} subtitle="Assignments and course materials" />
      <ErrorBanner message={error} />
      {materials === null && !error && <Skeleton lines={3} title={false} />}
      {materials?.length === 0 && assignments.length === 0 && <p className="text-sm text-slate-600">Nothing has been published yet.</p>}
      {assignments.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-base font-semibold">Assignments</h2>
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-surface">
            {assignments.map((a) => {
              const now = Date.now();
              const closed = now > a.hardCloseAt;
              const upcoming = now < a.opensAt;
              return (
                <li key={a.id}>
                  <Link to={`/courses/${courseId}/assignments/${a.id}`} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50">
                    <span className="text-sm font-medium">{a.title}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${closed || upcoming ? "bg-slate-100 text-slate-500" : "bg-teal-50 text-teal-600"}`}>
                      {closed ? "Closed" : upcoming ? `Opens ${formatDue(a.opensAt)}` : `Due ${formatDue(a.dueAt)}`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {groups.length > 0 && <p className="-mt-2 mb-4 text-sm text-slate-500">Open any material to study it with the AI beside it. It reads the page you are on.</p>}
      <div className="space-y-8">
        {groups.map((g) => (
          <section key={g.kind}>
            <h2 className="mb-3 text-base font-semibold">{g.label}</h2>
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-surface">
              {g.items.map((m) => (
                <li key={m.id}>
                  <Link to={`/courses/${courseId}/materials/${m.id}`} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50">
                    <span className="text-sm font-medium">{m.title}</span>
                    <span className="flex shrink-0 items-center gap-3">
                      {m.week !== undefined && <span className="text-xs text-slate-500">Week {m.week}</span>}
                      <span className="flex items-center gap-1 text-xs font-medium text-teal-600"><IconSparkle width={13} height={13} />Study with AI</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
