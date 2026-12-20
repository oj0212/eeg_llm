import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { buildCommands, filterCommands, type Command } from "../lib/commands";
import { setPref } from "../lib/theme";
import type { Power } from "@platform/shared";
import { IconSearch } from "./Icons";

export const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

interface Props {
  open: boolean;
  onClose: () => void;
  courses: { id: string; title: string }[];
  staff: boolean;
  can: (p: Power) => boolean;
  onSignOut: () => void;
}

/** Ctrl/Cmd+K: jump to any course or tool, switch theme, sign out. */
export function CommandPalette({ open, onClose, courses, staff, can, onSignOut }: Props) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const all = useMemo(() => buildCommands({ courses, staff, can }), [courses, staff, can]);
  const results = useMemo(() => filterCommands(all, query), [all, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);
  useEffect(() => setActive(0), [query]);

  if (!open) return null;

  function run(c: Command) {
    onClose();
    if (c.to) navigate(c.to);
    else if (c.action === "sign-out") onSignOut();
    else if (c.action) setPref(c.action.replace("theme-", "") as "light" | "dark" | "system");
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/30 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl animate-pop overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-xl"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4">
          <IconSearch className="shrink-0 text-slate-400" />
          <input
            ref={input}
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-activedescendant={results[active] ? `cmd-${results[active]!.id}` : undefined}
            aria-label="Search courses, pages and commands"
            placeholder="Search courses, pages and commands"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && results[active]) {
                e.preventDefault();
                run(results[active]!);
              }
            }}
            className="h-14 w-full bg-transparent text-[15px] outline-none focus-visible:outline-none"
          />
          <kbd className="hidden rounded-md border border-slate-200 px-1.5 py-0.5 font-sans text-[11px] text-slate-500 sm:block">Esc</kbd>
        </div>
        <ul id="command-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">Nothing matches “{query}”.</li>}
          {results.map((c, i) => (
            <li
              key={c.id}
              id={`cmd-${c.id}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => run(c)}
              className={`flex cursor-pointer items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-sm ${i === active ? "bg-slate-100 text-ink" : "text-slate-700"}`}
            >
              <span className="truncate">{c.label}</span>
              <span className="shrink-0 truncate text-xs text-slate-500">{c.group}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Opens the palette on Ctrl+K / Cmd+K anywhere in the app. */
export function useCommandHotkey(onOpen: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen]);
}
