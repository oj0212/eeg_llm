import { Link, NavLink, Outlet, useLocation } from "react-router";
import { ErrorBoundary } from "./ErrorBoundary";
import { reportClientError } from "../lib/clientErrors";
import { useAuth } from "../auth/AuthProvider";
import { NotificationBell } from "./NotificationBell";
import { ConsentGate } from "./ConsentGate";

export function Layout() {
  const location = useLocation();
  const { session, signOutUser, can } = useAuth();
  if (!session) return null;
  const staff = session.role === "admin" || session.role === "ta";
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm ${isActive ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"}`;
  return (
    <div className="min-h-screen">
      <header className="bg-navy-900">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-3">
          <Link to="/" className="font-semibold tracking-tight text-white">CNDL Course Platform</Link>
          <nav className="flex gap-1">
            <NavLink to="/" end className={link}>My courses</NavLink>
            {staff && <NavLink to="/admin" className={link}>Admin</NavLink>}
            {can("manage_powers") && <NavLink to="/admin/staff" className={link}>Staff</NavLink>}
            {can("manage_admins") && <NavLink to="/admin/audit" className={link}>Audit log</NavLink>}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <NotificationBell uid={session.user.uid} />
            <span className="hidden text-sm text-white/70 sm:inline">{session.name}</span>
            <button type="button" onClick={() => void signOutUser()} className="rounded-md px-3 py-1.5 text-sm text-white/80 hover:bg-white/10">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <ConsentGate>
          <ErrorBoundary resetKey={location.pathname} onError={(e, info) => reportClientError(e, info.componentStack ?? undefined)}>
            <Outlet />
          </ErrorBoundary>
        </ConsentGate>
      </main>
    </div>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold text-navy-900">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="mb-4 rounded-md border border-brick-600/30 bg-brick-50 px-4 py-3 text-sm text-brick-600">{message}</p>;
}
