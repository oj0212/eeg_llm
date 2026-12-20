import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { CONSENT_VERSION, DENY_MESSAGES, paths, type Answer } from "@platform/shared";
import { db } from "../firebase";
import { useAuth } from "../auth/AuthProvider";
import { ErrorBanner } from "../components/Layout";
import { IconChevronLeft } from "../components/Icons";
import { ChatPanel } from "../components/ChatPanel";
import { MaterialsPane } from "../components/MaterialsPane";
import { Workspace } from "../components/Workspace";
import { ReleasedGrades } from "../components/ReleasedGrades";
import { emptyOutput, type OutputState } from "../components/OutputPane";
import { codeOf, languageOf } from "../components/AnswerEditor";
import { api, type AssignmentView, type StudentQuestionView } from "../lib/api";
import { clientSessionId } from "../lib/clientSession";
import { clipboard } from "../lib/clipboard";
import { createSaver, formatDue, isAnswered, withAnswer, type Answers } from "../lib/drafts";
import { friendlyError } from "../lib/errors";
import { SNAPSHOT_MS, useTelemetry } from "../lib/useTelemetry";
import { pythonRunner } from "../runner/pythonRunner";
import { RUNNABLE } from "../editor/languages";
import { Skeleton } from "../components/Skeleton";

type SaveState = "idle" | "saving" | "saved" | "error";

