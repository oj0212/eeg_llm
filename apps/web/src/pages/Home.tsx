import { Link, Navigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../components/Layout";
import { IconBook } from "../components/Icons";
import { friendlyError } from "../lib/errors";
import { useCourses } from "../lib/useCourses";
import { addressName, greeting } from "../lib/greeting";
import { Skeleton } from "../components/Skeleton";

export function Home() {
  const { session } = useAuth();
  const { courses, error } = useCourses(session);
  // Staff start on their teaching overview, which links to each course's student view too.
  if (session?.role === "admin" || session?.role === "ta") return <Navigate to="/admin" replace />;
  const first = addressName(session?.name ?? "");
  return (
    <>
      <PageTitle title={`${greeting()}, ${first}`} subtitle="Pick a course to see its assignments and materials." />
      <ErrorBanner message={error ? friendlyError(error) : null} />
      {courses === null ? (
        <Skeleton lines={2} title={false} />
      ) : courses.length === 0 ? (
        <p className="text-sm text-slate-600">You are not on any course roster yet. If you expected a course here, ask your instructor to add you.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {courses.map((c) => (
            <li key={c.id}>
              <Link to={`/courses/${c.id}`} className="group flex items-start gap-4 rounded-xl border border-slate-200 bg-surface p-5 shadow-sm hover:border-teal-600">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-600"><IconBook /></span>
                <span>
                  <span className="block font-semibold">{c.title}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{c.term}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
