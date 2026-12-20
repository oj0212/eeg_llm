import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { api, type ExportKind } from "../../lib/api";
import { friendlyError } from "../../lib/errors";

const KINDS: { kind: ExportKind; label: string }[] = [
  { kind: "chats", label: "AI chats (every turn)" },
  { kind: "submissions", label: "Submissions (every version)" },
  { kind: "grades", label: "Grades and feedback" },
  { kind: "editorEvents", label: "Editor activity (snapshots, runs, pastes)" },
  { kind: "materialViews", label: "Material opens" },
  { kind: "identityMap", label: "Identity map (participant code to name)" },
];

export function ExportsPage() {
  const { courseId = "" } = useParams();
  const { can } = useAuth();
  const [assignments, setAssignments] = useState<{ id: string; title: string }[]>([]);
  const [asgId, setAsgId] = useState("");
  const [kinds, setKinds] = useState<ExportKind[]>(["chats", "submissions", "grades"]);
  const [pseudonymize, setPseudonymize] = useState(true);
  const [format, setFormat] = useState<"csv" | "jsonl">("csv");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<{ kind: ExportKind; rows: number; url: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDocs(collection(db, `courses/${courseId}/assignments`)).then((s) => setAssignments(s.docs.map((d) => ({ id: d.id, title: d.get("title") as string }))));
  }, [courseId]);

  const effectiveKinds = pseudonymize ? kinds.filter((k) => k !== "identityMap") : kinds;

  async function run(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFiles([]);
    try {
      const r = await api.exportData({ courseId, ...(asgId ? { asgId } : {}), kinds: effectiveKinds, pseudonymize, format });
      setFiles(r.data.files);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <PageTitle title="Exports" subtitle="Research data as CSV or JSONL. Pseudonymized by default; every export is recorded in the audit log." />
      <ErrorBanner message={error} />
      <form onSubmit={run} className="space-y-4 rounded-lg border border-slate-200 bg-surface p-5 text-sm">
        <label className="block">Assignment
          <select value={asgId} onChange={(e) => setAsgId(e.target.value)} className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5">
            <option value="">Whole course</option>
            {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
        </label>
        <fieldset className="space-y-1">
          <legend className="mb-1">Data</legend>
          {KINDS.map(({ kind, label }) => (
            <label key={kind} className={`flex items-center gap-2 ${kind === "identityMap" && pseudonymize ? "opacity-40" : ""}`}>
              <input
                type="checkbox"
                disabled={kind === "identityMap" && pseudonymize}
                checked={kinds.includes(kind)}
                onChange={(e) => setKinds(e.target.checked ? [...kinds, kind] : kinds.filter((k) => k !== kind))}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={pseudonymize} disabled={!can("view_identities")} onChange={(e) => setPseudonymize(e.target.checked)} />
          Replace names and IDs with participant codes {!can("view_identities") && "(required for your role)"}
        </label>
        <label className="block">Format
          <select value={format} onChange={(e) => setFormat(e.target.value as "csv" | "jsonl")} className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5">
            <option value="csv">CSV (spreadsheets)</option>
            <option value="jsonl">JSONL (analysis scripts)</option>
          </select>
        </label>
        <button disabled={busy || effectiveKinds.length === 0} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 font-semibold text-canvas disabled:opacity-50">{busy ? "Exporting…" : "Export"}</button>
      </form>
      {files.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-surface">
          {files.map((f) => (
            <li key={f.kind} className="flex items-center justify-between px-5 py-3 text-sm">
              <span>{KINDS.find((k) => k.kind === f.kind)?.label} · {f.rows} rows</span>
              <a href={f.url} className="text-teal-600 hover:underline">Download</a>
            </li>
          ))}
          <li className="px-5 py-2 text-xs text-slate-500">Links expire in 24 hours.</li>
        </ul>
      )}
    </div>
  );
}
