import type { Power } from "@platform/shared";

export interface Command {
  id: string;
  label: string;
  /** Where it lives, shown faintly on the right ("Computer Architecture", "Theme"). */
  group: string;
  to?: string;
  action?: "theme-light" | "theme-dark" | "theme-system" | "sign-out";
  keywords?: string;
}

interface Input {
  courses: { id: string; title: string }[];
  staff: boolean;
  can: (p: Power) => boolean;
}

const COURSE_TOOLS: { path: string; label: string; power?: Power }[] = [
  { path: "assignments", label: "Assignments", power: "edit_assignments" },
  { path: "materials", label: "Materials", power: "publish_materials" },
  { path: "chats", label: "Chats", power: "view_chats" },
  { path: "students", label: "Students" },
  { path: "roster", label: "Roster", power: "manage_roster" },
  { path: "experiments", label: "Experiments", power: "manage_experiments" },
  { path: "exports", label: "Exports", power: "export" },
];

/** Everything the command palette can jump to or do, for this user. */
export function buildCommands({ courses, staff, can }: Input): Command[] {
  const out: Command[] = staff
    ? [{ id: "admin", label: "Home", group: "Go to", to: "/admin", keywords: "admin teaching dashboard" }]
    : [{ id: "home", label: "My courses", group: "Go to", to: "/", keywords: "home" }];
  for (const c of courses) {
    out.push({ id: `course:${c.id}`, label: c.title, group: "Course", to: `/courses/${c.id}` });
    if (!staff) continue;
    for (const t of COURSE_TOOLS) {
      if (t.power && !can(t.power)) continue;
      out.push({ id: `tool:${c.id}:${t.path}`, label: t.label, group: c.title, to: `/admin/courses/${c.id}/${t.path}` });
    }
  }
  if (can("manage_powers")) out.push({ id: "staff", label: "Staff and powers", group: "Go to", to: "/admin/staff", keywords: "ta teaching assistants" });
  if (can("manage_admins")) out.push({ id: "ai-models", label: "AI models", group: "Go to", to: "/admin/ai-models", keywords: "openrouter claude gpt gemini key test" });
  if (can("manage_admins")) out.push({ id: "audit", label: "Audit log", group: "Go to", to: "/admin/audit" });
  out.push(
    { id: "theme-light", label: "Light theme", group: "Theme", action: "theme-light", keywords: "appearance mode" },
    { id: "theme-dark", label: "Dark theme", group: "Theme", action: "theme-dark", keywords: "appearance mode night" },
    { id: "theme-system", label: "Use system theme", group: "Theme", action: "theme-system", keywords: "appearance mode auto" },
    { id: "sign-out", label: "Sign out", group: "Account", action: "sign-out", keywords: "log out logout" },
  );
  return out;
}

/** Every word typed must appear in the label, group or keywords; label matches rank first. */
export function filterCommands(cmds: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return cmds;
  const scored: { c: Command; score: number }[] = [];
  for (const c of cmds) {
    const label = c.label.toLowerCase();
    const hay = `${label} ${c.group.toLowerCase()} ${c.keywords ?? ""}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const score = (label.startsWith(words[0]!) ? 0 : label.includes(words[0]!) ? 1 : 2) * 1000 + label.length;
    scored.push({ c, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((x) => x.c);
}
