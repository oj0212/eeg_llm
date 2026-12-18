import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../components/Layout";
import { friendlyError } from "../lib/errors";
import { useCourses } from "../lib/useCourses";

export function Home() {
  const { session } = useAuth();
  const { courses, error } = useCourses(session);
  return (
    <>
      <PageTitle title="My courses" />
      <ErrorBanner message={error ? friendlyError(error) : null} />
      {courses === null ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : courses.length === 0 ? (
        <p className="text-sm text-slate-600">You are not enrolled in any course yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {courses.map((c) => (
            <li key={c.id}>
              <Link to={`/courses/${c.id}`} className="block rounded-lg border border-slate-200 bg-white p-5 hover:border-teal-600">
                <p className="font-semibold text-navy-900">{c.title}</p>
                <p className="mt-1 text-sm text-slate-500">{c.term}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
