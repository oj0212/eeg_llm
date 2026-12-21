import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { collection, doc, getDoc, getDocs, limit, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from "firebase/firestore";
import { STUDY_ASG_ID, type ModelKey } from "@platform/shared";
import { db } from "../../firebase";
import { useAuth } from "../../auth/AuthProvider";
import { ErrorBanner, PageTitle } from "../../components/Layout";
import { Markdown } from "../../components/Markdown";
import { MODEL_LABELS } from "../../components/ChatPanel";
import { friendlyError } from "../../lib/errors";
import { buildReplay, summarize, type StoredEvent } from "../../lib/replay";

interface SessionRow {
  id: string;
  uid: string;
  asgId: string;
  qId: string;
  modelChosen: ModelKey;
  startedAt: number;
  turnCount: number;
}

const PAGE = 30;

export function ChatExplorer() {
  const { courseId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { can } = useAuth();
  const [assignments, setAssignments] = useState<{ id: string; title: string }[]>([]);
  const [questions, setQuestions] = useState<{ id: string; title: string }[]>([]);
  const [materials, setMaterials] = useState<{ id: string; title: string }[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState<SessionRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const asg = params.get("asg") ?? "";
  const q = params.get("q") ?? "";
  const uid = params.get("uid") ?? "";
  const model = params.get("model") ?? "";
  const keyword = params.get("text") ?? "";

  useEffect(() => {
    getDocs(collection(db, `courses/${courseId}/assignments`)).then((s) => setAssignments(s.docs.map((d) => ({ id: d.id, title: d.get("title") as string }))));
    getDocs(collection(db, `courses/${courseId}/materials`)).then((s) => setMaterials(s.docs.map((d) => ({ id: d.id, title: d.get("title") as string }))));
    if (can("view_identities")) {
      getDocs(collection(db, `courses/${courseId}/enrollments`)).then((s) => setNames(new Map(s.docs.map((d) => [d.id, (d.get("name") as string) ?? d.id]))));
    }
  }, [courseId, can]);

  useEffect(() => {
    setQuestions([]);
    if (asg === STUDY_ASG_ID) return;
    if (asg) getDocs(query(collection(db, `courses/${courseId}/assignments/${asg}/questions`), orderBy("order"))).then((s) => setQuestions(s.docs.map((d, i) => ({ id: d.id, title: (d.get("title") as string) || `Question ${i + 1}` }))));
  }, [courseId, asg]);

  const fetchPage = useCallback(
    async (after: QueryDocumentSnapshot | null) => {
      const cons: QueryConstraint[] = [where("courseId", "==", courseId)];
      if (asg) cons.push(where("asgId", "==", asg));
      if (asg && q) cons.push(where("qId", "==", q));
      if (uid) cons.push(where("uid", "==", uid));
      cons.push(orderBy("startedAt", "desc"), limit(PAGE));
      if (after) cons.push(startAfter(after));
      const snap = await getDocs(query(collection(db, "chatSessions"), ...cons));
      return { rows: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SessionRow, "id">) })), last: snap.docs[snap.docs.length - 1] ?? null, done: snap.size < PAGE };
    },
    [courseId, asg, q, uid],
  );

  useEffect(() => {
    setError(null);
    fetchPage(null)
      .then((p) => {
        setSessions(p.rows);
        setCursor(p.last);
        setDone(p.done);
      })
      .catch((e) => setError(friendlyError(e)));
  }, [fetchPage]);

  const visible = useMemo(() => sessions.filter((s) => !model || s.modelChosen === model), [sessions, model]);
  const label = (u: string) => names.get(u) ?? `Student ${u.slice(0, 6)}`;
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === "asg") next.delete("q");
    setParams(next, { replace: true });
  };
  const titleOf = (list: { id: string; title: string }[], id: string) => list.find((x) => x.id === id)?.title ?? id;
  const where_ = (s: SessionRow) => (s.asgId === STUDY_ASG_ID ? `Studying ${titleOf(materials, s.qId)}` : titleOf(assignments, s.asgId));
  const questionOptions = asg === STUDY_ASG_ID ? materials : questions;

  return (
    <div className="space-y-4">
      <PageTitle title="Chats" subtitle="Every AI conversation, with the student's code history alongside." />
      <ErrorBanner message={error} />
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-surface p-4 text-sm">
        <label>Assignment
          <select value={asg} onChange={(e) => set("asg", e.target.value)} className="ml-2 rounded-md border border-slate-300 px-2 py-1">
            <option value="">All</option>
            <option value={STUDY_ASG_ID}>Study mode (materials)</option>
            {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
        </label>
        <label>{asg === STUDY_ASG_ID ? "Material" : "Question"}
          <select value={q} disabled={!asg} onChange={(e) => set("q", e.target.value)} className="ml-2 rounded-md border border-slate-300 px-2 py-1">
            <option value="">All</option>
            {questionOptions.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        <label>Student
          <select value={uid} onChange={(e) => set("uid", e.target.value)} className="ml-2 max-w-48 rounded-md border border-slate-300 px-2 py-1">
            <option value="">All</option>
            {uid && !names.has(uid) && <option value={uid}>{label(uid)}</option>}
            {[...names.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </label>
        <label>Model
          <select value={model} onChange={(e) => set("model", e.target.value)} className="ml-2 rounded-md border border-slate-300 px-2 py-1">
            <option value="">All</option>
            {(Object.keys(MODEL_LABELS) as ModelKey[]).map((m) => <option key={m} value={m}>{MODEL_LABELS[m]}</option>)}
          </select>
        </label>
        <label>Text in open chat
          <input value={keyword} onChange={(e) => set("text", e.target.value)} className="ml-2 w-40 rounded-md border border-slate-300 px-2 py-1" />
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <ul className="max-h-[70vh] space-y-1 overflow-y-auto">
          {visible.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setOpen(s)} className={`w-full rounded-md border px-3 py-2 text-left text-sm ${open?.id === s.id ? "border-teal-600 bg-teal-50" : "border-slate-200 bg-surface hover:bg-slate-50"}`}>
                <span className="block font-medium text-navy-900">{label(s.uid)}</span>
                <span className="block text-xs text-slate-500">
                  {where_(s)} · {MODEL_LABELS[s.modelChosen]} · {s.turnCount} turns · {new Date(s.startedAt).toLocaleString()}
                </span>
              </button>
            </li>
          ))}
          {visible.length === 0 && <li className="text-sm text-slate-500">No chats match.</li>}
          {!done && (
            <li>
              <button
                type="button"
                onClick={async () => {
                  const p = await fetchPage(cursor);
                  setSessions((s) => [...s, ...p.rows]);
                  setCursor(p.last);
                  setDone(p.done);
                }}
                className="w-full rounded-md px-3 py-2 text-sm text-teal-600 hover:bg-teal-50"
              >
                Load more
              </button>
            </li>
          )}
        </ul>
        {open ? <SessionView key={open.id} courseId={courseId} session={open} label={label(open.uid)} keyword={keyword} seesArms={can("manage_experiments")} /> : <p className="text-sm text-slate-500">Pick a chat to read it.</p>}
      </div>
    </div>
  );
}

