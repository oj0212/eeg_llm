import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { CONSENT_VERSION, DENY_MESSAGES, paths, type Answer } from "@platform/shared";
import { db } from "../firebase";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/Layout";
import { AnswerEditor } from "../components/AnswerEditor";
import { ChatPanel } from "../components/ChatPanel";
import { Markdown } from "../components/Markdown";
import { api, type AssignmentView } from "../lib/api";
import { clientSessionId } from "../lib/clientSession";
import { createSaver, formatDue, isAnswered, withAnswer, type Answers } from "../lib/drafts";
import { friendlyError } from "../lib/errors";

type SaveState = "idle" | "saving" | "saved" | "error";

export function AssignmentPage() {
  const { courseId = "", asgId = "" } = useParams();
  const { session } = useAuth();
  const uid = session!.user.uid;
  const [view, setView] = useState<AssignmentView | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [locked, setLocked] = useState(false);
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [confirming, setConfirming] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const answersRef = useRef<Answers>({});

  const draftPath = paths.draft(courseId, asgId, uid);
  const saver = useMemo(
    () =>
      createSaver<Answers>(
        (value) => setDoc(doc(db, draftPath), { uid, courseId, asgId, answers: value, updatedAt: Date.now() }),
        setSaveState,
      ),
    [draftPath, uid, courseId, asgId],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const [v, draft] = await Promise.all([
        api.getAssignmentView({ courseId, asgId, clientSessionId: clientSessionId() }),
        getDoc(doc(db, draftPath)),
      ]);
      setView(v.data);
      const saved = (draft.get("answers") as Answers | undefined) ?? {};
      answersRef.current = saved;
      setAnswers(saved);
      setLocked(Boolean(draft.get("locked")));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [courseId, asgId, draftPath]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onLeave = () => void saver.flush();
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      void saver.flush();
    };
  }, [saver]);

  const update = (qId: string, patch: Answer) => {
    const next = withAnswer(answersRef.current, qId, patch);
    answersRef.current = next;
    setAnswers(next);
    saver.schedule(next);
  };

  async function submit() {
    setConfirming(false);
    setError(null);
    try {
      await saver.flush();
      const r = await api.submitAssignment({ courseId, asgId, clientSessionId: clientSessionId() });
      if (!r.data.ok) {
        setError(r.data.messages[0] ?? "Could not submit.");
        return;
      }
      setReceipt(
        `Submitted (version ${r.data.version}) at ${new Date(r.data.submittedAt).toLocaleString()}${r.data.late ? `, late: ${r.data.latePenaltyPct}% penalty` : ""}.`,
      );
      await load();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (error && !view) return <ErrorBanner message={error} />;
  if (!view) return <p className="text-sm text-slate-500">Loading…</p>;
  const a = view.assignment;
  if (a.needsCode) return <CodeEntry courseId={courseId} asgId={asgId} title={a.title} onUnlocked={load} />;

  const q = view.questions[current];
  const editable = a.canAttempt && !locked;
  const answeredCount = view.questions.filter((x) => isAnswered(answers[x.id])).length;
  const consentAccepted = session?.role !== "student" || (session.consent?.version === CONSENT_VERSION && session.consent.accepted);
  const limitReached = a.maxSubmissions !== null && view.submissions >= a.maxSubmissions;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link to={`/courses/${courseId}`} className="text-sm text-teal-600 hover:underline">Back to course</Link>
        <h1 className="mr-auto text-xl font-semibold text-navy-900">{a.title}</h1>
        <PhaseBadge phase={a.phase} />
        <span className="text-sm text-slate-600">Due {formatDue(a.window.dueAt)}</span>
        <span className="text-xs text-slate-500" aria-live="polite">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Draft saved" : saveState === "error" ? "Not saved, retrying on next edit" : ""}
        </span>
      </div>
      {a.phase === "late" && <p className="mb-3 rounded-md bg-brick-50 px-4 py-2 text-sm text-brick-600">Past the due time. Submitting now costs {a.latePenaltyPctNow}%.</p>}
      {!a.canAttempt && a.denyReasons.length > 0 && <p className="mb-3 rounded-md bg-slate-100 px-4 py-2 text-sm text-slate-700">{DENY_MESSAGES[a.denyReasons[0]!]}</p>}
      <ErrorBanner message={error} />
      {receipt && <p className="mb-3 rounded-md bg-teal-50 px-4 py-2 text-sm text-teal-600">{receipt}</p>}

      <div className="grid gap-4 lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,26rem)]">
        <nav aria-label="Questions" className="space-y-1">
          {view.questions.map((x, i) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setCurrent(i)}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${i === current ? "bg-navy-900 text-white" : "bg-white text-slate-700 hover:bg-slate-100"}`}
            >
              <span className="truncate">{x.title || `Question ${i + 1}`}</span>
              {isAnswered(answers[x.id]) && <span aria-label="answered" className={i === current ? "text-teal-50" : "text-teal-600"}>●</span>}
            </button>
          ))}
          <div className="pt-4">
            <p className="mb-2 text-xs text-slate-500">
              {answeredCount} of {view.questions.length} answered · {view.submissions} submission{view.submissions === 1 ? "" : "s"}
              {a.maxSubmissions !== null && ` of ${a.maxSubmissions}`}
            </p>
            <button
              type="button"
              disabled={!a.canAttempt || limitReached}
              onClick={() => setConfirming(true)}
              className="w-full rounded-md bg-teal-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              {view.submissions > 0 ? "Resubmit" : "Submit"}
            </button>
          </div>
        </nav>

        <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-5">
          {!q ? (
            <p className="text-sm text-slate-500">This assignment has no questions yet.</p>
          ) : !q.visible ? (
            <p className="text-sm text-slate-600">{q.denyReasons[0] ? DENY_MESSAGES[q.denyReasons[0]] : "Not available."}</p>
          ) : (
            <>
              <div className="mb-4 flex items-baseline justify-between gap-4">
                <h2 className="font-semibold text-navy-900">{q.title || `Question ${current + 1}`}</h2>
                <span className="shrink-0 text-xs text-slate-500">{q.points} points</span>
              </div>
              <div className="mb-5"><Markdown>{q.prompt ?? ""}</Markdown></div>
              <AnswerEditor question={q} answer={answers[q.id]} disabled={!editable} onChange={(patch) => update(q.id, patch)} />
            </>
          )}
        </section>

        {q?.visible ? (
          <ChatPanel
            key={q.id}
            uid={uid}
            courseId={courseId}
            asgId={asgId}
            question={q}
            consentAccepted={consentAccepted}
            getCode={q.type === "code" ? () => answersRef.current[q.id]?.code ?? q.starterCode ?? undefined : undefined}
          />
        ) : (
          <div />
        )}
      </div>

      {confirming && (
        <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="fixed inset-0 z-30 flex items-center justify-center bg-navy-900/40 p-6">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h2 id="confirm-title" className="font-semibold text-navy-900">Submit this assignment?</h2>
            <p className="mt-2 text-sm text-slate-600">
              You have answered {answeredCount} of {view.questions.length} questions.
              {a.phase === "late" && ` This submission is late (${a.latePenaltyPctNow}% penalty).`}
              {a.maxSubmissions !== null && ` You can submit ${a.maxSubmissions - view.submissions} more time(s).`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="button" onClick={() => void submit()} className="rounded-md bg-teal-600 px-4 py-2 text-sm font-semibold text-white">Submit</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PhaseBadge({ phase }: { phase: AssignmentView["assignment"]["phase"] }) {
  const style = { open: "bg-teal-50 text-teal-600", late: "bg-brick-50 text-brick-600", closed: "bg-slate-100 text-slate-600", not_open: "bg-navy-50 text-navy-700" }[phase];
  const label = { open: "Open", late: "Late period", closed: "Closed", not_open: "Not open yet" }[phase];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${style}`}>{label}</span>;
}

function CodeEntry({ courseId, asgId, title, onUnlocked }: { courseId: string; asgId: string; title: string; onUnlocked: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const r = await api.unlockAssignment({ courseId, asgId, code, clientSessionId: clientSessionId() });
      if (r.data.ok) await onUnlocked();
      else setMessage(r.data.message);
    } catch (err) {
      setMessage(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center">
      <h1 className="font-semibold text-navy-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">Enter the access code shown in the lab.</p>
      <input
        aria-label="Access code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoFocus
        autoComplete="off"
        maxLength={20}
        className="mt-4 w-full rounded-md border border-slate-300 px-3 py-3 text-center font-mono text-2xl tracking-[0.3em] uppercase"
      />
      {message && <p role="alert" className="mt-3 text-sm text-brick-600">{message}</p>}
      <button disabled={busy || code.trim() === ""} className="mt-4 w-full rounded-md bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        Unlock
      </button>
    </form>
  );
}
