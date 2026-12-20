import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { httpsCallable } from "firebase/functions";
import { csvToObjects } from "@platform/shared";
import { functions } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { friendlyError } from "../../lib/errors";

type ImportResult =
  | { ok: true; imported: number; removed: string[] }
  | { ok: false; errors: { row: number; message: string }[] };

const importRoster = httpsCallable<{ courseId: string; rows: unknown[]; replace: boolean }, ImportResult>(functions, "importRoster");

export function AdminRoster() {
  const { courseId = "" } = useParams();
  const [text, setText] = useState("");
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const preview = csvToObjects(text);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (replace && !window.confirm("Students not in this list will lose access to the course. Continue?")) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult((await importRoster({ courseId, rows: preview, replace })).data);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle
        title="Roster"
        subtitle={`Course ${courseId}. Only people on the roster can sign in. Columns: email, name, bitsId, section, role (student, ta, admin).`}
      />
      <ErrorBanner message={error} />
      <form onSubmit={submit} className="space-y-3 rounded-lg border border-slate-200 bg-surface p-5">
        <label className="block text-sm">Upload CSV
          <input type="file" accept=".csv,text/csv" className="mt-1 block text-sm" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? "")} />
        </label>
        <label className="block text-sm">or paste CSV
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={"email,name,bitsId,section,role\nf20270001@pilani.bits-pilani.ac.in,Asha Rao,2027A7PS0001P,P1,student"}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </label>
        <p className="text-sm text-slate-600">{preview.length} rows ready.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Replace: remove people on this course who are not in this list
        </label>
        <button disabled={busy || preview.length === 0} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-50">
          {busy ? "Importing…" : "Import roster"}
        </button>
      </form>

      {result?.ok === true && (
        <p className="mt-4 rounded-md bg-teal-50 px-4 py-3 text-sm text-teal-600">
          Imported {result.imported} people.{result.removed.length > 0 && ` Removed ${result.removed.length}.`}
        </p>
      )}
      {result?.ok === false && (
        <div role="alert" className="mt-4 rounded-md border border-brick-600/30 bg-brick-50 p-4 text-sm text-brick-600">
          <p className="font-semibold">Nothing was imported. Fix these rows and try again:</p>
          <ul className="mt-2 list-disc pl-5">
            {result.errors.slice(0, 50).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}
          </ul>
        </div>
      )}
    </>
  );
}
