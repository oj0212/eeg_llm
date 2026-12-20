import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { api, type StudentQuestionView } from "../lib/api";
import { clientSessionId } from "../lib/clientSession";
import { friendlyError } from "../lib/errors";

/** Materials the current question allows, opened inside the workspace. */
export function MaterialsPane({ courseId, asgId, question }: { courseId: string; asgId: string; question: StudentQuestionView }) {
  const [all, setAll] = useState<{ id: string; title: string }[]>([]);
  const [open, setOpen] = useState<{ title: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const v = question.materialsVisible;

  useEffect(() => {
    if (v.mode === "none") return;
    return onSnapshot(query(collection(db, `courses/${courseId}/materials`), where("status", "==", "published")), (snap) =>
      setAll(snap.docs.map((d) => ({ id: d.id, title: d.get("title") as string }))),
    );
  }, [courseId, v.mode]);

  if (v.mode === "none") return <p className="p-4 text-sm text-slate-600">Course materials are not available for this question.</p>;
  const list = v.mode === "all" ? all : all.filter((m) => v.ids.includes(m.id));

  async function show(m: { id: string; title: string }) {
    setError(null);
    try {
      const r = await api.getMaterialUrl({ courseId, materialId: m.id, context: { asgId, qId: question.id, clientSessionId: clientSessionId() } });
      setOpen({ title: m.title, url: r.data.url });
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (open) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
          <button type="button" onClick={() => setOpen(null)} className="text-sm text-teal-600 hover:underline">All materials</button>
          <span className="truncate text-sm font-medium text-navy-900">{open.title}</span>
        </div>
        <iframe title={open.title} src={`${open.url}#toolbar=0`} className="min-h-0 w-full flex-1" />
      </div>
    );
  }
  return (
    <div className="p-3">
      {error && <p role="alert" className="mb-2 text-sm text-brick-600">{error}</p>}
      {list.length === 0 && <p className="text-sm text-slate-500">No materials yet.</p>}
      <ul className="space-y-1">
        {list.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => void show(m)} className="w-full rounded-md px-3 py-2 text-left text-sm text-navy-900 hover:bg-slate-100">{m.title}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
