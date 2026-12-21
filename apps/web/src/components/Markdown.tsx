import { isValidElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CopyButton } from "./CopyButton";

/** The plain text inside rendered markdown children (for copying a code block). */
export function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function languageOf(node: ReactNode): string {
  const child = Array.isArray(node) ? node[0] : node;
  if (!isValidElement<{ className?: string }>(child)) return "";
  return /language-([\w+-]+)/.exec(child.props.className ?? "")?.[1] ?? "";
}

/** Renders model output and question prompts. Raw HTML is not rendered, so content cannot inject markup. */
export function Markdown({ children, streaming = false }: { children: string; streaming?: boolean }) {
  return (
    <div className={`${streaming ? "streaming " : ""}space-y-3 text-sm leading-relaxed text-slate-800 [&_a]:text-teal-600 [&_a]:underline [&_h1]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_table]:w-full [&_table]:text-left [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children: c }) => (
            <div className="code-block overflow-hidden rounded-xl">
              <div className="flex items-center justify-between border-b border-white/10 py-1 pl-3 pr-1.5 text-[11px] text-white/60">
                <span>{languageOf(c) || "code"}</span>
                <CopyButton text={textOf(c).replace(/\n$/, "")} label="Copy code" className="text-white/70 hover:bg-white/10 hover:text-white" />
              </div>
              <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">{c}</pre>
            </div>
          ),
          // Block code has a language class or spans lines; only inline code gets the light chip style.
          code: ({ className, children: c }) =>
            className || String(c).includes("\n") ? (
              <code className={className}>{c}</code>
            ) : (
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[0.85em] text-slate-800">{c}</code>
            ),
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {c}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
