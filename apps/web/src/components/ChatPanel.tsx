import { useEffect, useRef, useState, type FormEvent } from "react";
import { collection, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import type { ModelKey } from "@platform/shared";
import { db } from "../firebase";
import { api, type StudentQuestionView } from "../lib/api";
import { friendlyError } from "../lib/errors";
import { clientSessionId } from "../lib/clientSession";
import { Markdown } from "./Markdown";
import { IconArrowUp, IconPlus, IconSparkle, IconStop } from "./Icons";
import { CopyButton } from "./CopyButton";

export const MODEL_LABELS: Record<ModelKey, string> = { claude: "Claude", gpt: "GPT", gemini: "Gemini" };

export interface ChatMessage {
  role: "user" | "assistant" | "note";
  text: string;
  model?: ModelKey;
  streaming?: boolean;
}

interface Props {
  uid: string;
  courseId: string;
  asgId: string;
  /** In study mode, a material: id is the material's id. */
  question: Pick<StudentQuestionView, "id" | "type" | "allowedModels" | "canChat">;
  consentAccepted: boolean;
  getCode?: () => string | undefined;
  /** Study mode: the page of the material on screen, sent with each message. */
  getPage?: () => number | undefined;
  /** Replaces the default heading and suggestions of an empty chat. */
  emptyTitle?: string;
  suggestions?: string[];
  /** Puts text in the message box (e.g. what the student selected on a slide); a new nonce applies it again. */
  prefill?: { text: string; nonce: number } | null;
  /** Shown instead of the composer when AI is paused, e.g. during a closed-book quiz. */
  pausedReason?: string | null;
  /** Skips loading history from Firestore; used by the visual preview harness. */
  initialMessages?: ChatMessage[];
}

export function ChatPanel({ uid, courseId, asgId, question, consentAccepted, getCode, getPage, emptyTitle, suggestions, prefill, pausedReason, initialMessages }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages ?? []);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [model, setModel] = useState<ModelKey | undefined>(question.allowedModels[0]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  /** A message sent before the previous chat finished loading waits here, so loading cannot overwrite it. */
  const queued = useRef<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!prefill) return;
    setInput(prefill.text);
    requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [prefill]);

  useEffect(() => {
    if (!question.allowedModels.includes(model as ModelKey)) setModel(question.allowedModels[0]);
  }, [question.allowedModels, model]);

  // Resume the most recent chat on this question.
  useEffect(() => {
    if (initialMessages) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setMessages([]);
    setSessionId(undefined);
    setLoading(true);
    (async () => {
      const sessions = await getDocs(
        query(
          collection(db, "chatSessions"),
          where("uid", "==", uid),
          where("courseId", "==", courseId),
          where("asgId", "==", asgId),
          where("qId", "==", question.id),
          orderBy("startedAt", "desc"),
          limit(1),
        ),
      );
      const latest = sessions.docs[0];
      if (!latest || cancelled) return;
      const turns = await getDocs(query(collection(db, `chatSessions/${latest.id}/turns`), orderBy("ts")));
      if (cancelled) return;
      setSessionId(latest.id);
      setMessages(
        turns.docs.map((d) => {
          const t = d.data() as { role: string; text: string; modelChosen: ModelKey };
          if (t.role === "blocked") return { role: "note", text: `Not sent: "${t.text}"` };
          return { role: t.role as "user" | "assistant", text: t.text, model: t.modelChosen };
        }),
      );
    })()
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      abort.current?.abort();
    };
  }, [uid, courseId, asgId, question.id, initialMessages]);

  useEffect(() => {
    if (loading || !queued.current) return;
    const text = queued.current;
    queued.current = null;
    void send(undefined, text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // Braces matter: newer Chrome returns a Promise from scrollIntoView, which React rejects as an effect cleanup.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  async function send(e?: FormEvent, preset?: string) {
    e?.preventDefault();
    const text = (preset ?? input).trim();
    if (!text || !model || busy) return;
    if (loading) {
      queued.current = text;
      return;
    }
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { role: "user", text, model }, { role: "assistant", text: "", model, streaming: true }]);
    const controller = new AbortController();
    abort.current = controller;
    const appendToLast = (fn: (msg: ChatMessage) => ChatMessage) =>
      setMessages((m) => (m.length === 0 ? m : [...m.slice(0, -1), fn(m[m.length - 1]!)]));
    try {
      const { stream, data } = await api.chat.stream(
        { courseId, asgId, qId: question.id, model, message: text, sessionId, code: getCode?.(), page: getPage?.(), clientSessionId: clientSessionId() },
        { signal: controller.signal },
      );
      // If the stream is stopped (Stop, another question, leaving the page), the SDK also rejects
      // `data`; observe it now so that rejection is never reported as an uncaught error.
      data.catch(() => undefined);
      for await (const chunk of stream) {
        if (chunk.type === "session") setSessionId(chunk.sessionId);
        else appendToLast((msg) => ({ ...msg, text: msg.text + chunk.text }));
      }
      const result = await data;
      if (!result.ok) {
        if (result.sessionId) setSessionId(result.sessionId);
        setMessages((m) => [...m.slice(0, -1), { role: "note", text: result.messages[0] ?? "This message could not be sent." }]);
      } else {
        appendToLast((msg) => ({ ...msg, streaming: false }));
        if (result.streamStatus !== "complete") {
          setMessages((m) => [...m, { role: "note", text: result.text ? "The answer was cut off." : "The model did not respond. Try again or pick another model." }]);
        }
      }
    } catch (err) {
      const stopped = controller.signal.aborted;
      setMessages((m) => {
        const last = m[m.length - 1];
        const kept = last?.role === "assistant" && last.text === "" ? m.slice(0, -1) : [...m.slice(0, -1), { ...last!, streaming: false }];
        return [...kept, { role: "note", text: stopped ? "Stopped." : friendlyError(err) }];
      });
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  if (!consentAccepted) {
    return <Shell><p className="p-4 text-sm text-slate-600">AI assistance is off because you declined the data notice. Contact your instructor to change this.</p></Shell>;
  }
  if (!question.canChat) {
    return <Shell><p className="p-4 text-sm text-slate-600">AI assistance is not available for this question.</p></Shell>;
  }

  const label = model ? MODEL_LABELS[model] : "AI";
  return (
    <Shell>
      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {loading && (
          <div role="status" aria-label="Loading chat" className="space-y-4">
            <div className="skeleton ml-auto h-9 w-2/3 rounded-2xl" />
            <div className="skeleton h-20 w-full" />
          </div>
        )}
        {!loading && messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center px-2 pb-6 text-center">
            <span className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-teal-50 text-teal-600"><IconSparkle /></span>
            <p className="text-base font-medium">{emptyTitle ?? `Ask ${label} about this question`}</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">Your conversation is saved and visible to your instructor.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {(suggestions ?? SUGGESTIONS[question.type === "code" ? "code" : "text"]).map((sug) => (
                <button
                  key={sug}
                  type="button"
                  disabled={busy || !model}
                  onClick={() => void send(undefined, sug)}
                  className="rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-teal-600 hover:text-ink disabled:opacity-50"
                >
                  {sug}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-5">
          {messages.map((m, i) =>
            m.role === "note" ? (
              <p key={i} className="rounded-lg bg-brick-50 px-3 py-2 text-xs text-brick-600">{m.text}</p>
            ) : m.role === "user" ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-slate-100 px-3.5 py-2 text-sm text-ink">{m.text}</div>
              </div>
            ) : (
              <div key={i} className="flex gap-2.5">
                <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-600"><IconSparkle width={14} height={14} /></span>
                <div className="min-w-0 flex-1">
                  <p className="mb-1 text-xs font-medium text-slate-500">{m.model ? MODEL_LABELS[m.model] : "AI"}</p>
                  {m.text ? (
                    <Markdown streaming={busy && i === messages.length - 1}>{m.text}</Markdown>
                  ) : (
                    <p className="flex items-center gap-1 py-1 text-sm text-slate-500" aria-label="Thinking">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                    </p>
                  )}
                  {m.text && !(busy && i === messages.length - 1) && (
                    <div className="mt-1 -ml-1.5">
                      <CopyButton text={m.text} />
                    </div>
                  )}
                </div>
              </div>
            ),
          )}
        </div>
        <div ref={bottom} />
      </div>
      {pausedReason ? (
        <p role="status" className="m-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{pausedReason}</p>
      ) : (
      <form onSubmit={send} className="p-3 pt-1">
        <div className="rounded-2xl border border-slate-300 bg-surface shadow-sm focus-within:border-teal-600">
          <textarea
            ref={box}
            aria-label="Message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            maxLength={8000}
            rows={2}
            placeholder={`Message ${label}…`}
            className="block max-h-48 min-h-[3.25rem] w-full resize-none rounded-t-2xl bg-transparent px-4 pb-1 pt-3 text-sm outline-none [field-sizing:content] focus-visible:outline-none"
          />
          <div className="flex items-center gap-1.5 px-2 pb-2">
            <select
              aria-label="Model"
              value={model}
              onChange={(e) => setModel(e.target.value as ModelKey)}
              disabled={busy}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-slate-300"
            >
              {question.allowedModels.map((mk) => (
                <option key={mk} value={mk}>{MODEL_LABELS[mk]}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || messages.length === 0}
              onClick={() => {
                setSessionId(undefined);
                setMessages([]);
              }}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-ink disabled:opacity-40"
            >
              <IconPlus width={14} height={14} />
              New chat
            </button>
            {busy ? (
              <button type="button" aria-label="Stop" title="Stop" onClick={() => abort.current?.abort()} className="ml-auto grid h-8 w-8 place-items-center rounded-full bg-ink text-canvas">
                <IconStop width={14} height={14} />
              </button>
            ) : (
              <button aria-label="Send" title="Send (Enter)" disabled={input.trim() === "" || !model} className="ml-auto grid h-8 w-8 place-items-center rounded-full bg-ink hover:bg-ink/85 text-canvas disabled:bg-slate-200 disabled:text-slate-400">
                <IconArrowUp width={16} height={16} />
              </button>
            )}
          </div>
        </div>
        <p className="mt-1.5 px-2 text-[11px] text-slate-400">Enter to send, Shift+Enter for a new line. AI can be wrong; check its answers.</p>
      </form>
      )}
    </Shell>
  );
}

const SUGGESTIONS = {
  code: ["Explain what the question is asking", "Why does my code fail?", "Give me a hint, not the answer"],
  text: ["Explain the key idea", "Check my reasoning", "Give me a hint, not the answer"],
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="AI assistant" className="flex h-full flex-col bg-surface">
      {children}
    </section>
  );
}
