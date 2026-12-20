import { useEffect, useRef, useState, type FormEvent } from "react";
import { collection, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import type { ModelKey } from "@platform/shared";
import { db } from "../firebase";
import { api, type StudentQuestionView } from "../lib/api";
import { friendlyError } from "../lib/errors";
import { clientSessionId } from "../lib/clientSession";
import { Markdown } from "./Markdown";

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
  question: StudentQuestionView;
  consentAccepted: boolean;
  getCode?: () => string | undefined;
  /** Skips loading history from Firestore; used by the visual preview harness. */
  initialMessages?: ChatMessage[];
}

export function ChatPanel({ uid, courseId, asgId, question, consentAccepted, getCode, initialMessages }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages ?? []);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [model, setModel] = useState<ModelKey | undefined>(question.allowedModels[0]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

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

  // Braces matter: newer Chrome returns a Promise from scrollIntoView, which React rejects as an effect cleanup.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || !model || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { role: "user", text, model }, { role: "assistant", text: "", model, streaming: true }]);
    const controller = new AbortController();
    abort.current = controller;
    const appendToLast = (fn: (msg: ChatMessage) => ChatMessage) =>
      setMessages((m) => (m.length === 0 ? m : [...m.slice(0, -1), fn(m[m.length - 1]!)]));
    try {
      const { stream, data } = await api.chat.stream(
        { courseId, asgId, qId: question.id, model, message: text, sessionId, code: getCode?.(), clientSessionId: clientSessionId() },
        { signal: controller.signal },
      );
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

  return (
    <Shell
      actions={
        <>
          <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value as ModelKey)} disabled={busy} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
            {question.allowedModels.map((m) => (
              <option key={m} value={m}>{MODEL_LABELS[m]}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || messages.length === 0}
            onClick={() => {
              setSessionId(undefined);
              setMessages([]);
            }}
            className="rounded-md px-2 py-1 text-sm text-teal-600 hover:bg-teal-50 disabled:opacity-40"
          >
            New chat
          </button>
        </>
      }
    >
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {loading && <p className="text-sm text-slate-400">Loading chat…</p>}
        {!loading && messages.length === 0 && <p className="text-sm text-slate-500">Ask anything about this question. Your chat is recorded.</p>}
        {messages.map((m, i) =>
          m.role === "note" ? (
            <p key={i} className="rounded-md bg-brick-50 px-3 py-2 text-xs text-brick-600">{m.text}</p>
          ) : m.role === "user" ? (
            <div key={i} className="ml-8 rounded-lg bg-navy-50 px-3 py-2 text-sm text-navy-900 whitespace-pre-wrap">{m.text}</div>
          ) : (
            <div key={i}>
              <p className="mb-1 text-xs font-medium text-teal-600">{m.model ? MODEL_LABELS[m.model] : "AI"}</p>
              {m.text ? <Markdown>{m.text}</Markdown> : <p className="text-sm text-slate-400">Thinking…</p>}
            </div>
          ),
        )}
        <div ref={bottom} />
      </div>
      <form onSubmit={send} className="border-t border-slate-200 p-3">
        <textarea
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
          rows={3}
          placeholder="Ask the AI… (Enter to send, Shift+Enter for a new line)"
          className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <div className="mt-2 flex justify-end gap-2">
          {busy && (
            <button type="button" onClick={() => abort.current?.abort()} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Stop
            </button>
          )}
          <button disabled={busy || input.trim() === ""} className="rounded-md bg-teal-600 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            Send
          </button>
        </div>
      </form>
    </Shell>
  );
}

function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section aria-label="AI assistant" className="flex h-full flex-col bg-white">
      {actions && <header className="flex items-center justify-end gap-2 border-b border-slate-200 px-3 py-1.5">{actions}</header>}
      {children}
    </section>
  );
}
