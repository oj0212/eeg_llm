import { useMemo, useState } from "react";
import { DENY_MESSAGES, resolveAccess, type Assignment, type PermissionOverrides } from "@platform/shared";
import type { EditableQuestion } from "../lib/api";
import { fromLocalInput, toLocalInput } from "../lib/materials";

/** "Preview as student": runs the same permission engine the server uses, for any section and moment. */
export function StudentPreview({ assignment, questions, courseDefaults, labNetworks }: { assignment: Assignment; questions: EditableQuestion[]; courseDefaults: PermissionOverrides; labNetworks: string[] }) {
  const [when, setWhen] = useState(toLocalInput(Date.now()));
  const [section, setSection] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [inLab, setInLab] = useState(false);

  const rows = useMemo(() => {
    const now = fromLocalInput(when) ?? Date.now();
    const labIp = labNetworks[0]?.split("/")[0];
    const base = {
      courseDefaults,
      labNetworks,
      assignment,
      student: { uid: "preview", section: section.trim() || undefined },
      access: { ip: inLab ? labIp : "198.51.100.1", codeUnlocked: unlocked },
      now,
    };
    return questions.map((q, i) => {
      const d = resolveAccess({ ...base, questionOverrides: q.permissions });
      const models = d.canAttempt && d.permissions.llmEnabled === "allow" ? d.permissions.llmModels : [];
      return { id: q.id, label: q.title || `Question ${i + 1}`, d, models };
    });
  }, [when, section, unlocked, inLab, assignment, questions, courseDefaults, labNetworks]);

  return (
    <section className="rounded-lg border border-slate-200 bg-surface p-5">
      <h2 className="font-semibold text-navy-900">Preview as student</h2>
      <p className="mt-1 text-sm text-slate-600">Uses the same rules as the server. Change the moment and situation to check what a student would get.</p>
      <div className="mt-4 flex flex-wrap items-end gap-4 text-sm">
        <label>At<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="ml-2 rounded-md border border-slate-300 px-2 py-1" /></label>
        <label>Section<input value={section} onChange={(e) => setSection(e.target.value)} placeholder="any" className="ml-2 w-20 rounded-md border border-slate-300 px-2 py-1" /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={unlocked} onChange={(e) => setUnlocked(e.target.checked)} />Entered lab code</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={inLab} disabled={labNetworks.length === 0} onChange={(e) => setInLab(e.target.checked)} />On lab network</label>
      </div>
      <table className="mt-4 w-full text-left text-sm">
        <thead className="text-xs font-medium text-slate-500">
          <tr><th className="py-2">Question</th><th>Can work on it</th><th>AI models</th><th>Why not</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="py-2 pr-3">{r.label}</td>
              <td className={r.d.canAttempt ? "text-teal-600" : "text-brick-600"}>{r.d.canAttempt ? "Yes" : r.d.canView ? "View only" : "No"}</td>
              <td>{r.models.length ? r.models.join(", ") : "None"}</td>
              <td className="text-slate-600">{r.d.denyReasons.map((x) => DENY_MESSAGES[x]).join(" ")}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} className="py-3 text-slate-500">Add questions to preview them.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
