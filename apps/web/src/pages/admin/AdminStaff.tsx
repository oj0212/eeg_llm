import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { DELEGABLE_POWERS, type DelegablePower, type PowerSwitches, type Role } from "@platform/shared";
import { db, functions } from "../../firebase";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { friendlyError } from "../../lib/errors";

const setStaff = httpsCallable<{ targetUid: string; role?: Role; powers?: PowerSwitches }, unknown>(functions, "setStaff");

export const POWER_LABELS: Record<DelegablePower, string> = {
  grade: "Grade submissions",
  release_grades: "Release grades",
  view_chats: "View student chats",
  view_identities: "See student names in chats",
  export: "Export data",
  edit_assignments: "Create and edit assignments",
  publish_materials: "Upload and publish materials",
  grant_extensions: "Grant extensions",
  manage_experiments: "Manage experiments",
  manage_roster: "Manage the roster",
};

interface StaffRow {
  uid: string;
  name: string;
  email: string;
  role: Role;
  powers: PowerSwitches;
}

export function PowerToggles({ row, busy, onToggle }: { row: StaffRow; busy: boolean; onToggle: (p: DelegablePower, on: boolean) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {DELEGABLE_POWERS.map((p) => {
        const on = row.powers[p] !== false;
        return (
          <label key={p} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={on} disabled={busy} onChange={(e) => onToggle(p, e.target.checked)} />
            {POWER_LABELS[p]}
          </label>
        );
      })}
    </div>
  );
}

export function AdminStaff() {
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "users"), where("role", "in", ["ta", "admin"])),
        (snap) =>
          setRows(
            snap.docs
              .map((d) => {
                const data = d.data() as Partial<Omit<StaffRow, "uid">>;
                return { uid: d.id, name: data.name ?? "", email: data.email ?? "", role: data.role ?? "student", powers: data.powers ?? {} };
              })
              .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)),
          ),
        (e) => setError(friendlyError(e)),
      ),
    [],
  );

  async function change(uid: string, req: { role?: Role; powers?: PowerSwitches }) {
    setBusy(uid);
    setError(null);
    try {
      await setStaff({ targetUid: uid, ...req });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageTitle title="Staff" subtitle="TAs start with every power. Switch any off; changes apply within seconds and are logged." />
      <ErrorBanner message={error} />
      <ul className="space-y-4">
        {rows.map((r) => (
          <li key={r.uid} className="rounded-lg border border-slate-200 bg-surface p-5">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <div className="mr-auto">
                <p className="font-medium text-navy-900">{r.name}</p>
                <p className="text-xs text-slate-500">{r.email}</p>
              </div>
              <select
                aria-label={`Role for ${r.name}`}
                value={r.role}
                disabled={busy === r.uid}
                onChange={(e) => void change(r.uid, { role: e.target.value as Role })}
                className="rounded-md border border-slate-300 px-2 py-1 text-sm"
              >
                <option value="admin">Admin</option>
                <option value="ta">TA</option>
                <option value="student">Student</option>
              </select>
            </div>
            {r.role === "ta" ? (
              <PowerToggles row={r} busy={busy === r.uid} onToggle={(p, on) => void change(r.uid, { powers: { [p]: on } })} />
            ) : (
              <p className="text-sm text-slate-500">Admins hold every power.</p>
            )}
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-slate-500">No staff yet. Add TAs through the roster with role "ta".</li>}
      </ul>
    </>
  );
}
