import { Navigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { Mark } from "../components/Icons";
import { ThemeSwitcher } from "../components/ThemeSwitcher";

export function Login() {
  const { session, loading, error, signIn } = useAuth();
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
          className="mt-7 w-full rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
        >
          Sign in with Google
        </button>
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
