import { useEffect, useRef, useState } from "react";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { IconChevronUpDown, IconLogout } from "./Icons";

interface Props {
  name: string;
  email: string | null;
  roleLabel: string;
  onSignOut: () => void;
}

/** The profile button at the bottom of the sidebar, opening a menu with theme and sign out. */
export function AccountMenu({ name, email, roleLabel, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      {open && (
        <div role="menu" aria-label="Account" className="absolute bottom-full left-0 right-0 z-50 mb-2 animate-pop rounded-xl border border-slate-200 bg-surface p-1.5 shadow-xl">
          <div className="px-2.5 pb-2 pt-1.5">
            <p className="truncate text-sm font-medium">{name}</p>
            {email && <p className="truncate text-xs text-slate-500">{email}</p>}
          </div>
          <div className="px-1.5 pb-2">
            <ThemeSwitcher />
          </div>
          <div className="border-t border-slate-200 pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={onSignOut}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-ink"
            >
              <IconLogout width={16} height={16} />
              Sign out
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-slate-200/50"
      >
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-canvas">{initials}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-slate-500">{roleLabel}</span>
        </span>
        <IconChevronUpDown width={16} height={16} className="shrink-0 text-slate-400" />
      </button>
    </div>
  );
}
