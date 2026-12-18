import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { ErrorBanner, PageTitle } from "../components/Layout";
import { friendlyError } from "../lib/errors";
import { groupMaterials, type MaterialRow } from "../lib/materials";

export function CoursePage() {
  const { courseId = "" } = useParams();
  const [title, setTitle] = useState("");
  const [materials, setMaterials] = useState<MaterialRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDoc(doc(db, "courses", courseId))
      .then((d) => setTitle((d.get("title") as string | undefined) ?? "Course"))
      .catch((e) => setError(friendlyError(e)));
    const q = query(collection(db, `courses/${courseId}/materials`), where("status", "==", "published"));
    return onSnapshot(
      q,
      (snap) => setMaterials(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialRow, "id">) }))),
      (e) => setError(friendlyError(e)),
    );
  }, [courseId]);

  const groups = groupMaterials(materials ?? []);
  return (
    <>
      <PageTitle title={title} subtitle="Course materials" />
      <ErrorBanner message={error} />
      {materials === null && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {materials?.length === 0 && <p className="text-sm text-slate-600">No materials have been published yet.</p>}
      <div className="space-y-8">
        {groups.map((g) => (
          <section key={g.kind}>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-teal-600">{g.label}</h2>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {g.items.map((m) => (
                <li key={m.id}>
                  <Link to={`/courses/${courseId}/materials/${m.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50">
                    <span className="text-sm font-medium text-navy-900">{m.title}</span>
                    {m.week !== undefined && <span className="text-xs text-slate-500">Week {m.week}</span>}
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
