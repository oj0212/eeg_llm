import { Navigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";

export function Login() {
  const { session, loading, error, signIn } = useAuth();
  if (session) return <Navigate to="/" replace />;
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-900 px-6">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-xl">
        <h1 className="text-xl font-semibold text-navy-900">CNDL Course Platform</h1>
        <p className="mt-2 text-sm text-slate-600">Sign in with your BITS Pilani Google account. Only students on the course roster can sign in.</p>
        {error && <p role="alert" className="mt-4 rounded-md bg-brick-50 px-3 py-2 text-sm text-brick-600">{error}</p>}
        <button
          type="button"
          disabled={loading}
          onClick={() => void signIn()}
          className="mt-6 w-full rounded-md bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-600/90 disabled:opacity-50"
        >
          Sign in with Google
        </button>
        <p className="mt-6 text-xs leading-relaxed text-slate-500">
          This platform records your activity, including AI chats, for teaching and approved research.
        </p>
      </div>
    </div>
  );
}
