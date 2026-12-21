import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { deleteObject, ref, uploadBytes } from "firebase/storage";
import type { MaterialKind } from "@platform/shared";
import { db, storage } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { friendlyError } from "../../lib/errors";
import { KIND_LABELS, fromLocalInput, groupMaterials, safeFileName, validateUpload, type MaterialRow } from "../../lib/materials";

type PublishMode = "draft" | "now" | "schedule";

export function AdminMaterials() {
  const { courseId = "" } = useParams();
  const [items, setItems] = useState<MaterialRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({ title: "", kind: "slides" as MaterialKind, week: "", mode: "now" as PublishMode, publishAt: "" });

  useEffect(
    () =>
      onSnapshot(
        collection(db, `courses/${courseId}/materials`),
        (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialRow, "id">) }))),
        (e) => setError(friendlyError(e)),
      ),
    [courseId],
  );

  async function upload(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) return setError("Choose a file.");
    const problem = validateUpload(file);
    if (problem) return setError(problem);
    const publishAt = form.mode === "schedule" ? fromLocalInput(form.publishAt) : null;
    if (form.mode === "schedule" && (publishAt === null || publishAt <= Date.now())) {
      return setError("Pick a publish time in the future.");
    }
    setBusy(true);
    try {
      const docRef = doc(collection(db, `courses/${courseId}/materials`));
      const storagePath = `courses/${courseId}/materials/${docRef.id}/${safeFileName(file.name)}`;
      // Upload first, so a published document never points at a missing file.
      await uploadBytes(ref(storage, storagePath), file, { contentType: file.type });
      await setDoc(docRef, {
        title: form.title.trim(),
        kind: form.kind,
        storagePath,
        status: form.mode === "now" ? "published" : form.mode === "schedule" ? "scheduled" : "draft",
        order: items.filter((i) => i.kind === form.kind).length,
        ...(form.week ? { week: Number(form.week) } : {}),
        ...(publishAt !== null ? { publishAt } : {}),
      });
      setForm({ ...form, title: "", week: "" });
      setFile(null);
      (e.target as HTMLFormElement).reset();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(m: MaterialRow, status: "published" | "draft") {
    try {
      await updateDoc(doc(db, `courses/${courseId}/materials/${m.id}`), { status });
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function remove(m: MaterialRow) {
    if (!window.confirm(`Delete "${m.title}"? Students will lose access.`)) return;
    try {
      await deleteDoc(doc(db, `courses/${courseId}/materials/${m.id}`));
      await deleteObject(ref(storage, m.storagePath)).catch(() => undefined);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  const badge: Record<string, string> = {
    published: "bg-teal-50 text-teal-600",
    scheduled: "bg-navy-50 text-navy-700",
    draft: "bg-slate-100 text-slate-600",
    archived: "bg-slate-100 text-slate-500",
  };

  return (
    <>
      <PageTitle title="Materials" subtitle={`Course ${courseId}. Publishing notifies every enrolled student.`} />
      <ErrorBanner message={error} />
      <form onSubmit={upload} className="mb-10 grid gap-3 rounded-lg border border-slate-200 bg-surface p-5 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Title
          <input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="text-sm">Type
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as MaterialKind })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2">
            {Object.entries(KIND_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm">Week (optional)
          <input type="number" min={1} max={20} value={form.week} onChange={(e) => setForm({ ...form, week: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="text-sm sm:col-span-2">File (PDF or PPTX, under 100 MB)
          <input required type="file" accept=".pdf,.pptx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
          <span className="mt-1 block text-xs text-slate-500">PDF works best: students read it beside the AI, which sees the page they are on. PowerPoint files are download-only, though the AI can still read their slides. Scanned PDFs have no text for the AI.</span>
        </label>
        <fieldset className="text-sm sm:col-span-2">
          <legend className="mb-1">When</legend>
          <div className="flex flex-wrap gap-4">
            {(["now", "schedule", "draft"] as const).map((mode) => (
              <label key={mode} className="flex items-center gap-2">
                <input type="radio" name="mode" checked={form.mode === mode} onChange={() => setForm({ ...form, mode })} />
                {mode === "now" ? "Publish now" : mode === "schedule" ? "Schedule" : "Save as draft"}
              </label>
            ))}
            {form.mode === "schedule" && (
              <input type="datetime-local" required value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} className="rounded-md border border-slate-300 px-2 py-1" />
            )}
          </div>
        </fieldset>
        <div className="sm:col-span-2">
          <button disabled={busy} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas disabled:opacity-50">
            {busy ? "Uploading…" : "Upload"}
          </button>
        </div>
      </form>

      {groupMaterials(items).map((g) => (
        <section key={g.kind} className="mb-8">
          <h2 className="mb-3 text-base font-semibold">{g.label}</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-surface">
            {g.items.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="mr-auto text-sm font-medium text-navy-900">
                  {m.title} {m.week !== undefined && <span className="text-xs text-slate-500">· Week {m.week}</span>}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${badge[m.status] ?? ""}`}>
                  {m.status}{m.status === "scheduled" && m.publishAt ? ` · ${new Date(m.publishAt).toLocaleString()}` : ""}
                </span>
                {m.status !== "published" ? (
                  <button type="button" onClick={() => void setStatus(m, "published")} className="text-sm text-teal-600 hover:underline">Publish</button>
                ) : (
                  <button type="button" onClick={() => void setStatus(m, "draft")} className="text-sm text-slate-600 hover:underline">Unpublish</button>
                )}
                <button type="button" onClick={() => void remove(m)} className="text-sm text-brick-600 hover:underline">Delete</button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
