import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { ErrorBoundary } from "./ErrorBoundary";
import { reportClientError } from "../lib/clientErrors";
import { useAuth } from "../auth/AuthProvider";
import { useCourses } from "../lib/useCourses";
import { NotificationBell } from "./NotificationBell";
import { ConsentGate } from "./ConsentGate";
import { AccountMenu } from "./AccountMenu";
import { CommandPalette, isMac, useCommandHotkey } from "./CommandPalette";
import { IconBook, IconHome, IconMenu, IconSearch, IconShield, IconSidebar, IconSparkle, IconUsers, IconX, Mark } from "./Icons";

const COLLAPSE_KEY = "cndl-sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Assignment pages use the full width for the editor and chat. */
const isWorkspace = (path: string) => /^\/courses\/[^/]+\/(assignments|materials)\/[^/]+/.test(path);

export function Layout() {
  const location = useLocation();
  const { session, signOutUser, can } = useAuth();
  const { courses } = useCourses(session);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const openPalette = useCallback(() => setPalette(true), []);
  useCommandHotkey(openPalette);

  useEffect(() => setDrawer(false), [location.pathname]);
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      // Not remembered in private mode.
    }
  }, [collapsed]);

  if (!session) return null;
  const staff = session.role === "admin" || session.role === "ta";
  const wide = isWorkspace(location.pathname);
  const item = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${isActive ? "bg-surface font-medium text-ink shadow-sm" : "text-slate-600 hover:bg-slate-200/60 hover:text-ink"}`;

  return (
    <div className="min-h-screen lg:flex">
      {/* Small screens: a top bar that opens the sidebar as a drawer. */}
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-sidebar px-3 py-2 lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => setDrawer(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-200/60">
          <IconMenu />
        </button>
        <Link to="/" className="flex items-center gap-2 font-semibold"><Mark />CNDL Courses</Link>
      </div>
      {drawer && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setDrawer(false)} aria-hidden />}

      <aside
        aria-label="Sidebar"
        className={`${drawer ? "fixed inset-y-0 left-0 z-50 flex w-72 shadow-xl" : "max-lg:hidden"} ${collapsed ? "lg:hidden" : "lg:flex"} h-screen shrink-0 flex-col border-r border-slate-200 bg-sidebar lg:sticky lg:top-0 lg:w-64`}
      >
        <div className="flex items-center gap-2 px-4 pb-2 pt-4">
          <Link to="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <Mark />
            CNDL Courses
          </Link>
          <button
            type="button"
            aria-label={drawer ? "Close menu" : "Hide sidebar"}
            onClick={() => (drawer ? setDrawer(false) : setCollapsed(true))}
            className="ml-auto rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 hover:text-ink"
          >
            {drawer ? <IconX /> : <IconSidebar />}
          </button>
        </div>

        <div className="px-3 pt-2">
          <button
            type="button"
            onClick={openPalette}
            className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm text-slate-500 shadow-sm hover:border-slate-300 hover:text-ink"
          >
            <IconSearch width={16} height={16} />
            <span className="flex-1 text-left">Search</span>
            <kbd className="rounded border border-slate-200 px-1.5 font-sans text-[11px] text-slate-500">{isMac() ? "⌘K" : "Ctrl K"}</kbd>
          </button>
        </div>

        <nav aria-label="Main" className="flex-1 space-y-6 overflow-y-auto px-3 py-3">
          <div className="space-y-0.5">
            {staff ? (
              <NavLink to="/admin" end className={item}><IconHome />Home</NavLink>
            ) : (
              <NavLink to="/" end className={item}><IconHome />My courses</NavLink>
            )}
            {(courses ?? []).map((c) => (
              <NavLink key={c.id} to={`/courses/${c.id}`} className={item}>
                <IconBook />
                <span className="truncate">{c.title}</span>
              </NavLink>
            ))}
          </div>
          {(can("manage_powers") || can("manage_admins")) && (
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1 text-xs font-medium text-slate-400">Teaching</p>
              {can("manage_powers") && <NavLink to="/admin/staff" className={item}><IconUsers />Staff</NavLink>}
              {can("manage_admins") && <NavLink to="/admin/ai-models" className={item}><IconSparkle />AI models</NavLink>}
              {can("manage_admins") && <NavLink to="/admin/audit" className={item}><IconShield />Audit log</NavLink>}
            </div>
          )}
        </nav>

        <div className="space-y-1 border-t border-slate-200 p-3">
          <NotificationBell uid={session.user.uid} />
          <AccountMenu
            name={session.name}
            email={session.user.email}
            roleLabel={session.role === "admin" ? "Admin" : session.role === "ta" ? "Teaching assistant" : "Student"}
            onSignOut={() => void signOutUser()}
          />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {collapsed && (
          <button
            type="button"
            aria-label="Show sidebar"
            onClick={() => setCollapsed(false)}
            className="fixed left-3 top-3 z-30 hidden rounded-lg border border-slate-200 bg-surface p-2 text-slate-600 shadow-sm hover:text-ink lg:block"
          >
            <IconSidebar />
          </button>
        )}
        <CommandPalette open={palette} onClose={() => setPalette(false)} courses={courses ?? []} staff={staff} can={can} onSignOut={() => void signOutUser()} />
        <main className={wide ? `px-4 py-4 ${collapsed ? "lg:pl-16" : ""}` : "mx-auto max-w-5xl px-5 py-8 lg:px-10 lg:py-10"}>
          <ConsentGate>
            <ErrorBoundary resetKey={location.pathname} onError={(e, info) => reportClientError(e, info.componentStack ?? undefined)}>
              <Outlet />
            </ErrorBoundary>
          </ConsentGate>
        </main>
      </div>
    </div>
  );
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-prose text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="mb-4 rounded-lg border border-brick-600/30 bg-brick-50 px-4 py-3 text-sm text-brick-600">{message}</p>;
}
