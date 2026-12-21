/**
 * Study mode: a course material on the left, the AI on the right. The AI reads the page on screen
 * (the server sends its text with each message), and "Ask AI about this" quotes selected text.
 * Panes resize and remember their sizes; on a phone they become two tabs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { Panel, PanelGroup } from "react-resizable-panels";
import { collection, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import {
  CONSENT_VERSION,
  STUDY_ASG_ID,
  SYSTEM_DEFAULTS,
  mergePermissions,
  studyPausedBy,
  type Extension,
  type ModelKey,
  type OpenAssessment,
  type PermissionOverrides,
} from "@platform/shared";
import { db } from "../firebase";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import { friendlyError } from "../lib/errors";
import { ErrorBanner } from "../components/Layout";
import { Skeleton } from "../components/Skeleton";
import { ChatPanel } from "../components/ChatPanel";
import { PdfViewer } from "../components/PdfViewer";
import { ResizeHandle } from "../components/ResizeHandle";
import { IconChevronLeft, IconSparkle } from "../components/Icons";

const STUDY_SUGGESTIONS = ["Explain this page simply", "Give me a worked example", "Quiz me on this page", "How could this come in an exam?"];

function useWide(query = "(min-width: 1024px)"): boolean {
  const get = () => (typeof matchMedia === "undefined" ? true : matchMedia(query).matches);
  const [wide, setWide] = useState(get);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return wide;
}

export function StudyPage() {
  const { courseId = "", materialId = "" } = useParams();
  const { session } = useAuth();
  const isStudent = session?.role === "student";
  const wide = useWide();
  const [file, setFile] = useState<{ url: string; downloadable: boolean; title: string; fileType?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [defaults, setDefaults] = useState<PermissionOverrides | null>(null);
  const [assessments, setAssessments] = useState<OpenAssessment[]>([]);
  const [enrollment, setEnrollment] = useState<{ section?: string; extensions?: Record<string, Extension> }>({});
  const [now, setNow] = useState(Date.now());
  const [page, setPage] = useState({ n: 1, count: 0 });
  const pageRef = useRef(1);
  const [tab, setTab] = useState<"material" | "ai">("material");
  const [prefill, setPrefill] = useState<{ text: string; nonce: number } | null>(null);

  useEffect(() => {
    setFile(null);
    setError(null);
    api
      .getMaterialUrl({ courseId, materialId })
      .then((r) => setFile(r.data))
      .catch((e) => setError(friendlyError(e)));
  }, [courseId, materialId]);

  useEffect(() => {
    getDoc(doc(db, "courses", courseId))
      .then((d) => setDefaults((d.get("defaults") as PermissionOverrides | undefined) ?? {}))
      .catch(() => setDefaults({}));
    if (!session || !isStudent) return;
    getDoc(doc(db, `courses/${courseId}/enrollments/${session.user.uid}`))
      .then((d) => setEnrollment({ section: (d.get("section") as string | null) ?? undefined, extensions: (d.get("extensions") as Record<string, Extension> | undefined) ?? {} }))
      .catch(() => undefined);
    return onSnapshot(
      query(collection(db, `courses/${courseId}/assignments`), where("status", "==", "published")),
      (snap) => setAssessments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OpenAssessment, "id">) }))),
      () => undefined,
    );
  }, [courseId, session, isStudent]);

  // A quiz can open or close while the page is open.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const onPage = useCallback((n: number, count: number) => {
    pageRef.current = n;
    setPage((p) => (p.n === n && (count === 0 || p.count === count) ? p : { n, count: count || p.count }));
  }, []);
  const getPage = useCallback(() => pageRef.current, []);
  const ask = useCallback(
    (text: string) => {
      setPrefill({ text, nonce: Date.now() });
      if (!wide) setTab("ai");
    },
    [wide],
  );

  const perms = useMemo(() => mergePermissions(SYSTEM_DEFAULTS, defaults ?? {}), [defaults]);
  const pausedBy = session && isStudent ? studyPausedBy(assessments, defaults ?? {}, { uid: session.user.uid, ...enrollment }, now) : null;
  const models: ModelKey[] = perms.llmEnabled === "deny" ? [] : perms.llmModels;
  const consentAccepted = !isStudent || (session?.consent?.version === CONSENT_VERSION && session.consent.accepted);

  if (error) return <ErrorBanner message={error} />;
  if (!file || !defaults || !session) return <Skeleton lines={3} />;

  const isPdf = (file.fileType ?? "pdf") === "pdf";
  const material = (
    <section aria-label="Material" className="h-full overflow-hidden rounded-xl border border-slate-200">
      {isPdf ? (
        <PdfViewer url={file.url} title={file.title} onPage={onPage} onAsk={isStudent && models.length > 0 ? ask : undefined} />
      ) : (
        <NotPdf file={file} onPage={onPage} />
      )}
    </section>
  );
  const ai = (
    <div className="h-full overflow-hidden rounded-xl border border-slate-200">
      {!isStudent ? (
        <p className="p-5 text-sm text-slate-600">Students get the AI assistant here, reading the page they have open. Staff accounts cannot chat; to see how it answers, use Try an arm on the Experiments page.</p>
      ) : models.length === 0 ? (
        <p className="p-5 text-sm text-slate-600">AI assistance is turned off for this course.</p>
      ) : (
        <ChatPanel
          uid={session.user.uid}
          courseId={courseId}
          asgId={STUDY_ASG_ID}
          question={{ id: materialId, type: "paragraph", allowedModels: models, canChat: true }}
          consentAccepted={consentAccepted}
          getPage={getPage}
          emptyTitle="Ask about what you are reading"
          suggestions={STUDY_SUGGESTIONS}
          prefill={prefill}
          pausedReason={pausedBy ? `AI help on materials is paused while ${pausedBy} is open. It comes back when it closes.` : null}
        />
      )}
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-2rem)] flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link to={`/courses/${courseId}`} className="flex items-center gap-1 rounded-lg py-1 pr-2 text-sm text-slate-500 hover:text-ink">
          <IconChevronLeft width={16} height={16} />
          Back to course
        </Link>
        <h1 className="mr-auto truncate text-lg font-semibold tracking-tight">{file.title}</h1>
        {page.count > 0 && <span className="text-sm text-slate-500">Page {page.n} of {page.count}</span>}
        {file.downloadable && (
          <a href={file.url} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">Download</a>
        )}
      </div>
      {wide ? (
        <PanelGroup direction="horizontal" autoSaveId="study" className="min-h-0 flex-1">
          <Panel defaultSize={62} minSize={35}>{material}</Panel>
          <ResizeHandle direction="horizontal" />
          <Panel defaultSize={38} minSize={24} className="pl-2">{ai}</Panel>
        </PanelGroup>
      ) : (
        <>
          <div role="tablist" aria-label="Study view" className="mb-2 flex gap-1">
            <button type="button" role="tab" aria-selected={tab === "material"} onClick={() => setTab("material")} className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === "material" ? "bg-slate-100 text-ink" : "text-slate-500"}`}>Material</button>
            <button type="button" role="tab" aria-selected={tab === "ai"} onClick={() => setTab("ai")} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${tab === "ai" ? "bg-slate-100 text-ink" : "text-slate-500"}`}>
              <IconSparkle width={14} height={14} />
              Ask AI
            </button>
          </div>
          {/* Both stay mounted so the chat and the scroll position survive switching tabs. */}
          <div className={`min-h-0 flex-1 ${tab === "material" ? "" : "hidden"}`}>{material}</div>
          <div className={`min-h-0 flex-1 ${tab === "ai" ? "" : "hidden"}`}>{ai}</div>
        </>
      )}
    </div>
  );
}

/** PowerPoint and other files: no in-page viewer, so a slide box tells the AI where the student is. */
function NotPdf({ file, onPage }: { file: { url: string; downloadable: boolean; title: string }; onPage: (n: number, count: number) => void }) {
  const [typed, setTyped] = useState("1");
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-surface p-8 text-center">
      <p className="max-w-sm text-sm text-slate-600">This is a PowerPoint file, so it cannot be shown here. {file.downloadable ? "Download it to read it." : "Ask your instructor for a PDF copy."} The AI can still read its slides.</p>
      <label className="flex items-center gap-2 text-sm text-slate-600">
        Slide you are on
        <input
          aria-label="Slide"
          value={typed}
          inputMode="numeric"
          onChange={(e) => {
            setTyped(e.target.value);
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n >= 1) onPage(Math.round(n), 0);
          }}
          className="w-14 rounded-md border border-slate-300 bg-canvas px-2 py-1 text-center"
        />
      </label>
    </div>
  );
}
