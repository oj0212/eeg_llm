import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import type { Session } from "../auth/AuthProvider";

export interface CourseRow {
  id: string;
  title: string;
  term: string;
}

/** Students see their enrolled courses; staff see every course. */
export function useCourses(session: Session | null) {
  const [courses, setCourses] = useState<CourseRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      const staff = session.role === "admin" || session.role === "ta";
      const rows = staff
        ? (await getDocs(collection(db, "courses"))).docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseRow, "id">) }))
        : (
            await Promise.all(session.courseIds.map((id) => getDoc(doc(db, "courses", id))))
          ).filter((d) => d.exists()).map((d) => ({ id: d.id, ...(d.data() as Omit<CourseRow, "id">) }));
      if (!cancelled) setCourses(rows.sort((a, b) => a.title.localeCompare(b.title)));
    })().catch((e) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [session]);
  return { courses, error };
}
