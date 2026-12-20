import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase";
import { ErrorBanner } from "../components/Layout";
import { friendlyError } from "../lib/errors";
import { Skeleton } from "../components/Skeleton";

const getMaterialUrl = httpsCallable<
  { courseId: string; materialId: string },
  { url: string; downloadable: boolean; title: string }
>(functions, "getMaterialUrl");

export function MaterialViewer() {
  const { courseId = "", materialId = "" } = useParams();
  const [state, setState] = useState<{ url: string; downloadable: boolean; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMaterialUrl({ courseId, materialId })
      .then((r) => setState(r.data))
      .catch((e) => setError(friendlyError(e)));
  }, [courseId, materialId]);

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col">
      <div className="mb-3 flex items-center gap-4">
        <Link to={`/courses/${courseId}`} className="text-sm text-slate-500 hover:text-ink">Back to materials</Link>
        <h1 className="truncate text-lg font-semibold text-navy-900">{state?.title}</h1>
        {state?.downloadable && (
          <a href={state.url} className="ml-auto rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">Download</a>
        )}
      </div>
      <ErrorBanner message={error} />
      {state && (
        <iframe title={state.title} src={`${state.url}#toolbar=${state.downloadable ? 1 : 0}`} className="min-h-[70vh] w-full flex-1 rounded-xl border border-slate-200 bg-surface" />
      )}
      {!state && !error && <Skeleton lines={1} title={false} />}
    </div>
  );
}