export function AssignmentPage() {
  const { courseId = "", asgId = "" } = useParams();
  const { session } = useAuth();
  const uid = session!.user.uid;
  const isStudent = session?.role === "student";
  const [view, setView] = useState<AssignmentView | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [locked, setLocked] = useState(false);
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [confirming, setConfirming] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [output, setOutput] = useState<OutputState>(emptyOutput);
  const [stdin, setStdin] = useState("");
  const [runsLeft, setRunsLeft] = useState<number | null>(null);
  const [pythonReady, setPythonReady] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const answersRef = useRef<Answers>({});
  const lastSnapshot = useRef(new Map<string, string>());
  const telemetry = useTelemetry(courseId, asgId, isStudent);

  const draftPath = paths.draft(courseId, asgId, uid);
  const saver = useMemo(
    () => createSaver<Answers>((value) => setDoc(doc(db, draftPath), { uid, courseId, asgId, answers: value, updatedAt: Date.now() }), setSaveState),
    [draftPath, uid, courseId, asgId],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const [v, draft] = await Promise.all([api.getAssignmentView({ courseId, asgId, clientSessionId: clientSessionId() }), getDoc(doc(db, draftPath))]);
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

  // Page-wide copy tracking (internal vs external pastes) and Python warm-up for code assignments.
  useEffect(() => clipboard.attach(document), []);
  const hasCode = view?.questions.some((q) => q.type === "code" && q.visible) ?? false;
  useEffect(() => {
    if (!hasCode) return;
    const r = pythonRunner();
    r.warmUp();
    return r.onReady(setPythonReady);
  }, [hasCode]);

  useEffect(() => {
    const onLeave = () => void saver.flush();
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      void saver.flush();
    };
  }, [saver]);

  const q = view?.questions[current];

  const snapshot = useCallback(
    (question: StudentQuestionView | undefined) => {
      if (!question || question.type !== "code" || !question.visible) return;
      const a = answersRef.current[question.id];
      const code = codeOf(question, a);
      if (lastSnapshot.current.get(question.id) === code) return;
      lastSnapshot.current.set(question.id, code);
      telemetry.log(question.id, { type: "snapshot", clientTs: Date.now(), language: languageOf(question, a), code });
    },
    [telemetry],
  );

  // Periodic snapshots of the current code question; focus loss/regain on any visible question.
  useEffect(() => {
    if (!q?.visible) return;
    const id = setInterval(() => snapshot(q), SNAPSHOT_MS);
    const onVisibility = () => telemetry.log(q.id, { type: "focus", clientTs: Date.now(), state: document.visibilityState === "hidden" ? "lost" : "regained" });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
      snapshot(q);
    };
  }, [q, snapshot, telemetry]);

  const update = (qId: string, patch: Answer) => {
    const question = view?.questions.find((x) => x.id === qId);
    if (question?.type === "code" && patch.language && patch.language !== languageOf(question, answersRef.current[qId])) {
      telemetry.log(qId, { type: "language", clientTs: Date.now(), language: patch.language });
    }
    const next = withAnswer(answersRef.current, qId, patch);
    answersRef.current = next;
    setAnswers(next);
    saver.schedule(next);
  };

  const run = useCallback(
    async (question: StudentQuestionView) => {
      const a = answersRef.current[question.id];
      const language = languageOf(question, a);
      if (!RUNNABLE.has(language)) return;
      setOutput({ ...emptyOutput, status: "loading" });
      try {
        const gate = await api.startRun({ courseId, asgId, qId: question.id, language, clientSessionId: clientSessionId() });
        if (!gate.data.allowed) {
          setOutput({ ...emptyOutput, status: "error", note: gate.data.messages[0] ?? "Running is not allowed." });
          return;
        }
        setRunsLeft(gate.data.runsLeft);
      } catch (e) {
        setOutput({ ...emptyOutput, status: "error", note: friendlyError(e) });
        return;
      }
      snapshot(question);
      setOutput({ ...emptyOutput, status: "running" });
      const result = await pythonRunner().run(codeOf(question, a), stdin, (stream, text) =>
        setOutput((o) => {
          const chunks = [...o.chunks];
          const last = chunks[chunks.length - 1];
          if (last && last.stream === stream) chunks[chunks.length - 1] = { stream, text: last.text + text };
          else chunks.push({ stream, text });
          return { ...o, chunks };
        }),
      );
      setOutput((o) => ({
        ...o,
        status: result.timedOut ? "timeout" : result.ok ? "done" : "error",
        durationMs: result.durationMs,
        note: result.truncated ? "\n[output truncated at 100,000 characters]" : null,
      }));
      telemetry.log(question.id, {
        type: "run",
        clientTs: Date.now(),
        language,
        ok: result.ok,
        timedOut: result.timedOut,
        durationMs: Math.min(result.durationMs, 600_000),
        stdoutChars: result.stdout.length,
        stderr: result.stderr.slice(0, 4000),
      });
    },
    [courseId, asgId, stdin, snapshot, telemetry],
  );

  async function submit() {
    setConfirming(false);
    setError(null);
    try {
      view?.questions.forEach((x) => snapshot(x));
      await Promise.all([saver.flush(), telemetry.flushAll()]);
      const r = await api.submitAssignment({ courseId, asgId, clientSessionId: clientSessionId() });
      if (!r.data.ok) {
        setError(r.data.messages[0] ?? "Could not submit.");
        return;
      }
      setReceipt(`Submitted (version ${r.data.version}) at ${new Date(r.data.submittedAt).toLocaleString()}${r.data.late ? `, late: ${r.data.latePenaltyPct}% penalty` : ""}.`);
      await load();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (error && !view) return <ErrorBanner message={error} />;
  if (!view) return <Skeleton lines={4} />;
  const a = view.assignment;
  if (a.needsCode) return <CodeEntry courseId={courseId} asgId={asgId} title={a.title} onUnlocked={load} />;

  const editable = a.canAttempt && !locked;
  const answeredCount = view.questions.filter((x) => isAnswered(answers[x.id])).length;
  const consentAccepted = !isStudent || (session?.consent?.version === CONSENT_VERSION && session.consent.accepted);
  const limitReached = a.maxSubmissions !== null && view.submissions >= a.maxSubmissions;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link to={`/courses/${courseId}`} className="flex items-center gap-1 rounded-lg py-1 pr-2 text-sm text-slate-500 hover:text-ink">
          <IconChevronLeft width={16} height={16} />
          Back to course
        </Link>
        <h1 className="mr-auto text-lg font-semibold tracking-tight">{a.title}</h1>
        <PhaseBadge phase={a.phase} />
        <span className="text-sm text-slate-500">Due {formatDue(a.window.dueAt)}</span>
        <span className="text-xs text-slate-500" aria-live="polite">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Draft saved" : saveState === "error" ? "Not saved, retrying on next edit" : ""}
        </span>
      </div>
      {a.phase === "late" && <p className="mb-3 rounded-md bg-brick-50 px-4 py-2 text-sm text-brick-600">Past the due time. Submitting now costs {a.latePenaltyPctNow}%.</p>}
      {!a.canAttempt && a.denyReasons.length > 0 && <p className="mb-3 rounded-md bg-slate-100 px-4 py-2 text-sm text-slate-700">{DENY_MESSAGES[a.denyReasons[0]!]}</p>}
      <ErrorBanner message={error} />
      {receipt && <p className="mb-3 rounded-md bg-teal-50 px-4 py-2 text-sm text-teal-600">{receipt}</p>}
      {isStudent && view.submissions > 0 && <ReleasedGrades courseId={courseId} asgId={asgId} uid={uid} view={view} />}
      {toast && (
        <p role="status" className="mb-3 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">
          {toast}
        </p>
      )}

      <Workspace
        view={view}
        current={current}
        setCurrent={(i) => {
          setCurrent(i);
          setOutput(emptyOutput);
        }}
        answers={answers}
        editable={editable}
        onAnswer={update}
        onPaste={(question, info) => {
          telemetry.log(question.id, { type: "paste", clientTs: Date.now(), text: info.text.slice(0, 20_000), source: info.source, blocked: info.blocked });
          if (info.blocked) {
            setToast("Pasting from outside the platform is turned off for this question.");
            setTimeout(() => setToast(null), 4000);
          }
        }}
        onSubmitClick={() => setConfirming(true)}
        submitDisabled={!a.canAttempt || limitReached}
        chat={(question) => (
          <ChatPanel
            key={question.id}
            uid={uid}
            courseId={courseId}
            asgId={asgId}
            question={question}
            consentAccepted={consentAccepted}
            getCode={question.type === "code" ? () => codeOf(question, answersRef.current[question.id]) : undefined}
          />
        )}
        materials={(question) => <MaterialsPane key={question.id} courseId={courseId} asgId={asgId} question={question} />}
        runner={{ output, stdin, setStdin, run: (question) => void run(question), clear: () => setOutput(emptyOutput), pythonReady, runsLeft }}
      />

      {confirming && (
        <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="fixed inset-0 z-30 flex items-center justify-center bg-black/50 p-6">
          <div className="w-full max-w-md rounded-lg bg-surface p-6 shadow-xl">
            <h2 id="confirm-title" className="font-semibold text-navy-900">Submit this assignment?</h2>
            <p className="mt-2 text-sm text-slate-600">
              You have answered {answeredCount} of {view.questions.length} questions.
              {a.phase === "late" && ` This submission is late (${a.latePenaltyPctNow}% penalty).`}
              {a.maxSubmissions !== null && ` You can submit ${a.maxSubmissions - view.submissions} more time(s).`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="button" onClick={() => void submit()} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 text-sm font-semibold text-canvas">Submit</button>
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
    <form onSubmit={submit} className="mx-auto mt-16 max-w-sm rounded-2xl border border-slate-200 bg-surface p-8 text-center shadow-sm">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-slate-500">Enter the access code shown in the lab.</p>
      <input aria-label="Access code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" maxLength={20} className="mt-4 w-full rounded-md border border-slate-300 px-3 py-3 text-center font-mono text-2xl tracking-[0.3em] uppercase" />
      {message && <p role="alert" className="mt-3 text-sm text-brick-600">{message}</p>}
      <button disabled={busy || code.trim() === ""} className="mt-4 w-full rounded-xl bg-ink hover:bg-ink/85 px-4 py-2.5 text-sm font-semibold text-canvas disabled:opacity-50">Unlock</button>
    </form>
  );
}
