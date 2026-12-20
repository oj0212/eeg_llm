import { Navigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { Mark } from "../components/Icons";
import { ThemeSwitcher } from "../components/ThemeSwitcher";
import { DEMO_ACCOUNTS, demoSignIn, isDemo } from "../lib/demo";
import { useState } from "react";

export function Login() {
  const { session, loading, error, signIn } = useAuth();
  const [demoError, setDemoError] = useState<string | null>(null);
  if (session) return <Navigate to="/" replace />;
  return (
    <div className="flex min-h-screen flex-col bg-canvas px-6">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-16">
        <Mark width={40} height={40} />
        <h1 className="mt-6 text-[28px] font-semibold leading-tight tracking-tight">CNDL Courses</h1>
        <p className="mt-2 text-sm text-slate-500">
          Assignments, a code editor and AI assistants for your course, in one place. Sign in with your BITS Pilani Google account.
        </p>
        {error && <p role="alert" className="mt-5 rounded-lg bg-brick-50 px-3 py-2 text-sm text-brick-600">{error}</p>}
        <button
          type="button"
          disabled={loading}
          onClick={() => void signIn()}
          className="mt-7 w-full rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-canvas shadow-sm hover:bg-ink/85 disabled:opacity-50"
        >
          Sign in with Google
        </button>
        {isDemo && (
          <section aria-label="Demo accounts" className="mt-8 rounded-2xl border border-slate-200 p-2">
            <p className="px-2 pb-1.5 pt-1 text-xs font-medium text-slate-500">Local demo: sign in as</p>
            {demoError && <p role="alert" className="mx-2 mb-2 rounded-lg bg-brick-50 px-3 py-2 text-xs text-brick-600">{demoError}</p>}
            <ul>
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    onClick={() => demoSignIn(a.email, a.name).catch((e: Error) => setDemoError(e.message))}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-100"
                  >
                    <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                      {a.name.replace("Prof. ", "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{a.name}</span>
                      <span className="block text-xs text-slate-500">{a.label}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          Only people on the course roster can sign in. Your activity on the platform, including AI chats, is recorded for teaching and approved research.
        </p>
      </main>
      <footer className="mx-auto w-full max-w-sm pb-8">
        <ThemeSwitcher />
      </footer>
    </div>
  );
}
