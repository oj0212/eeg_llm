import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { paths } from "@platform/shared";
import { db } from "../firebase";
import type { AssignmentView, GradeEntry } from "../lib/api";

/** Shows the student their grades once released. Before release the rules deny the read, and nothing shows. */
export function ReleasedGrades({ courseId, asgId, uid, view }: { courseId: string; asgId: string; uid: string; view: AssignmentView }) {
  const [grades, setGrades] = useState<{ questions: Record<string, GradeEntry>; latePenaltyPct: number } | null>(null);
  useEffect(() => {
    getDoc(doc(db, paths.grades(courseId, asgId, uid)))
      .then((d) => (d.exists() && d.get("released") ? setGrades({ questions: d.get("questions") ?? {}, latePenaltyPct: d.get("latePenaltyPct") ?? 0 }) : setGrades(null)))
      .catch(() => setGrades(null));
  }, [courseId, asgId, uid]);
  if (!grades) return null;
  const raw = view.questions.reduce((s, q) => s + (grades.questions[q.id]?.score ?? 0), 0);
  const max = view.questions.reduce((s, q) => s + q.points, 0);
  const final = Math.round(raw * (100 - grades.latePenaltyPct)) / 100;
  return (
    <details className="mb-3 rounded-lg border border-teal-600/30 bg-teal-50 px-4 py-3 text-sm" open>
      <summary className="cursor-pointer font-semibold text-navy-900">
        Your grade: {final} / {max}
        {grades.latePenaltyPct > 0 && <span className="font-normal text-brick-600"> (raw {raw}, late penalty {grades.latePenaltyPct}%)</span>}
      </summary>
      <ul className="mt-2 space-y-2">
        {view.questions.map((q, i) => {
          const g = grades.questions[q.id];
          return (
            <li key={q.id}>
              <span className="font-medium">{q.title || `Question ${i + 1}`}:</span> {g ? `${g.score} / ${q.points}` : "not graded"}
              {g?.feedback && <p className="mt-0.5 whitespace-pre-wrap text-slate-700">{g.feedback}</p>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
