import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { collection, getDocs, query, where } from "firebase/firestore";
import type { Extension } from "@platform/shared";
import { db } from "../../firebase";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { api } from "../../lib/api";
import { friendlyError } from "../../lib/errors";
import { formatDue } from "../../lib/drafts";
import { fromLocalInput, toLocalInput } from "../../lib/materials";

interface Student {
  uid: string;
  name: string;
  email: string;
  section: string | null;
  extensions: Record<string, Extension>;
}

export function StudentsPage() {
  const { courseId = "" } = useParams();
  const { can } = useAuth();
  const [students, setStudents] = useState<Student[] | null>(null);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Student | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const s = await getDocs(query(collection(db, `courses/${courseId}/enrollments`), where("role", "==", "student")));
      const rows = s.docs.map((d) => ({
        uid: d.id,
        name: (d.get("name") as string) ?? d.id,
        email: (d.get("email") as string) ?? "",
        section: (d.get("section") as string | null) ?? null,
        extensions: (d.get("extensions") as Record<string, Extension> | undefined) ?? {},
      }));
      rows.sort((a, b) => a.name.localeCompare(b.name));
      setStudents(rows);
      setSelected((cur) => (cur ? (rows.find((r) => r.uid === cur.uid) ?? null) : null));
    } catch (e) {
      setError(friendlyError(e));
    }
  };
  useEffect(() => {
    if (can("view_identities")) void load();
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (students ?? []).filter((s) => !f || s.name.toLowerCase().includes(f) || s.email.toLowerCase().includes(f) || (s.section ?? "").toLowerCase() === f);
  }, [students, filter]);

  if (!can("view_identities")) return <p className="text-sm text-slate-600">Seeing the student list needs the "see student names" power.</p>;
  return (
    <div className="space-y-4">
      <PageTitle title="Students" subtitle={students ? `${students.length} ${students.length === 1 ? "student has" : "students have"} signed in. Pick one to see their work, grades and AI use.` : "Loading students…"} />
      <ErrorBanner message={error} />
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div>
          <input aria-label="Search students" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name, email or section" className="mb-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <ul className="max-h-[70vh] space-y-1 overflow-y-auto">
            {shown.map((s) => (
              <li key={s.uid}>
                <button type="button" onClick={() => setSelected(s)} className={`w-full rounded-md px-3 py-2 text-left text-sm ${selected?.uid === s.uid ? "bg-teal-50 font-medium text-ink ring-1 ring-inset ring-teal-600/40" : "bg-surface hover:bg-slate-100"}`}>
                  <span className="block font-medium">{s.name}</span>
                  <span className={`block text-xs ${selected?.uid === s.uid ? "text-slate-600" : "text-slate-500"}`}>{s.email}{s.section ? ` · ${s.section}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        {selected ? <StudentDetail key={selected.uid} courseId={courseId} student={selected} onChanged={load} /> : <p className="text-sm text-slate-500">Pick a student.</p>}
      </div>
    </div>
  );
}

interface AsgRow {
  id: string;
  title: string;
  dueAt: number;
  status: string;
}

function StudentDetail({ courseId, student, onChanged }: { courseId: string; student: Student; onChanged: () => Promise<void> }) {
  const { can } = useAuth();
  const [asgs, setAsgs] = useState<AsgRow[]>([]);
  const [subs, setSubs] = useState<Map<string, { count: number; latest: { submittedAt: number; late: boolean; auto: boolean } }>>(new Map());
  const [grades, setGrades] = useState<Map<string, { total: number; max: number; released: boolean }>>(new Map());
  const [chats, setChats] = useState<Map<string, number>>(new Map());
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    getDocs(collection(db, `courses/${courseId}/assignments`)).then((s) =>
      setAsgs(s.docs.map((d) => ({ id: d.id, title: d.get("title") as string, dueAt: d.get("window.dueAt") as number, status: d.get("status") as string })).sort((a, b) => a.dueAt - b.dueAt)),
    );
    if (can("grade")) {
      getDocs(query(collection(db, "submissions"), where("courseId", "==", courseId), where("uid", "==", student.uid))).then((s) => setSubs(new Map(s.docs.map((d) => [d.get("asgId") as string, d.data() as never]))));
      getDocs(query(collection(db, "grades"), where("courseId", "==", courseId), where("uid", "==", student.uid))).then((s) =>
        setGrades(
          new Map(
            s.docs.map((d) => {
              const qs = Object.values((d.get("questions") as Record<string, { score: number; max: number }> | undefined) ?? {});
              return [d.get("asgId") as string, { total: qs.reduce((a, q) => a + q.score, 0), max: qs.reduce((a, q) => a + q.max, 0), released: Boolean(d.get("released")) }];
            }),
          ),
        ),
      );
    }
    if (can("view_chats")) {
      getDocs(query(collection(db, "chatSessions"), where("courseId", "==", courseId), where("uid", "==", student.uid))).then((s) => {
        const m = new Map<string, number>();
        for (const d of s.docs) m.set(d.get("asgId") as string, (m.get(d.get("asgId") as string) ?? 0) + ((d.get("turnCount") as number) ?? 0));
        setChats(m);
      });
    }
  }, [courseId, student.uid, can]);

  return (
    <section className="rounded-lg border border-slate-200 bg-surface p-5">
      <h2 className="font-semibold text-navy-900">{student.name}</h2>
      <p className="mb-4 text-sm text-slate-500">{student.email}{student.section ? ` · section ${student.section}` : ""}</p>
      <table className="w-full text-left text-sm">
        <thead className="text-xs font-medium text-slate-500">
          <tr><th className="py-2">Assignment</th><th>Submitted</th><th>Graded</th><th>AI turns</th><th>Deadline</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {asgs.map((a) => {
            const sub = subs.get(a.id);
            const g = grades.get(a.id);
            const ext = student.extensions[a.id];
            return (
              <tr key={a.id} className="align-top">
                <td className="py-2 pr-2">{a.title}<span className="block text-xs text-slate-400">{a.status}</span></td>
                <td className="pr-2">{sub ? `v${sub.count}, ${new Date(sub.latest.submittedAt).toLocaleDateString()}${sub.latest.late ? " (late)" : ""}${sub.latest.auto ? " (auto)" : ""}` : <span className="text-slate-400">no</span>}</td>
                <td className="pr-2">{g ? `${g.total}/${g.max}${g.released ? "" : " (hidden)"}` : <span className="text-slate-400">–</span>}</td>
                <td className="pr-2">{chats.get(a.id) ? <Link className="text-teal-600 hover:underline" to={`/admin/courses/${courseId}/chats?asg=${a.id}&uid=${student.uid}`}>{chats.get(a.id)}</Link> : <span className="text-slate-400">0</span>}</td>
                <td>
                  {ext ? <span className="text-amber-700">extended to {formatDue(ext.dueAt)}</span> : <span className="text-slate-600">{formatDue(a.dueAt)}</span>}
                  {can("grant_extensions") && (
                    <button type="button" onClick={() => setEditing(editing === a.id ? null : a.id)} className="ml-2 text-xs text-teal-600 hover:underline">
                      {ext ? "change" : "extend"}
                    </button>
                  )}
                  {editing === a.id && <ExtensionForm courseId={courseId} asg={a} uid={student.uid} current={ext} onDone={async () => { setEditing(null); await onChanged(); }} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function ExtensionForm({ courseId, asg, uid, current, onDone }: { courseId: string; asg: AsgRow; uid: string; current: Extension | undefined; onDone: () => Promise<void> }) {
  const [due, setDue] = useState(toLocalInput(current?.dueAt ?? asg.dueAt + 24 * 3600_000));
  const [reason, setReason] = useState(current?.reason ?? "");
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const dueAt = fromLocalInput(due);
    if (dueAt === null) return setError("Pick a date and time.");
    try {
      await api.setExtension({ courseId, asgId: asg.id, uid, extension: { dueAt, ...(reason.trim() ? { reason: reason.trim() } : {}) } });
      await onDone();
    } catch (err) {
      setError(friendlyError(err));
    }
  }
  async function remove() {
    try {
      await api.setExtension({ courseId, asgId: asg.id, uid, extension: null });
      await onDone();
    } catch (err) {
      setError(friendlyError(err));
    }
  }
  return (
    <form onSubmit={save} className="mt-2 space-y-2 rounded-md bg-slate-50 p-2">
      <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" maxLength={500} className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
      {error && <p className="text-xs text-brick-600">{error}</p>}
      <div className="flex gap-2">
        <button className="rounded bg-ink hover:bg-ink/85 px-2 py-1 text-xs font-semibold text-canvas">Save</button>
        {current && <button type="button" onClick={() => void remove()} className="text-xs text-brick-600">Remove</button>}
      </div>
    </form>
  );
}
