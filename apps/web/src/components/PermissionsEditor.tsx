import {
  ACCESS_MODES,
  LANGUAGES,
  MODEL_KEYS,
  type PermissionOverrides,
  type ResolvedPermissions,
} from "@platform/shared";
import { ACCESS_MODE_LABELS, FIELD_LABELS, parseLimit, setOverride, toggleInList, type Field } from "../lib/permissionsEditor";

interface Props {
  value: PermissionOverrides;
  /** What this level inherits when a field is not set. */
  inheritedFrom: ResolvedPermissions;
  onChange: (next: PermissionOverrides) => void;
  materials: { id: string; title: string }[];
  levelName: string;
}

/** Stored now, enforced when the Phase 3 code runner and editor land. */
const PHASE3_FIELDS: Field[] = ["editorRun", "editorMaxRuns", "editorExternalPaste"];

const MODEL_LABELS = { claude: "Claude", gpt: "GPT", gemini: "Gemini" };
const LANG_LABELS = { python: "Python", javascript: "JavaScript", c: "C", cpp: "C++", java: "Java" };

function describe(field: Field, v: ResolvedPermissions): string {
  const value = v[field];
  if (value === null) return "unlimited";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "none";
  if (typeof value === "object") return value.mode === "list" ? `${value.ids.length} selected` : value.mode;
  if (field === "accessMode") return ACCESS_MODE_LABELS[value as keyof typeof ACCESS_MODE_LABELS];
  return String(value);
}

export function PermissionsEditor({ value, inheritedFrom, onChange, materials, levelName }: Props) {
  const row = (field: Field, control: React.ReactNode) => {
    const overridden = value[field] !== undefined;
    return (
      <div key={field} className={`grid grid-cols-[11rem_1fr_auto] items-start gap-3 rounded-md px-3 py-2 ${overridden ? "bg-teal-50" : ""}`}>
        <span className="pt-1 text-sm text-slate-700">
          {FIELD_LABELS[field]}
          {PHASE3_FIELDS.includes(field) && <span className="block text-xs text-slate-400">applies once the code editor ships</span>}
        </span>
        <div className="min-w-0">{overridden ? control : <span className="text-sm text-slate-400">Inherits: {describe(field, inheritedFrom)}</span>}</div>
        {overridden ? (
          <button type="button" onClick={() => onChange(setOverride(value, field, undefined))} className="text-xs text-slate-500 hover:underline">
            Inherit
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onChange(setOverride(value, field, structuredClone(inheritedFrom[field]) as never))}
            className="text-xs text-teal-600 hover:underline"
          >
            Override
          </button>
        )}
      </div>
    );
  };

  const p = { ...inheritedFrom, ...value } as ResolvedPermissions;
  const allowDeny = (field: "llmEnabled" | "llmContextQuestion" | "llmContextCode" | "materialsDownload" | "editorRun") => (
    <select value={p[field]} onChange={(e) => onChange(setOverride(value, field, e.target.value as "allow" | "deny"))} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
      <option value="allow">Allow</option>
      <option value="deny">Deny</option>
    </select>
  );
  const limit = (field: "llmMaxTurns" | "llmMaxTokensPerDay" | "editorMaxRuns") => (
    <input
      type="text"
      inputMode="numeric"
      aria-label={FIELD_LABELS[field]}
      defaultValue={p[field] ?? ""}
      placeholder="blank = unlimited"
      onBlur={(e) => {
        const parsed = parseLimit(e.target.value);
        if (parsed !== "invalid") onChange(setOverride(value, field, parsed));
        else e.target.value = String(p[field] ?? "");
      }}
      className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm"
    />
  );

  return (
    <fieldset className="space-y-1">
      <legend className="mb-2 text-sm font-semibold text-navy-900">{levelName} permissions</legend>
      {row("llmEnabled", allowDeny("llmEnabled"))}
      {row(
        "llmModels",
        <div className="flex flex-wrap gap-3">
          {MODEL_KEYS.map((m) => (
            <label key={m} className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={p.llmModels.includes(m)} onChange={(e) => onChange(setOverride(value, "llmModels", toggleInList(p.llmModels, m, e.target.checked, MODEL_KEYS)))} />
              {MODEL_LABELS[m]}
            </label>
          ))}
        </div>,
      )}
      {row("llmMaxTurns", limit("llmMaxTurns"))}
      {row("llmMaxTokensPerDay", limit("llmMaxTokensPerDay"))}
      {row("llmContextQuestion", allowDeny("llmContextQuestion"))}
      {row("llmContextCode", allowDeny("llmContextCode"))}
      {row(
        "materialsVisible",
        <div className="space-y-2">
          <select
            value={p.materialsVisible.mode}
            onChange={(e) => {
              const mode = e.target.value as "all" | "none" | "list";
              onChange(setOverride(value, "materialsVisible", mode === "list" ? { mode, ids: [] } : { mode }));
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            <option value="all">All published</option>
            <option value="none">None</option>
            <option value="list">Only these…</option>
          </select>
          {p.materialsVisible.mode === "list" && (
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {materials.map((m) => {
                const ids = p.materialsVisible.mode === "list" ? p.materialsVisible.ids : [];
                return (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={ids.includes(m.id)}
                      onChange={(e) => onChange(setOverride(value, "materialsVisible", { mode: "list", ids: toggleInList(ids, m.id, e.target.checked, materials.map((x) => x.id)) }))}
                    />
                    {m.title}
                  </label>
                );
              })}
              {materials.length === 0 && <p className="text-xs text-slate-500">No materials uploaded yet.</p>}
            </div>
          )}
        </div>,
      )}
      {row("materialsDownload", allowDeny("materialsDownload"))}
      {row("editorRun", allowDeny("editorRun"))}
      {row("editorMaxRuns", limit("editorMaxRuns"))}
      {row(
        "editorExternalPaste",
        <select value={p.editorExternalPaste} onChange={(e) => onChange(setOverride(value, "editorExternalPaste", e.target.value as "allow" | "deny" | "log"))} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
          <option value="allow">Allow</option>
          <option value="log">Allow and log</option>
          <option value="deny">Block</option>
        </select>,
      )}
      {row(
        "languages",
        <div className="flex flex-wrap gap-3">
          {LANGUAGES.map((l) => (
            <label key={l} className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                checked={p.languages.includes(l)}
                disabled={p.languages.length === 1 && p.languages.includes(l)}
                onChange={(e) => onChange(setOverride(value, "languages", toggleInList(p.languages, l, e.target.checked, LANGUAGES)))}
              />
              {LANG_LABELS[l]}
            </label>
          ))}
        </div>,
      )}
      {row(
        "accessMode",
        <select value={p.accessMode} onChange={(e) => onChange(setOverride(value, "accessMode", e.target.value as ResolvedPermissions["accessMode"]))} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
          {ACCESS_MODES.map((m) => (
            <option key={m} value={m}>{ACCESS_MODE_LABELS[m]}</option>
          ))}
        </select>,
      )}
    </fieldset>
  );
}
