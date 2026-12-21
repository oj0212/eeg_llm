import { useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { friendlyError } from "../../lib/errors";

interface Entry {
  id: string;
  actorUid: string;
  action: string;
  target: string;
  details: Record<string, unknown>;
  ts: number;
}

export function AuditLogPage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getDocs(query(collection(db, "auditLog"), orderBy("ts", "desc"), limit(300)))
      .then((s) => setEntries(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Entry, "id">) }))))
      .catch((e) => setError(friendlyError(e)));
    getDocs(collection(db, "users")).then((s) => setNames(new Map(s.docs.map((d) => [d.id, (d.get("name") as string) ?? d.id])))).catch(() => undefined);
  }, []);
  const f = filter.trim().toLowerCase();
  const shown = entries.filter((e) => !f || e.action.includes(f) || e.target.toLowerCase().includes(f) || (names.get(e.actorUid) ?? "").toLowerCase().includes(f));
  return (
    <div className="space-y-4">
      <PageTitle title="Audit log" subtitle="Who changed what, newest first (last 300 entries)." />
      <ErrorBanner message={error} />
      <input aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by action, target or person" className="w-80 rounded-md border border-slate-300 px-3 py-2 text-sm" />
      <table className="w-full rounded-lg border border-slate-200 bg-surface text-left text-sm">
        <thead className="bg-slate-50 text-xs font-medium text-slate-500">
          <tr><th className="px-3 py-2">When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shown.map((e) => (
            <tr key={e.id} className="align-top">
              <td className="px-3 py-2 whitespace-nowrap">{new Date(e.ts).toLocaleString()}</td>
              <td className="pr-3">{names.get(e.actorUid) ?? e.actorUid}</td>
              <td className="pr-3 font-mono text-xs">{e.action}</td>
              <td className="pr-3 font-mono text-xs break-all">{e.target}</td>
              <td className="pr-3 font-mono text-xs break-all text-slate-500">{JSON.stringify(e.details)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