interface TurnRow {
  id: string;
  role: string;
  text: string;
  modelChosen: ModelKey;
  ts: number;
  studyPage?: number | null;
  tokensOut: number;
  streamStatus: string | null;
  blockReasons: string[];
}

/** Staff-only turn fields (see PRIVATE_TURN_FIELDS); readable with manage_experiments. */
interface HiddenTurn {
  tokensIn: number | null;
  providerError: string | null;
}

function SessionView({ courseId, session, label, keyword, seesArms }: { courseId: string; session: SessionRow; label: string; keyword: string; seesArms: boolean }) {
  const [turns, setTurns] = useState<TurnRow[]>([]);
  const [arm, setArm] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Map<string, HiddenTurn>>(new Map());
  const [events, setEvents] = useState<StoredEvent[]>([]);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    getDocs(query(collection(db, `chatSessions/${session.id}/turns`), orderBy("ts"))).then((s) => setTurns(s.docs.map((d) => ({ ...(d.data() as Omit<TurnRow, "id">), id: d.id }))));
    if (seesArms) {
      getDoc(doc(db, `chatSessionsPrivate/${session.id}`))
        .then(async (d) => {
          const armId = (d.get("armId") as string | null | undefined) ?? null;
          const expId = (d.get("expId") as string | null | undefined) ?? null;
          if (!armId || !expId) return setArm(null);
          const exp = await getDoc(doc(db, `experiments/${expId}`));
          const arms = (exp.get("config.arms") as { id: string; label: string }[] | undefined) ?? [];
          setArm(arms.find((a) => a.id === armId)?.label ?? armId);
        })
        .catch(() => setArm(null));
      getDocs(collection(db, `chatSessionsPrivate/${session.id}/turns`))
        .then((s) => setHidden(new Map(s.docs.map((d) => [d.id, d.data() as HiddenTurn]))))
        .catch(() => setHidden(new Map()));
    }
    getDocs(query(collection(db, `editorEvents/${courseId}__${session.asgId}__${session.qId}__${session.uid}/events`), orderBy("serverTs"), orderBy("seq")))
      .then((s) => {
        const ev = s.docs.map((d) => d.data() as StoredEvent);
        setEvents(ev);
        setFrame(Math.max(buildReplay(ev).length - 1, 0));
      })
      .catch(() => setEvents([]));
  }, [courseId, session, seesArms]);
  const frames = useMemo(() => buildReplay(events), [events]);
  const stats = useMemo(() => summarize(events), [events]);
  const f = frames[frame];
  const kw = keyword.trim().toLowerCase();

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-surface p-4">
        <h2 className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-navy-900">
          {label} · chat
          {seesArms && <span title="Experiment arm. Only staff who manage experiments see this." className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Arm: {arm ?? "none (normal)"}</span>}
        </h2>
        <div className="max-h-[65vh] space-y-3 overflow-y-auto">
          {turns.map((t) => {
            const hit = kw && t.text.toLowerCase().includes(kw);
            return t.role === "blocked" ? (
              <p key={t.id} className="rounded-md bg-brick-50 px-3 py-2 text-xs text-brick-600">Blocked ({t.blockReasons.join(", ")}): {t.text}</p>
            ) : t.role === "user" ? (
              <div key={t.id} className={`rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${hit ? "bg-amber-100" : "bg-navy-50"}`}>
                {t.studyPage ? <span className="mb-1 block text-xs text-slate-500">On page {t.studyPage}</span> : null}
                {t.text}
              </div>
            ) : (
              <div key={t.id} className={hit ? "rounded-md bg-amber-50 p-2" : ""}>
                <p className="mb-1 text-xs text-teal-600">
                  {MODEL_LABELS[t.modelChosen]} · {hidden.get(t.id)?.tokensIn != null ? `${hidden.get(t.id)!.tokensIn}+` : ""}{t.tokensOut} tokens{t.streamStatus && t.streamStatus !== "complete" ? ` · ${t.streamStatus}` : ""}
                </p>
                <Markdown>{t.text || "*(no answer)*"}</Markdown>
                {hidden.get(t.id)?.providerError && <p className="mt-1 font-mono text-xs text-brick-600">{hidden.get(t.id)!.providerError}</p>}
              </div>
            );
          })}
        </div>
      </section>
      <section className="rounded-lg border border-slate-200 bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold text-navy-900">Code history</h2>
        {events.length === 0 ? (
          <p className="text-sm text-slate-500">No editor activity for this question.</p>
        ) : (
          <>
            <p className="mb-3 text-xs text-slate-600">
              {stats.runs} runs ({stats.failedRuns} failed) · {stats.pastes} pastes ({stats.aiPastes} from AI answers, {stats.externalPastes} external, {stats.blockedPastes} blocked) · {stats.focusLosses} times left the tab
            </p>
            <input aria-label="Replay position" type="range" min={0} max={Math.max(frames.length - 1, 0)} value={frame} onChange={(e) => setFrame(Number(e.target.value))} className="w-full" />
            <p className="mb-2 text-xs text-slate-500">Snapshot {frame + 1} of {frames.length} · {f && new Date(f.ts).toLocaleString()}</p>
            <pre className="max-h-80 overflow-auto rounded-md code-block p-3 font-mono text-xs">{f?.code}</pre>
            <ul className="mt-3 space-y-1 text-xs">
              {f?.events.map((e, i) => (
                <li key={i} className={e.type === "paste" && e.aiMatch?.matched ? "text-brick-600" : "text-slate-600"}>
                  {new Date(e.clientTs).toLocaleTimeString()} ·{" "}
                  {e.type === "paste"
                    ? `paste (${e.source}${e.blocked ? ", blocked" : ""}${e.aiMatch?.matched ? `, matches an AI answer ${Math.round(e.aiMatch.overlap * 100)}%` : ""}): ${(e.text ?? "").slice(0, 80)}`
                    : e.type === "run"
                      ? `run ${e.ok ? "ok" : e.timedOut ? "timed out" : "failed"}${e.stderr ? `: ${e.stderr.split("\n").filter(Boolean).pop()}` : ""}`
                      : e.type === "focus"
                        ? `${e.state === "lost" ? "left" : "returned to"} the tab`
                        : `switched to ${e.language}`}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
